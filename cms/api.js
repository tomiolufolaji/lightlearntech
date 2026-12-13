// Admin API: /api/admin/*  (standard Request → Response, so it runs on Netlify Functions and locally).
import {
  verifyAccessCode, createSession, verifySession, sessionCookie, cookieName, readCookie,
  loginBlocked, recordFailure, clearFailures, getSecret,
} from "./auth.js";
import {
  DOCUMENTS, COLLECTIONS, ICONS, TONES, TINTS, HIDDEN_KEYS, MEDIA_ROOT, UPLOAD_DIR, PROTECTED_MEDIA, SLUG_RE,
  findDocument, describePath, isWritablePath,
} from "./registry.js";
import { parseMarkdown, serializeMarkdown, serializeJson, validateDocument, findImageRefs } from "./content.js";
import { THEME_SCHEMA, validateTheme } from "./theme.js";
import { FONTS } from "./fonts.js";

const PREFIX = "/api/admin";
const MAX_BODY = 6 * 1024 * 1024; // Netlify's request limit; images are resized in the browser first
const MAX_IMAGE = 4 * 1024 * 1024;
const IMAGE_EXT = /\.(webp|png|jpe?g)$/i;

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

const baseHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...baseHeaders, "Content-Type": "application/json; charset=utf-8", ...headers } });
}

function sniffImage(buf) {
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", exts: ["webp"] };
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return { mime: "image/png", exts: ["png"] };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", exts: ["jpg", "jpeg"] };
  return null;
}

const slugify = (s) => String(s || "").toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60) || "image";

