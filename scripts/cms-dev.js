// Run the website and its admin dashboard on your own computer.
//   npm run cms
//   → site + admin:  http://localhost:8090/  and  http://localhost:8090/admin/
//   → draft preview: http://localhost:8091/
// Settings come from a .env file in the project folder (never committed). See .env.example.
// Drafts are kept in .cms/; "Publish" writes them into src/ — commit and push with Git afterwards.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHandler } from "../cms/api.js";
import { localBackend } from "../cms/backends/local.js";
import { fileKv } from "../cms/kv.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CMS = path.join(ROOT, ".cms");
const LIVE_OUT = path.join(CMS, "site-live");
const PREVIEW_SRC = path.join(CMS, "preview-src");
const PREVIEW_OUT = path.join(CMS, "site-preview");

// ---------- settings ----------
function loadDotEnv() {
  const f = path.join(ROOT, ".env");
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
loadDotEnv();
fs.mkdirSync(CMS, { recursive: true });
if (!process.env.SESSION_SECRET) {
  // Local only: keep a random secret in .cms/ so sessions survive restarts.
  const f = path.join(CMS, "session-secret");
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString("hex"));
  process.env.SESSION_SECRET = fs.readFileSync(f, "utf8").trim();
}
if (!process.env.ADMIN_ACCESS_CODE && !process.env.ADMIN_ACCESS_CODE_HASH) {
  console.error("Set ADMIN_ACCESS_CODE or ADMIN_ACCESS_CODE_HASH in .env (see .env.example).");
  process.exit(1);
}
const PORT = Number(process.env.CMS_PORT || 8090);
const PREVIEW_PORT = Number(process.env.CMS_PREVIEW_PORT || PORT + 1);

// Same security headers as netlify.toml, minus the HTTPS-only ones (this server is plain http).
function securityHeaders() {
  const toml = fs.readFileSync(path.join(ROOT, "netlify.toml"), "utf8");
  const csp = (/Content-Security-Policy = "([^"]+)"/.exec(toml)?.[1] || "default-src 'self'").replace(/;\s*upgrade-insecure-requests/, "");
  return {
    "Content-Security-Policy": csp, "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin", "Cross-Origin-Opener-Policy": "same-origin",
  };
}

// ---------- builds ----------
const built = { live: null, preview: null, liveError: null, previewError: null };
const want = { live: null, preview: null };
let building = false;

function runEleventy(env) {
  return new Promise((resolve) => {
    const cli = path.join(ROOT, "node_modules", "@11ty", "eleventy", "cmd.cjs");
    const p = spawn(process.execPath, [cli, "--quiet"], { cwd: ROOT, env: { ...process.env, ...env } });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ ok: code === 0, out }));
  });
}

function preparePreviewSource(backend) {
  fs.rmSync(PREVIEW_SRC, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "src"), PREVIEW_SRC, { recursive: true });
  const { dir, manifest } = backend.overlayFiles();
  for (const [p, op] of Object.entries(manifest)) {
    if (!p.startsWith("src/")) continue;
    const target = path.join(PREVIEW_SRC, p.slice(4));
    if (op === "delete") fs.rmSync(target, { force: true });
    else { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(path.join(dir, p), target); }
  }
}

async function pump(backend) {
  if (building) return;
  building = true;
  try {
    while (want.live !== built.live || want.preview !== built.preview) {
      if (want.live !== built.live) {
        const rev = want.live;
        const t = Date.now();
        const r = await runEleventy({ LLT_SRC: "src", LLT_OUT: LIVE_OUT, LLT_BUILD_ID: rev });
        built.live = rev; built.liveError = r.ok ? null : r.out.slice(-2000);
        console.log(r.ok ? `  live site built (${Date.now() - t} ms)` : `  live build FAILED:\n${r.out.slice(-1500)}`);
      } else {
        const rev = want.preview;
        const t = Date.now();
        preparePreviewSource(backend);
        const r = await runEleventy({ LLT_SRC: path.relative(ROOT, PREVIEW_SRC).replace(/\\/g, "/"), LLT_OUT: PREVIEW_OUT, LLT_BUILD_ID: rev });
        built.preview = rev; built.previewError = r.ok ? null : r.out.slice(-2000);
        console.log(r.ok ? `  preview built (${Date.now() - t} ms)` : `  preview build FAILED:\n${r.out.slice(-1500)}`);
      }
    }
  } finally {
    building = false;
  }
}

// ---------- backend + API ----------
let backend;
backend = localBackend({
  root: ROOT,
  hooks: {
    liveUrl: `http://localhost:${PORT}`,
    previewUrl: `http://localhost:${PREVIEW_PORT}`,
    onDraftChange: (rev) => { want.preview = `draft-${rev}`; pump(backend); },
    onPublish: (rev) => { want.live = `live-${rev}`; pump(backend); },
    builtRevisions: () => built,
  },
});
const handle = createHandler({ env: process.env, backend, kv: fileKv(path.join(CMS, "auth.json")) });

// ---------- static files ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };

function serveStatic(dir, req, res, extraHeaders) {
  const url = new URL(req.url, "http://x");
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  let file = path.join(dir, p);
  if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!p.endsWith("/")) { res.writeHead(301, { Location: p + "/" + url.search }).end(); return; }
    file = path.join(file, "index.html");
  }
  let status = 200;
  if (!fs.existsSync(file)) { file = path.join(dir, "404.html"); status = 404; }
  if (!fs.existsSync(file)) { res.writeHead(503, { "Content-Type": "text/plain" }).end("The site is still building. Refresh in a few seconds."); return; }
  const headers = { ...securityHeaders(), ...extraHeaders, "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" };
  if (p.startsWith("/admin")) headers["X-Robots-Tag"] = "noindex, nofollow";
  res.writeHead(status, headers);
  fs.createReadStream(file).pipe(res);
}

async function serveApi(req, res) {
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > 9 * 1024 * 1024) { res.writeHead(413).end(); return; } chunks.push(c); }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  const request = new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks),
  });
  const response = await handle(request, { ip: req.socket.remoteAddress || "local" });
  const out = {};
  response.headers.forEach((v, k) => (out[k] = v));
  res.writeHead(response.status, out);
  res.end(Buffer.from(await response.arrayBuffer()));
}

http.createServer((req, res) => {
  if (req.url.startsWith("/api/admin/")) serveApi(req, res).catch((e) => { console.error(e); res.writeHead(500).end(); });
  else if (req.url === "/admin" || req.url.startsWith("/admin?")) { res.writeHead(301, { Location: "/admin/" }).end(); }
  else serveStatic(LIVE_OUT, req, res);
}).listen(PORT, () => console.log(`Site and admin:  http://localhost:${PORT}/admin/`));

http.createServer((req, res) => serveStatic(PREVIEW_OUT, req, res, { "X-Robots-Tag": "noindex" }))
  .listen(PREVIEW_PORT, () => console.log(`Draft preview:   http://localhost:${PREVIEW_PORT}/`));

// First builds
const st = await backend.status();
want.live = st.live.revision;
want.preview = st.preview.revision;
console.log("Building the site…");
pump(backend);
