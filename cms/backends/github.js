// Production storage: the GitHub repository is the database.
//   Save draft → a commit on the draft branch (default "cms-draft"); Netlify builds a branch deploy = the preview.
//   Publish    → the draft branch is merged into the live branch (default "main"); Netlify rebuilds the live site.
// Every change is therefore versioned and can be rolled back with Git.
export function githubBackend(env) {
  const API = env.GITHUB_API_URL || "https://api.github.com"; // override for GitHub Enterprise or tests
  const repo = env.GITHUB_REPO; // "owner/name"
  const token = env.GITHUB_TOKEN;
  const live = env.GITHUB_BRANCH || "main";
  const draft = env.CMS_DRAFT_BRANCH || "cms-draft";
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("GITHUB_REPO must be set, e.g. owner/repository.");
  if (!token) throw new Error("GITHUB_TOKEN must be set.");
  if (live === draft) throw new Error("CMS_DRAFT_BRANCH must differ from GITHUB_BRANCH.");

  async function gh(path, { method = "GET", body, raw = false, ok = [] } = {}) {
    const res = await fetch(`${API}/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "lightlearntech-cms",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (ok.includes(res.status)) return { status: res.status, data: null };
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(`GitHub ${method} ${path.split("?")[0]} failed (${res.status}): ${text.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    if (raw) return { status: res.status, data: Buffer.from(await res.arrayBuffer()) };
    return { status: res.status, data: res.status === 204 ? null : await res.json() };
  }

  const enc = (p) => p.split("/").map(encodeURIComponent).join("/");

  async function refSha(branch) {
    const r = await gh(`/git/ref/heads/${enc(branch)}`, { ok: [404] });
    return r.data ? r.data.object.sha : null;
  }

  async function aheadBehind() {
    const r = await gh(`/compare/${enc(live)}...${enc(draft)}`);
    return r.data;
  }

  // Make sure the draft branch exists and, if it holds no unpublished work, starts from the live branch.
  async function ensureDraft() {
    const liveSha = await refSha(live);
    const draftSha = await refSha(draft);
    if (!draftSha) {
      await gh(`/git/refs`, { method: "POST", body: { ref: `refs/heads/${draft}`, sha: liveSha } });
      return liveSha;
    }
    if (draftSha !== liveSha) {
      const cmp = await aheadBehind();
      if (cmp.ahead_by === 0) {
        await gh(`/git/refs/heads/${enc(draft)}`, { method: "PATCH", body: { sha: liveSha, force: true } });
        return liveSha;
      }
    }
    return draftSha;
  }

  async function readFile(path, { draft: fromDraft = true } = {}) {
    let ref = live;
    if (fromDraft && (await refSha(draft))) ref = draft;
    const r = await gh(`/contents/${enc(path)}?ref=${encodeURIComponent(ref)}`, { raw: true, ok: [404] });
    return r.data;
  }

  async function tree(ref) {
    const r = await gh(`/git/trees/${encodeURIComponent(ref)}?recursive=1`);
    return r.data.tree.filter((t) => t.type === "blob");
  }

  async function listFiles(prefix, { draft: fromDraft = true } = {}) {
    let ref = live;
    if (fromDraft && (await refSha(draft))) ref = draft;
    return (await tree(ref)).filter((t) => t.path.startsWith(prefix)).map((t) => ({ path: t.path, size: t.size }));
  }

  // files: [{ path, content: Buffer | null }]   (null = delete)
  async function writeFiles(files, message) {
    const head = await ensureDraft();
    const commit = (await gh(`/git/commits/${head}`)).data;
    const existing = new Set((await tree(head)).map((t) => t.path));
    const entries = [];
    for (const f of files) {
      if (f.content === null) {
        if (existing.has(f.path)) entries.push({ path: f.path, mode: "100644", type: "blob", sha: null });
        continue;
      }
      const blob = (await gh(`/git/blobs`, { method: "POST", body: { content: f.content.toString("base64"), encoding: "base64" } })).data;
      entries.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
    }
    if (!entries.length) return { revision: head };
    const newTree = (await gh(`/git/trees`, { method: "POST", body: { base_tree: commit.tree.sha, tree: entries } })).data;
    const newCommit = (await gh(`/git/commits`, { method: "POST", body: { message, tree: newTree.sha, parents: [head] } })).data;
    await gh(`/git/refs/heads/${enc(draft)}`, { method: "PATCH", body: { sha: newCommit.sha } });
    return { revision: newCommit.sha };
  }

  async function changes() {
    if (!(await refSha(draft))) return [];
    const cmp = await aheadBehind();
    if (!cmp.ahead_by) return [];
    return (cmp.files || []).map((f) => ({ path: f.filename, status: f.status === "removed" ? "deleted" : f.status === "added" ? "added" : "modified" }));
  }

  async function publish(message) {
    const pending = await changes();
    if (!pending.length) return { published: 0 };
    const r = await gh(`/merges`, { method: "POST", body: { base: live, head: draft, commit_message: message }, ok: [409] });
    if (r.status === 409) {
      const err = new Error("The draft conflicts with a change made directly to the live branch. A developer needs to merge the branches.");
      err.status = 409;
      throw err;
    }
    const liveSha = await refSha(live);
    await gh(`/git/refs/heads/${enc(draft)}`, { method: "PATCH", body: { sha: liveSha, force: true } });
    return { published: pending.length, revision: liveSha };
  }

  async function discardAll() {
    const liveSha = await refSha(live);
    if (await refSha(draft)) await gh(`/git/refs/heads/${enc(draft)}`, { method: "PATCH", body: { sha: liveSha, force: true } });
  }

  // Does the deployed site at `url` come from commit `sha`? (reads the /cms-build.json stamp)
  async function deployedCommit(url) {
    if (!url) return null;
    try {
      const res = await fetch(`${url.replace(/\/$/, "")}/cms-build.json?t=${Date.now()}`, { headers: { "Cache-Control": "no-cache" } });
      if (!res.ok) return null;
      return (await res.json()).commit || null;
    } catch {
      return null;
    }
  }

  async function status() {
    const [liveSha, draftSha] = await Promise.all([refSha(live), refSha(draft)]);
    const previewUrl = env.CMS_PREVIEW_URL || null;
    const liveUrl = env.SITE_URL || env.URL || null;
    const [previewCommit, liveCommit] = await Promise.all([deployedCommit(previewUrl), deployedCommit(liveUrl)]);
    const draftHead = draftSha || liveSha;
    return {
      mode: "github",
      preview: { url: previewUrl, revision: draftHead, ready: previewUrl ? previewCommit === draftHead : null },
      live: { url: liveUrl, revision: liveSha, ready: liveUrl ? liveCommit === liveSha : null },
    };
  }

  return { name: "github", readFile, listFiles, writeFiles, changes, publish, discardAll, status };
}