export function createHandler({ env, backend, kv }) {
  getSecret(env); // fail fast if the session secret is missing

  // ---------- helpers ----------
  async function readDoc(doc) {
    const buf = await backend.readFile(doc.path);
    if (!buf) return null;
    const text = buf.toString("utf8");
    if (doc.kind === "markdown") return parseMarkdown(text);
    return { data: JSON.parse(text) };
  }

  async function collectionItems(name) {
    const c = COLLECTIONS[name];
    const files = (await backend.listFiles(c.folder + "/")).filter((f) => /\/[a-z0-9-]+\.md$/.test(f.path));
    const items = await Promise.all(files.map(async (f) => {
      const slug = f.path.slice(c.folder.length + 1, -3);
      try {
        const { data } = parseMarkdown((await backend.readFile(f.path)).toString("utf8"));
        return { id: `${name}/${slug}`, slug, title: data.title || slug, order: data.order ?? 99, url: c.urlPattern.replace("{slug}", slug) };
      } catch {
        return { id: `${name}/${slug}`, slug, title: slug, order: 99, url: c.urlPattern.replace("{slug}", slug), error: "Could not read this file" };
      }
    }));
    return items.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  }

  // All content text, for finding which images are in use.
  async function allContentText() {
    const docs = [...DOCUMENTS];
    for (const name of Object.keys(COLLECTIONS)) for (const it of await collectionItems(name)) docs.push(findDocument(it.id));
    const texts = await Promise.all(docs.map(async (d) => ({ doc: d, text: ((await backend.readFile(d.path)) || "").toString("utf8") })));
    return texts;
  }

  async function imageUsage() {
    const usage = {};
    for (const { doc, text } of await allContentText()) {
      for (const ref of findImageRefs(text)) {
        const p = "src" + ref;
        (usage[p] ||= new Set()).add(doc.title.includes("/") ? doc.title : doc.title);
      }
    }
    return Object.fromEntries(Object.entries(usage).map(([k, v]) => [k, [...v]]));
  }

  async function changeList() {
    return (await backend.changes()).map((c) => ({ ...c, ...describePath(c.path) }));
  }

  // ---------- routes ----------
  const routes = {
    "GET /session": async ({ authed }) => json({ authenticated: !!authed, mode: backend.name }),

    "POST /login": async ({ body, ip, secure }) => {
      const wait = await loginBlocked(kv, ip);
      if (wait) throw new HttpError(429, `Too many attempts. Try again in ${wait} minute${wait === 1 ? "" : "s"}.`);
      if (!verifyAccessCode(body.code, env)) {
        await recordFailure(kv, ip);
        await new Promise((r) => setTimeout(r, 600));
        throw new HttpError(401, "That access code is not correct.");
      }
      await clearFailures(kv, ip);
      const { token, maxAge } = createSession(env);
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token, maxAge, secure) });
    },

    "POST /logout": async ({ secure }) =>
      json({ ok: true }, 200, { "Set-Cookie": `${cookieName(secure)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}` }),

    "GET /registry": async () => json({
      mode: backend.name,
      documents: DOCUMENTS.map(({ id, group, title, url, description, kind }) => ({ id, group, title, url, description, kind })),
      collections: Object.fromEntries(Object.entries(COLLECTIONS).map(([k, c]) => [k, { title: c.title, description: c.description, urlPattern: c.urlPattern }])),
      icons: ICONS, tones: TONES, tints: TINTS, hiddenKeys: HIDDEN_KEYS,
      theme: THEME_SCHEMA,
      fonts: Object.fromEntries(Object.entries(FONTS).map(([k, f]) => [k, { label: f.label, family: f.family, fallback: f.fallback, file: f.file || null }])),
    }),

    "GET /collection": async ({ query }) => {
      const name = query.get("name");
      if (!COLLECTIONS[name]) throw new HttpError(404, "Unknown collection");
      return json({ items: await collectionItems(name) });
    },

    "POST /collection": async ({ body }) => {
      const c = COLLECTIONS[body.collection];
      if (!c) throw new HttpError(404, "Unknown collection");
      const title = String(body.title || "").trim().slice(0, 200);
      const slug = String(body.slug || slugify(title));
      if (!title) throw new HttpError(400, "Give it a title.");
      if (!SLUG_RE.test(slug) || slug.length > 80) throw new HttpError(400, "The address may only use lowercase letters, numbers and hyphens.");
      if (c.reserved.includes(slug)) throw new HttpError(400, "That address is already used by the site. Choose another.");
      const p = `${c.folder}/${slug}.md`;
      if (await backend.readFile(p)) throw new HttpError(409, "An item with that address already exists.");
      const data = { ...structuredClone(c.template), title };
      await backend.writeFiles([{ path: p, content: Buffer.from(serializeMarkdown(data, "")) }], `CMS: add ${c.title.toLowerCase()} "${title}"`);
      return json({ id: `${body.collection}/${slug}` }, 201);
    },

    "GET /doc": async ({ query }) => {
      const doc = findDocument(query.get("id"));
      if (!doc) throw new HttpError(404, "Unknown document");
      const current = await readDoc(doc);
      if (!current) throw new HttpError(404, "This item does not exist (it may have been deleted).");
      const changed = (await backend.changes()).some((c) => c.path === doc.path);
      const out = { id: doc.id, title: doc.title, kind: doc.kind, url: doc.url, path: doc.path, collection: doc.collection || null,
        templates: doc.templates || {}, options: doc.options || {}, data: current.data, body: current.body ?? null, changed };
      if (doc.kind === "theme") out.data = validateTheme(current.data).value;
      return json(out);
    },

    "PUT /doc": async ({ body }) => {
      const doc = findDocument(body.id);
      if (!doc) throw new HttpError(404, "Unknown document");
      const current = await readDoc(doc);
      if (!current) throw new HttpError(404, "This item does not exist (it may have been deleted).");
      const { errors, data } = validateDocument(doc, current.data, body.data, body.body);
      if (errors.length) throw new HttpError(422, "Some fields need attention.", { errors });
      const text = doc.kind === "markdown" ? serializeMarkdown(data, body.body) : serializeJson(data);
      await backend.writeFiles([{ path: doc.path, content: Buffer.from(text) }], `CMS: update ${doc.title}`);
      return json({ ok: true });
    },

    "DELETE /doc": async ({ query }) => {
      const doc = findDocument(query.get("id"));
      if (!doc || !doc.collection) throw new HttpError(400, "Only projects and custom pages can be deleted.");
      await backend.writeFiles([{ path: doc.path, content: null }], `CMS: delete ${doc.id}`);
      return json({ ok: true });
    },

    "POST /revert": async ({ body }) => {
      const p = String(body.path || "");
      if (!isWritablePath(p)) throw new HttpError(400, "That file cannot be changed from the admin.");
      const liveVersion = await backend.readFile(p, { draft: false });
      await backend.writeFiles([{ path: p, content: liveVersion }], `CMS: undo unpublished change to ${p}`);
      return json({ ok: true });
    },

    "GET /media": async () => {
      const [files, changes, usage] = await Promise.all([backend.listFiles(MEDIA_ROOT), backend.changes(), imageUsage()]);
      const changed = Object.fromEntries(changes.map((c) => [c.path, c.status]));
      const items = files.filter((f) => IMAGE_EXT.test(f.path)).map((f) => ({
        path: f.path, url: "/" + f.path.slice(4), size: f.size, folder: f.path.slice(MEDIA_ROOT.length).split("/").slice(0, -1).join("/") || "(top)",
        draft: changed[f.path] || null, usedBy: usage[f.path] || [], protected: PROTECTED_MEDIA.includes(f.path),
      }));
      return json({ items });
    },

    "GET /media/file": async ({ query }) => {
      const p = String(query.get("path") || "");
      if (!p.startsWith(MEDIA_ROOT) || !isWritablePath(p)) throw new HttpError(400, "Bad path");
      const buf = await backend.readFile(p);
      if (!buf) throw new HttpError(404, "Not found");
      const t = sniffImage(buf);
      if (!t) throw new HttpError(415, "Not an image");
      return new Response(buf, { status: 200, headers: { ...baseHeaders, "Content-Type": t.mime, "Content-Security-Policy": "default-src 'none'" } });
    },

    "POST /media": async ({ body }) => {
      const buf = Buffer.from(String(body.data || ""), "base64");
      if (!buf.length) throw new HttpError(400, "No image received.");
      if (buf.length > MAX_IMAGE) throw new HttpError(413, "That image is too large (the limit is 4 MB after compression).");
      const type = sniffImage(buf);
      if (!type) throw new HttpError(415, "Only WebP, PNG and JPEG images can be uploaded.");
      let target;
      if (body.replace) {
        target = String(body.replace);
        if (!target.startsWith(MEDIA_ROOT) || !isWritablePath(target)) throw new HttpError(400, "That image cannot be replaced.");
        if (!(await backend.readFile(target))) throw new HttpError(404, "The image to replace was not found.");
        const ext = target.split(".").pop().toLowerCase();
        if (!type.exts.includes(ext)) throw new HttpError(415, `The replacement must be a .${ext} image.`);
      } else {
        const base = slugify(body.name);
        const existing = new Set((await backend.listFiles(UPLOAD_DIR)).map((f) => f.path));
        target = `${UPLOAD_DIR}${base}.${type.exts[0]}`;
        for (let i = 2; existing.has(target); i++) target = `${UPLOAD_DIR}${base}-${i}.${type.exts[0]}`;
      }
      await backend.writeFiles([{ path: target, content: buf }], `CMS: ${body.replace ? "replace" : "upload"} image ${target.slice(MEDIA_ROOT.length)}`);
      return json({ path: target, url: "/" + target.slice(4) }, 201);
    },

    "DELETE /media": async ({ query }) => {
      const p = String(query.get("path") || "");
      if (!p.startsWith(MEDIA_ROOT) || !isWritablePath(p)) throw new HttpError(400, "Bad path");
      if (PROTECTED_MEDIA.includes(p)) throw new HttpError(400, "The site uses this image directly. It can be replaced but not deleted.");
      const used = (await imageUsage())[p];
      if (used?.length && query.get("force") !== "1") throw new HttpError(409, "This image is still in use.", { usedBy: used });
      await backend.writeFiles([{ path: p, content: null }], `CMS: delete image ${p.slice(MEDIA_ROOT.length)}`);
      return json({ ok: true });
    },

    "GET /status": async () => {
      const [changes, st] = await Promise.all([changeList(), backend.status()]);
      return json({ changes, ...st });
    },

    "POST /publish": async ({ body }) => {
      const msg = String(body.message || "").trim().slice(0, 200) || "Content update";
      const r = await backend.publish(`CMS publish: ${msg}`);
      return json(r);
    },

    "POST /discard": async () => {
      await backend.discardAll();
      return json({ ok: true });
    },
  };

  return async function handle(request, { ip = "unknown" } = {}) {
    const url = new URL(request.url);
    const secure = url.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
    try {
      if (!url.pathname.startsWith(PREFIX)) throw new HttpError(404, "Not found");
      const route = `${request.method} ${url.pathname.slice(PREFIX.length) || "/"}`;
      const fn = routes[route];
      if (!fn) throw new HttpError(404, "Not found");

      // Cross-site request protection: same-origin only, and a header a plain HTML form cannot send.
      if (request.method !== "GET") {
        const origin = request.headers.get("origin");
        if (origin && origin !== url.origin) throw new HttpError(403, "Cross-site request refused.");
        if (request.headers.get("x-cms-request") !== "1") throw new HttpError(403, "Missing request header.");
      }

      const authed = verifySession(readCookie(request.headers.get("cookie"), cookieName(secure)), env);
      const open = route === "GET /session" || route === "POST /login";
      if (!open && !authed) throw new HttpError(401, "Please sign in.");

      let body = {};
      if (request.method === "POST" || request.method === "PUT") {
        const len = Number(request.headers.get("content-length") || 0);
        if (len > MAX_BODY) throw new HttpError(413, "Request too large.");
        const text = await request.text();
        if (text && !String(request.headers.get("content-type")).startsWith("application/json")) throw new HttpError(415, "Send JSON.");
        if (text.length > MAX_BODY * 1.4) throw new HttpError(413, "Request too large.");
        try { body = text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, "Invalid JSON."); }
        if (!body || typeof body !== "object") throw new HttpError(400, "Invalid JSON.");
      }
      return await fn({ request, url, query: url.searchParams, body, ip, secure, authed });
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, ...(err.extra || {}) }, err.status);
      console.error("[cms]", err);
      return json({ error: err.status === 409 ? err.message : "Something went wrong on the server. " + (err.message || "") }, err.status === 409 ? 409 : 500);
    }
  };
}
