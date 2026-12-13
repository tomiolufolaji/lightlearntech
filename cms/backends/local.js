// Local storage, for running the admin on your own computer (`npm run cms`).
//   Save draft → files kept in .cms/draft/ (an overlay on top of the project), and a preview build.
//   Publish    → the overlay is written into the project folder (src/…) and the local site rebuilds.
// Commit and push afterwards with Git as usual. Production uses the GitHub backend instead.
import fs from "node:fs";
import path from "node:path";

export function localBackend({ root, hooks = {} }) {
  const draftDir = path.join(root, ".cms", "draft");
  const filesDir = path.join(draftDir, "files");
  const manifestFile = path.join(draftDir, "manifest.json");
  const stateFile = path.join(root, ".cms", "state.json");

  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
  const manifest = () => readJson(manifestFile, {});
  const saveManifest = (m) => { fs.mkdirSync(draftDir, { recursive: true }); fs.writeFileSync(manifestFile, JSON.stringify(m, null, 2)); };
  const state = () => readJson(stateFile, { draftRev: 0, liveRev: 0 });
  const saveState = (s) => { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(s)); };

  const abs = (p) => {
    const a = path.resolve(root, p);
    if (!a.startsWith(path.resolve(root) + path.sep)) throw new Error("Bad path");
    return a;
  };
  const liveRead = (p) => { try { return fs.readFileSync(abs(p)); } catch { return null; } };

  async function readFile(p, { draft = true } = {}) {
    if (draft) {
      const m = manifest()[p];
      if (m === "delete") return null;
      if (m === "write") return fs.readFileSync(path.join(filesDir, p));
    }
    return liveRead(p);
  }

  function walk(dir, base) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name);
      const rel = path.posix.join(base, e.name);
      return e.isDirectory() ? walk(full, rel) : [{ path: rel, size: fs.statSync(full).size }];
    });
  }

  async function listFiles(prefix, { draft = true } = {}) {
    const dir = prefix.replace(/\/$/, "");
    const files = new Map(walk(abs(dir), dir).map((f) => [f.path, f]));
    if (draft) {
      for (const [p, op] of Object.entries(manifest())) {
        if (!p.startsWith(prefix)) continue;
        if (op === "delete") files.delete(p);
        else files.set(p, { path: p, size: fs.statSync(path.join(filesDir, p)).size });
      }
    }
    return [...files.values()];
  }

  async function writeFiles(files) {
    const m = manifest();
    for (const f of files) {
      const live = liveRead(f.path);
      const overlay = path.join(filesDir, f.path);
      if (f.content === null) {
        if (live === null) { delete m[f.path]; fs.rmSync(overlay, { force: true }); }
        else { m[f.path] = "delete"; fs.rmSync(overlay, { force: true }); }
      } else if (live !== null && live.equals(f.content)) {
        delete m[f.path]; fs.rmSync(overlay, { force: true }); // back to the live version
      } else {
        fs.mkdirSync(path.dirname(overlay), { recursive: true });
        fs.writeFileSync(overlay, f.content);
        m[f.path] = "write";
      }
    }
    saveManifest(m);
    const s = state(); s.draftRev += 1; saveState(s);
    hooks.onDraftChange?.(s.draftRev);
    return { revision: `draft-${s.draftRev}` };
  }

  async function changes() {
    return Object.entries(manifest()).map(([p, op]) => ({
      path: p, status: op === "delete" ? "deleted" : liveRead(p) === null ? "added" : "modified",
    }));
  }

  async function publish() {
    const m = manifest();
    const entries = Object.entries(m);
    if (!entries.length) return { published: 0 };
    for (const [p, op] of entries) {
      if (op === "delete") fs.rmSync(abs(p), { force: true });
      else { fs.mkdirSync(path.dirname(abs(p)), { recursive: true }); fs.copyFileSync(path.join(filesDir, p), abs(p)); }
    }
    fs.rmSync(draftDir, { recursive: true, force: true });
    const s = state(); s.liveRev += 1; s.draftRev += 1; saveState(s);
    hooks.onPublish?.(s.liveRev);
    hooks.onDraftChange?.(s.draftRev);
    return { published: entries.length, revision: `live-${s.liveRev}` };
  }

  async function discardAll() {
    fs.rmSync(draftDir, { recursive: true, force: true });
    const s = state(); s.draftRev += 1; saveState(s);
    hooks.onDraftChange?.(s.draftRev);
  }

  async function status() {
    const s = state();
    const built = hooks.builtRevisions?.() || {};
    return {
      mode: "local",
      preview: { url: hooks.previewUrl || null, revision: `draft-${s.draftRev}`, ready: built.preview === `draft-${s.draftRev}`, error: built.previewError || null },
      live: { url: hooks.liveUrl || null, revision: `live-${s.liveRev}`, ready: built.live === `live-${s.liveRev}`, error: built.liveError || null },
    };
  }

  return { name: "local", readFile, listFiles, writeFiles, changes, publish, discardAll, status, overlayFiles: () => ({ dir: filesDir, manifest: manifest() }) };
}
