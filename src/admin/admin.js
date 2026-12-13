// LightLearnTech admin dashboard. Talks only to /api/admin/* (same origin); no secrets live here.
// Written without inline styles or scripts so it runs under the site's strict Content-Security-Policy.

const $ = (sel, root = document) => root.querySelector(sel);

// ---------- tiny DOM helper ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// ---------- API ----------
class ApiError extends Error {}
async function api(method, path, body) {
  const res = await fetch(`/api/admin${path}`, {
    method,
    credentials: "same-origin",
    headers: { "X-CMS-Request": "1", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* not JSON */ }
  if (res.status === 401 && path !== "/login") { showLogin(); throw new ApiError("Please sign in again."); }
  if (!res.ok) { const e = new ApiError(data.error || `Request failed (${res.status})`); e.data = data; e.status = res.status; throw e; }
  return data;
}

// ---------- toasts + confirm ----------
function toast(msg, kind = "") {
  const t = h("div", { class: `toast ${kind ? "toast--" + kind : ""}`, role: kind === "error" ? "alert" : "status" }, msg);
  $("#toasts").append(t);
  setTimeout(() => t.remove(), kind === "error" ? 7000 : 3500);
}
function confirmBox(text, okLabel = "Confirm", danger = false) {
  const d = $("#confirm");
  $("#confirm-text").textContent = text;
  const ok = $("[data-ok]", d);
  ok.textContent = okLabel;
  ok.className = `btn ${danger ? "btn--danger" : "btn--primary"}`;
  d.showModal();
  return new Promise((resolve) => {
    const done = (v) => { d.close(); ok.onclick = null; $("[data-cancel]", d).onclick = null; resolve(v); };
    ok.onclick = () => done(true);
    $("[data-cancel]", d).onclick = () => done(false);
    d.oncancel = () => resolve(false);
  });
}

// ---------- state ----------
const state = { registry: null, status: null, dirty: false, pollTimer: null };
const humanize = (k) => ({
  q: "Question", a: "Answer", url: "Link address", src: "Image", alt: "Image description (alt text)", photoLabel: "Photo placeholder text",
  caption: "Caption (underneath photo)",
  meta: "Search engine title and description", cta: "Button", text: "Text", heading: "Heading", intro: "Introduction",
  label: "Label", title: "Title", bio: "Biography", tone: "Colour", icon: "Icon", tint: "Placeholder colour", show: "Show this section",
  statStyle: "Figure style", phoneHref: "Phone (for tap-to-call, digits only)", phoneDisplay: "Phone (as shown)",
  logoOnDark: "Logo for dark backgrounds", order: "Order (1 = first)", projectDate: "Date", photo2: "Second photo",
  body: "Main text", eyebrow: "Small label above the heading", description: "Search engine description",
}[k] || String(k).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()));

const LONG_KEYS = new Set(["text", "bio", "summary", "description", "intro", "a", "statement", "mission", "vision", "missionLine", "success", "giving", "emptyText", "source", "belief"]);
const IMAGE_PATH_KEYS = new Set(["logo", "logoOnDark", "defaultShareImage", "image"]);
const isImageObj = (v) => v && typeof v === "object" && !Array.isArray(v) && "src" in v && "alt" in v;
const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

function setDirty(v) {
  state.dirty = v;
  const msg = $(".savebar__msg");
  if (msg) {
    msg.textContent = v ? "You have unsaved edits" : msg.dataset.clean || "";
    msg.classList.toggle("savebar__msg--dirty", v);
  }
}
window.addEventListener("beforeunload", (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });

// ---------- sign in ----------
function showLogin() {
  stopPolling();
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#login-code").value = "";
  setTimeout(() => $("#login-code").focus(), 30);
}
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#login-error"), btn = $("#login-submit");
  err.hidden = true;
  const code = $("#login-code").value;
  if (!code) { err.textContent = "Enter the access code."; err.hidden = false; return; }
  btn.disabled = true; btn.textContent = "Signing in…";
  try {
    await api("POST", "/login", { code });
    $("#login-code").value = "";
    await startApp();
  } catch (ex) {
    err.textContent = ex.message; err.hidden = false;
    $("#login-code").select();
  } finally {
    btn.disabled = false; btn.textContent = "Sign in";
  }
});
$("#logout").addEventListener("click", async () => {
  if (state.dirty && !(await confirmBox("You have unsaved edits. Sign out anyway?", "Sign out", true))) return;
  setDirty(false);
  await api("POST", "/logout").catch(() => {});
  showLogin();
});

// ---------- shell ----------
function openMenu(open) {
  $("#sidebar").classList.toggle("is-open", open);
  $("#sidebar-backdrop").hidden = !open;
  $("#menu-toggle").setAttribute("aria-expanded", String(open));
}
$("#menu-toggle").addEventListener("click", () => openMenu(!$("#sidebar").classList.contains("is-open")));
$("#sidebar-backdrop").addEventListener("click", () => openMenu(false));

function changedIds() {
  return new Set((state.status?.changes || []).map((c) => c.id).filter(Boolean));
}

function renderNav() {
  const r = state.registry, changed = changedIds(), route = location.hash || "#/";
  const link = (href, label, id, sub = false) =>
    h("a", { class: `nav-link${sub ? " nav-link--sub" : ""}${route === href ? " is-active" : ""}`, href, onclick: () => openMenu(false) },
      label, id && changed.has(id) ? h("span", { class: "dot", title: "Unpublished changes" }) : null);
  const docs = (group) => r.documents.filter((d) => d.group === group);
  const nav = $("#nav");
  nav.replaceChildren(
    link("#/", "Dashboard"),
    h("div", { class: "nav-group" }, h("div", { class: "nav-group__title" }, "Pages"),
      docs("Pages").map((d) => link(`#/doc/${encodeURIComponent(d.id)}`, d.title, d.id, true)),
      link("#/collection/customPages", "+ Custom pages", null, true)),
    h("div", { class: "nav-group" }, h("div", { class: "nav-group__title" }, "Content"),
      link("#/collection/projects", "Projects"),
      docs("Shared content").map((d) => link(`#/doc/${encodeURIComponent(d.id)}`, "Shared content", d.id)),
      link("#/media", "Images and media")),
    h("div", { class: "nav-group" }, h("div", { class: "nav-group__title" }, "Settings"),
      docs("Site settings").map((d) => link(`#/doc/${encodeURIComponent(d.id)}`, d.title, d.id)),
      link("#/design", "Design (fonts, colours)", "theme")),
    h("div", { class: "nav-group" }, h("div", { class: "nav-group__title" }, "Go live"),
      link("#/publish", `Review and publish${state.status?.changes?.length ? ` (${state.status.changes.length})` : ""}`)),
  );
}

async function refreshStatus() {
  try {
    state.status = await api("GET", "/status");
  } catch { return; }
  const n = state.status.changes.length;
  const pill = $("#status-pill");
  pill.hidden = false;
  pill.textContent = n ? `${n} unpublished change${n === 1 ? "" : "s"}` : "Everything is published";
  pill.className = `status-pill${n ? "" : " status-pill--ok"}`;
  const pv = $("#preview-link");
  pv.hidden = !(n && state.status.preview.url);
  if (state.status.preview.url) pv.href = state.status.preview.url;
  renderNav();
  document.dispatchEvent(new CustomEvent("cms:status"));
}

function startPolling(ms = 4000) {
  stopPolling();
  state.pollTimer = setInterval(refreshStatus, ms);
}
function stopPolling() { if (state.pollTimer) clearInterval(state.pollTimer); state.pollTimer = null; }

async function startApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  state.registry = await api("GET", "/registry");
  await refreshStatus();
  startPolling(15000);
  route();
}

// ---------- router ----------
let lastHash = location.hash;
window.addEventListener("hashchange", async () => {
  if (state.dirty) {
    const leave = await confirmBox("You have unsaved edits on this page. Leave without saving?", "Leave without saving", true);
    if (!leave) { history.replaceState(null, "", lastHash || "#/"); return; }
    setDirty(false);
  }
  lastHash = location.hash;
  route();
});

async function route() {
  const hash = location.hash || "#/";
  const view = $("#view");
  setDirty(false);
  renderNav();
  view.replaceChildren(h("p", { class: "empty" }, h("span", { class: "spinner" }), " Loading…"));
  window.scrollTo(0, 0);
  try {
    let m;
    if ((m = /^#\/doc\/(.+)$/.exec(hash))) await viewDoc(decodeURIComponent(m[1]));
    else if ((m = /^#\/collection\/(\w+)$/.exec(hash))) await viewCollection(m[1]);
    else if (hash === "#/media") await viewMedia();
    else if (hash === "#/design") await viewDesign();
    else if (hash === "#/publish") await viewPublish();
    else await viewDashboard();
  } catch (e) {
    if (!(e instanceof ApiError && e.message === "Please sign in again.")) view.replaceChildren(h("div", { class: "notice notice--error" }, e.message));
  }
  view.focus({ preventScroll: true });
}

function setTitle(t) { $("#topbar-title").textContent = t; document.title = `${t} | LightLearnTech admin`; }

// ---------- Dashboard ----------
async function viewDashboard() {
  setTitle("Dashboard");
  const r = state.registry, s = state.status;
  const n = s.changes.length;
  const live = buildState(s.live, "Live website");
  const preview = buildState(s.preview, "Preview");
  $("#view").replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "page-head__text" },
      h("span", { class: "eyebrow" }, "Welcome"), h("h1", {}, "Manage the LightLearnTech website"),
      h("p", { class: "lead" }, "Edit any page, swap images and adjust the design. Your edits are saved as a draft first: check them in the preview, then publish them to the live website."))),
    h("div", { class: "grid grid--3" },
      h("div", { class: "panel" }, h("div", { class: "muted" }, "Unpublished changes"), h("div", { class: "stat" }, String(n)),
        h("a", { class: "btn btn--accent btn--sm add-row", href: "#/publish" }, n ? "Review and publish" : "Open publishing")),
      h("div", { class: "panel" }, h("div", { class: "muted" }, "Preview"), preview,
        s.preview.url ? h("a", { class: "btn btn--ghost btn--sm add-row", href: s.preview.url, target: "_blank", rel: "noopener" }, "Open preview ↗") : null),
      h("div", { class: "panel" }, h("div", { class: "muted" }, "Live website"), live,
        s.live.url ? h("a", { class: "btn btn--ghost btn--sm add-row", href: s.live.url, target: "_blank", rel: "noopener" }, "Open live site ↗") : null)),
    h("div", { class: "panel" }, h("h2", { class: "panel__title" }, "Pages"),
      h("div", { class: "tiles" }, r.documents.filter((d) => d.group === "Pages").map((d) =>
        h("a", { class: "tile", href: `#/doc/${encodeURIComponent(d.id)}` }, h("strong", {}, d.title), h("span", {}, d.url))))),
    h("div", { class: "panel" }, h("h2", { class: "panel__title" }, "Everything else"),
      h("div", { class: "tiles" },
        tile("#/collection/projects", "Projects", "Add, edit or remove projects"),
        tile("#/collection/customPages", "Custom pages", "Create simple new pages"),
        tile("#/doc/shared", "Shared content", "Vision, mission, programmes, FAQs, founder…"),
        tile("#/media", "Images and media", "Upload, replace and delete images"),
        tile("#/doc/site", "Site settings", "Contact details, menu, partner, social links"),
        tile("#/design", "Design", "Fonts, colours, buttons and spacing"))),
    r.mode === "local" ? h("p", { class: "notice add-row" }, "Local mode: publishing writes the changes into the project's src/ folder. Commit and push them with Git to update the real website.") : null,
  );
}
const tile = (href, title, sub) => h("a", { class: "tile", href }, h("strong", {}, title), h("span", {}, sub));

function buildState(b, name) {
  if (!b.url) return h("p", { class: "muted" }, `${name} address not configured.`);
  if (b.error) return h("p", { class: "notice notice--error" }, "The last build failed. See the server log.");
  if (b.ready === true) return h("p", {}, h("span", { class: "badge badge--ok" }, "✓ Up to date"));
  if (b.ready === false) return h("p", {}, h("span", { class: "badge badge--draft" }, h("span", { class: "spinner" }), " Building…"));
  return h("p", { class: "muted" }, "Status unknown.");
}

// ---------- Generic form editor ----------
function makeForm(data, ctx) {
  // ctx: { templates, options, hidden }
  const root = h("div", {});
  for (const [k, v] of Object.entries(data)) {
    const el = renderField(data, k, v, k, ctx);
    if (el) root.append(el);
  }
  return root;
}

function blankLike(v) {
  if (Array.isArray(v)) return [];
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ["tone", "icon", "tint", "statStyle"].includes(k) ? x : blankLike(x)]));
  if (typeof v === "string") return "";
  if (typeof v === "boolean") return false;
  return v;
}

function itemTitle(item, i) {
  if (typeof item !== "object" || !item) return `Item ${i + 1}`;
  for (const k of ["title", "name", "label", "q", "heading", "key", "text", "caption"]) if (typeof item[k] === "string" && item[k].trim()) return item[k].replace(/\*/g, "");
  return `Item ${i + 1}`;
}

function renderField(parent, key, value, path, ctx) {
  if (ctx.hidden.includes(key)) return null;
  const label = humanize(key);
  const set = (v) => { parent[key] = v; setDirty(true); };
  const id = "f-" + path.replace(/[^a-zA-Z0-9]+/g, "-");

  if (isImageObj(value)) return imageField(value, label, id, path);

  if (typeof value === "boolean") {
    return h("div", { class: "field" }, h("label", { class: "toggle" },
      h("input", { type: "checkbox", id, checked: value, onchange: (e) => set(e.target.checked) }), label));
  }
  if (typeof value === "number") {
    return h("div", { class: "field" }, h("label", { class: "field__label", for: id }, label),
      h("input", { class: "input", type: "number", id, value: String(value), step: "any", oninput: (e) => { const n = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(n)) set(n); } }));
  }
  if (typeof value === "string") {
    const choices = key === "icon" ? state.registry.icons : key === "tone" ? state.registry.tones : key === "tint" ? state.registry.tints : ctx.options[key];
    if (choices) {
      const list = choices.includes(value) || !value ? choices : [value, ...choices];
      return h("div", { class: "field" }, h("label", { class: "field__label", for: id }, label),
        h("select", { class: "select", id, onchange: (e) => set(e.target.value) }, list.map((c) => h("option", { value: c, selected: c === value }, c))));
    }
    if (IMAGE_PATH_KEYS.has(key) && (!value || value.startsWith("/assets/img/"))) return imagePathField(parent, key, value, label, id);
    const long = LONG_KEYS.has(key) || value.length > 90;
    const hint = /url|website/i.test(key) ? "A page on this site starts with /, for example /contact/. Other websites start with https://"
      : key === "heading" && path.startsWith("hero.") ? "Put *stars* around one word to give it the yellow underline."
      : /\[|\]/.test(value) ? "Text in [square brackets] shows on the site as a placeholder until you replace it." : null;
    const input = long
      ? h("textarea", { class: "textarea", id, rows: Math.min(10, Math.max(3, Math.ceil(value.length / 80))), oninput: (e) => set(e.target.value) })
      : h("input", { class: "input", type: "text", id, oninput: (e) => set(e.target.value) });
    input.value = value;
    return h("div", { class: "field" }, h("label", { class: "field__label", for: id }, label), input, hint ? h("p", { class: "field__hint" }, hint) : null);
  }
  if (Array.isArray(value)) return arrayField(parent, key, value, label, path, ctx);
  if (value && typeof value === "object") {
    const fs = h("fieldset", { class: "fieldset" }, h("legend", {}, label));
    for (const [k, v] of Object.entries(value)) {
      const el = renderField(value, k, v, `${path}.${k}`, ctx);
      if (el) fs.append(el);
    }
    return fs;
  }
  return null;
}

function arrayField(parent, key, arr, label, path, ctx) {
  const tplKey = path.replace(/\.\d+(?=\.|$)/g, "");
  const tpl = ctx.templates[tplKey] ?? ctx.templates[key];
  const isStrings = arr.length ? arr.every((x) => typeof x === "string") : typeof tpl === "string" || tpl === undefined;
  const wrap = h("fieldset", { class: "fieldset" }, h("legend", {}, label));
  const list = h("div", { class: "items" });
  wrap.append(list);
  const openSet = new Set();

  const move = (i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; setDirty(true); draw(); };
  const remove = async (i) => {
    if (!(await confirmBox(`Remove “${itemTitle(arr[i], i)}”?`, "Remove", true))) return;
    arr.splice(i, 1); setDirty(true); draw();
  };
  const tools = (i) => h("div", { class: "item__tools" },
    h("button", { class: "icon-btn icon-btn--sm", type: "button", title: "Move up", "aria-label": "Move up", disabled: i === 0, onclick: () => move(i, -1) }, "↑"),
    h("button", { class: "icon-btn icon-btn--sm", type: "button", title: "Move down", "aria-label": "Move down", disabled: i === arr.length - 1, onclick: () => move(i, 1) }, "↓"),
    h("button", { class: "icon-btn icon-btn--sm", type: "button", title: "Remove", "aria-label": "Remove", onclick: () => remove(i) }, "✕"));

  function draw() {
    list.replaceChildren();
    if (!arr.length) list.append(h("p", { class: "muted" }, "Nothing here yet."));
    arr.forEach((item, i) => {
      if (isStrings) {
        const long = item.length > 90;
        const input = long ? h("textarea", { class: "textarea", rows: 3 }) : h("input", { class: "input", type: "text" });
        input.value = item;
        input.setAttribute("aria-label", `${label} ${i + 1}`);
        input.addEventListener("input", (e) => { arr[i] = e.target.value; setDirty(true); });
        list.append(h("div", { class: "str-row" }, input, tools(i)));
      } else {
        const box = h("div", { class: `item${openSet.has(i) ? " is-open" : ""}` });
        const title = h("button", { class: "item__toggle", type: "button", "aria-expanded": String(openSet.has(i)) }, itemTitle(item, i));
        title.addEventListener("click", () => {
          const open = box.classList.toggle("is-open");
          title.setAttribute("aria-expanded", String(open));
          open ? openSet.add(i) : openSet.delete(i);
        });
        const body = h("div", { class: "item__body" });
        if (item && typeof item === "object") {
          if (isImageObj(item)) body.append(imageField(item, "Image", `f-${path}-${i}`, `${path}.${i}`));
          else for (const [k, v] of Object.entries(item)) {
            const el = renderField(item, k, v, `${path}.${i}.${k}`, ctx);
            if (el) body.append(el);
          }
          body.addEventListener("input", () => { title.textContent = itemTitle(item, i); });
        }
        box.append(h("div", { class: "item__head" }, title, tools(i)), body);
        list.append(box);
      }
    });
  }
  draw();
  const canAdd = isStrings || tpl !== undefined || arr.length;
  if (canAdd) {
    wrap.append(h("button", { class: "btn btn--ghost btn--sm add-row", type: "button", onclick: () => {
      const fresh = isStrings ? "" : structuredClone(tpl !== undefined ? tpl : blankLike(arr[arr.length - 1]));
      arr.push(fresh);
      openSet.add(arr.length - 1);
      setDirty(true); draw();
      const last = list.lastElementChild?.querySelector("input, textarea, select");
      last?.focus();
    } }, `+ Add ${isStrings ? "line" : "item"}`));
  }
  return wrap;
}

// Thumbnails: the public address works for published images; brand-new draft images come through the API.
function thumbImg(url, alt = "") {
  const img = h("img", { src: url, alt, loading: "lazy" });
  img.addEventListener("error", () => {
    if (img.dataset.fallback || !url || !url.startsWith("/assets/img/")) return;
    img.dataset.fallback = "1";
    img.src = `/api/admin/media/file?path=${encodeURIComponent("src" + url)}`;
  }, { once: true });
  return img;
}

function imageField(obj, label, id, path) {
  const thumb = h("div", { class: "image-field__thumb" });
  const pathEl = h("div", { class: "image-field__path" });
  const removeBtn = h("button", { class: "btn btn--ghost btn--sm", type: "button" }, "Remove image");
  const draw = () => {
    thumb.replaceChildren(obj.src ? thumbImg(obj.src, "") : h("span", {}, "No image (placeholder shows)"));
    pathEl.textContent = obj.src || "";
    removeBtn.hidden = !obj.src;
  };
  removeBtn.addEventListener("click", () => { obj.src = ""; setDirty(true); draw(); });
  const caption = h("input", { class: "input", type: "text", id: id + "-caption", placeholder: "Caption displayed underneath the photo (optional)" });
  caption.value = obj.caption || "";
  caption.addEventListener("input", (e) => { obj.caption = e.target.value; setDirty(true); });
  const alt = h("input", { class: "input", type: "text", id: id + "-alt", placeholder: "Describe the photo for people who cannot see it" });
  alt.value = obj.alt || "";
  alt.addEventListener("input", (e) => { obj.alt = e.target.value; setDirty(true); });
  draw();
  return h("div", { class: "field" }, h("span", { class: "field__label" }, label),
    h("div", { class: "image-field" }, thumb,
      h("div", { class: "image-field__side" },
        h("div", { class: "image-field__buttons" },
          h("button", { class: "btn btn--primary btn--sm", type: "button", onclick: async () => {
            const url = await pickImage();
            if (url) { obj.src = url; setDirty(true); draw(); }
          } }, obj.src ? "Change image" : "Choose image"), removeBtn),
        pathEl,
        h("label", { class: "field__hint", for: id + "-caption" }, "Caption (underneath photo)"), caption,
        h("label", { class: "field__hint", for: id + "-alt" }, "Image description (alt text)"), alt)));
}

function imagePathField(parent, key, value, label, id) {
  const thumb = h("div", { class: "image-field__thumb" });
  const pathEl = h("div", { class: "image-field__path" });
  const draw = () => { thumb.replaceChildren(parent[key] ? thumbImg(parent[key]) : h("span", {}, "No image")); pathEl.textContent = parent[key]; };
  draw();
  return h("div", { class: "field" }, h("span", { class: "field__label" }, label),
    h("div", { class: "image-field" }, thumb, h("div", { class: "image-field__side" },
      h("div", { class: "image-field__buttons" }, h("button", { class: "btn btn--primary btn--sm", type: "button", onclick: async () => {
        const url = await pickImage();
        if (url) { parent[key] = url; setDirty(true); draw(); }
      } }, "Change image")), pathEl)));
}

// ---------- Document editor ----------
async function viewDoc(id) {
  const doc = await api("GET", `/doc?id=${encodeURIComponent(id)}`);
  if (doc.kind === "theme") { location.hash = "#/design"; return; }
  setTitle(doc.title);
  const data = structuredClone(doc.data);
  const ctx = { templates: doc.templates, options: doc.options, hidden: state.registry.hiddenKeys };
  const errors = h("div", {});
  let body = doc.body;
  const previewHref = () => (state.status.preview.url ? state.status.preview.url.replace(/\/$/, "") + doc.url : null);

  const head = h("div", { class: "page-head" },
    h("div", { class: "page-head__text" },
      h("span", { class: "eyebrow" }, doc.collection ? state.registry.collections[doc.collection].title : "Editing"),
      h("h1", {}, doc.kind === "markdown" && data.title ? data.title : doc.title),
      h("p", { class: "muted" }, doc.url, " ", doc.changed ? h("span", { class: "badge badge--draft" }, "Unpublished changes") : h("span", { class: "badge badge--ok" }, "Published"))),
    h("div", { class: "page-head__actions" },
      doc.url && doc.url !== "/404.html" ? h("a", { class: "btn btn--ghost btn--sm", href: doc.url, target: "_blank", rel: "noopener" }, "View live ↗") : null,
      previewHref() ? h("a", { class: "btn btn--ghost btn--sm", href: previewHref(), target: "_blank", rel: "noopener" }, "Preview draft ↗") : null));

  const form = makeForm(data, ctx);
  const sections = [head, errors];
  if (data._comment) sections.push(h("p", { class: "notice form-help" }, data._comment));
  sections.push(h("div", { class: "panel" }, form));

  if (doc.kind === "markdown") {
    const ta = h("textarea", { class: "textarea textarea--code", id: "md-body", spellcheck: "true" });
    ta.value = body || "";
    ta.addEventListener("input", (e) => { body = e.target.value; setDirty(true); });
    sections.push(h("div", { class: "panel" },
      h("label", { class: "field__label", for: "md-body" }, doc.collection === "projects" ? "Extra text below the project sections (optional)" : "Main text"),
      h("p", { class: "field__hint" }, "Markdown: ## Heading, **bold**, *italic*, - list item, [link text](https://…). Write {email} for the contact email."),
      ta));
  }

  const saveBtn = h("button", { class: "btn btn--primary", type: "button" }, "Save draft");
  const msg = h("span", { class: "savebar__msg", "data-clean": doc.changed ? "Saved as a draft, not published yet" : "No unsaved edits" }, doc.changed ? "Saved as a draft, not published yet" : "No unsaved edits");
  const bar = h("div", { class: "savebar" }, msg,
    doc.changed ? h("button", { class: "btn btn--ghost", type: "button", onclick: async () => {
      if (!(await confirmBox("Undo all unpublished changes to this item and go back to the live version?", "Undo changes", true))) return;
      await api("POST", "/revert", { path: doc.path });
      toast("Changes undone", "ok"); setDirty(false); await refreshStatus(); route();
    } }, "Undo unpublished changes") : null,
    doc.collection ? h("button", { class: "btn btn--danger", type: "button", onclick: async () => {
      if (!(await confirmBox(`Delete “${data.title}”? It disappears from the site when you publish.`, "Delete", true))) return;
      await api("DELETE", `/doc?id=${encodeURIComponent(doc.id)}`);
      setDirty(false); toast("Deleted (publish to remove it from the live site)", "ok");
      await refreshStatus(); location.hash = `#/collection/${doc.collection}`;
    } }, "Delete") : null,
    saveBtn);
  sections.push(bar);

  saveBtn.addEventListener("click", async () => {
    saveBtn.disabled = true; saveBtn.textContent = "Saving…"; errors.replaceChildren();
    try {
      await api("PUT", "/doc", { id: doc.id, data, body });
      setDirty(false);
      toast("Draft saved. Check it in the preview, then publish.", "ok");
      msg.dataset.clean = "Saved as a draft, not published yet";
      msg.textContent = msg.dataset.clean;
      await refreshStatus();
      startPolling(4000);
    } catch (e) {
      const list = e.data?.errors;
      errors.replaceChildren(h("div", { class: "notice notice--error form-help" }, e.message, list ? h("ul", {}, list.map((x) => h("li", {}, x))) : null));
      errors.scrollIntoView({ behavior: "smooth", block: "center" });
    } finally {
      saveBtn.disabled = false; saveBtn.textContent = "Save draft";
    }
  });
  $("#view").replaceChildren(...sections);
}

// ---------- Collections ----------
async function viewCollection(name) {
  const c = state.registry.collections[name];
  if (!c) throw new Error("Unknown section");
  setTitle(c.title);
  const { items } = await api("GET", `/collection?name=${name}`);
  const changed = changedIds();
  const title = h("input", { class: "input", type: "text", id: "new-title", maxlength: "200", placeholder: name === "projects" ? "e.g. School Robotics Club" : "e.g. Annual Report 2026" });
  const slug = h("input", { class: "input", type: "text", id: "new-slug", maxlength: "80", placeholder: "made from the title" });
  let slugTouched = false;
  const mkSlug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);
  title.addEventListener("input", () => { if (!slugTouched) slug.value = mkSlug(title.value); });
  slug.addEventListener("input", () => { slugTouched = true; });
  const addErr = h("p", { class: "notice notice--error", hidden: true });
  const form = h("form", { class: "panel" },
    h("h2", { class: "panel__title" }, name === "projects" ? "Add a project" : "Add a page"),
    h("div", { class: "grid grid--2" },
      h("div", { class: "field" }, h("label", { class: "field__label", for: "new-title" }, "Title"), title),
      h("div", { class: "field" }, h("label", { class: "field__label", for: "new-slug" }, "Address"), slug,
        h("p", { class: "field__hint" }, c.urlPattern.replace("{slug}", "…"), " Lowercase letters, numbers and hyphens."))),
    addErr,
    h("button", { class: "btn btn--primary", type: "submit" }, "Create"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault(); addErr.hidden = true;
    try {
      const r = await api("POST", "/collection", { collection: name, title: title.value, slug: slug.value || undefined });
      toast("Created as a draft", "ok"); await refreshStatus();
      location.hash = `#/doc/${encodeURIComponent(r.id)}`;
    } catch (ex) { addErr.textContent = ex.message; addErr.hidden = false; }
  });
  $("#view").replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "page-head__text" }, h("h1", {}, c.title), h("p", { class: "lead" }, c.description))),
    h("div", { class: "panel" }, items.length
      ? h("ul", { class: "list" }, items.map((it) => h("li", { class: "list-row" },
          h("div", { class: "list-row__main" },
            h("a", { class: "list-row__title", href: `#/doc/${encodeURIComponent(it.id)}` }, it.title),
            h("span", { class: "muted" }, it.url, name === "projects" ? ` · order ${it.order}` : "")),
          changed.has(it.id) ? h("span", { class: "badge badge--draft" }, "Unpublished") : null,
          h("div", { class: "list-row__actions" }, h("a", { class: "btn btn--ghost btn--sm", href: `#/doc/${encodeURIComponent(it.id)}` }, "Edit")))))
      : h("p", { class: "empty" }, "None yet.")),
    form);
}

// ---------- Image processing + upload ----------
const MAX_DIM = 2000;
async function processImage(file, targetMime) {
  const isAllowedType = /^image\/(png|jpeg|jpg|pjpeg|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!isAllowedType) throw new Error(`${file.name}: only PNG, JPEG and WebP images can be uploaded.`);
  if (file.size > 30 * 1024 * 1024) throw new Error(`${file.name}: the file is too large.`);
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_DIM / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), hgt = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = hgt;
  const g = canvas.getContext("2d");
  if (targetMime === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, w, hgt); }
  g.drawImage(bmp, 0, 0, w, hgt);
  const toBlob = (type, q) => new Promise((res) => canvas.toBlob(res, type, q));
  let blob = await toBlob(targetMime, 0.82);
  if (!blob || blob.type !== targetMime) {
    if (targetMime !== "image/webp") throw new Error("This browser cannot produce that image format.");
    blob = await toBlob("image/jpeg", 0.84); // browsers without WebP encoding
  }
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return { data: btoa(bin), width: w, height: hgt, size: buf.length };
}

async function uploadFile(file, replace = null) {
  const ext = replace ? replace.split(".").pop().toLowerCase() : "webp";
  const mime = ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "image/webp";
  const img = await processImage(file, mime);
  return api("POST", "/media", { name: file.name, data: img.data, replace });
}

// ---------- Image picker ----------
let pickerResolve = null;
async function pickImage() {
  const d = $("#picker");
  const grid = $("#picker-grid"), search = $("#picker-search");
  search.value = "";
  grid.replaceChildren(h("p", { class: "empty" }, h("span", { class: "spinner" }), " Loading images…"));
  d.showModal();
  const load = async () => {
    const { items } = await api("GET", "/media");
    const draw = () => {
      const q = search.value.toLowerCase();
      grid.replaceChildren(...items.filter((m) => m.path.toLowerCase().includes(q)).map((m) => {
        const card = h("button", { class: "media-card", type: "button", title: m.path },
          h("div", { class: "media-card__img" }, thumbImg(m.url)),
          h("div", { class: "media-card__body" }, h("span", { class: "media-card__name" }, m.path.split("/").pop()), h("span", { class: "muted" }, m.folder)));
        card.addEventListener("click", () => { d.close(); pickerResolve?.(m.url); pickerResolve = null; });
        return card;
      }));
      if (!grid.children.length) grid.append(h("p", { class: "empty" }, "No images match."));
    };
    search.oninput = draw;
    draw();
  };
  await load();
  $("#picker-upload").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      toast("Uploading…");
      const r = await uploadFile(f);
      toast("Image uploaded", "ok");
      refreshStatus();
      d.close(); pickerResolve?.(r.url); pickerResolve = null;
    } catch (ex) { toast(ex.message, "error"); }
  };
  return new Promise((resolve) => {
    pickerResolve = resolve;
    d.onclose = () => { if (pickerResolve) { pickerResolve(null); pickerResolve = null; } };
  });
}
$("#picker [data-close]").addEventListener("click", () => $("#picker").close());

// ---------- Photo slot discovery for documents ----------
function extractDocumentSlots(docId, data) {
  const slots = [];
  if (!data || typeof data !== "object") return slots;

  if (docId === "page:home") {
    slots.push({
      id: "hero.collage.large",
      label: "Hero banner: Large photo (top-left)",
      get: () => data.hero?.collage?.large?.photo,
      caption: data.hero?.collage?.large?.photo?.caption,
      alt: data.hero?.collage?.large?.photo?.alt,
      set: (p) => {
        data.hero ||= {}; data.hero.collage ||= {};
        if (!data.hero.collage.large) data.hero.collage.large = { label: "Students during a visit", photo: p };
        else data.hero.collage.large.photo = p;
      }
    });
    slots.push({
      id: "hero.collage.small",
      label: "Hero banner: Small photo (top-right)",
      get: () => data.hero?.collage?.small?.photo,
      caption: data.hero?.collage?.small?.photo?.caption,
      alt: data.hero?.collage?.small?.photo?.alt,
      set: (p) => {
        data.hero ||= {}; data.hero.collage ||= {};
        if (!data.hero.collage.small) data.hero.collage.small = { label: "Girls at a laptop", photo: p };
        else data.hero.collage.small.photo = p;
      }
    });
    slots.push({
      id: "hero.collage.wide",
      label: "Hero banner: Wide photo (bottom)",
      get: () => data.hero?.collage?.wide?.photo,
      caption: data.hero?.collage?.wide?.photo?.caption,
      alt: data.hero?.collage?.wide?.photo?.alt,
      set: (p) => {
        data.hero ||= {}; data.hero.collage ||= {};
        if (!data.hero.collage.wide) data.hero.collage.wide = { label: "A class at the camp", photo: p };
        else data.hero.collage.wide.photo = p;
      }
    });
    if (Array.isArray(data.visits?.items)) {
      data.visits.items.forEach((item, i) => {
        slots.push({
          id: `visits.items.${i}`,
          label: `From our visits #${i + 1}: ${item.label || item.caption || "Photo"}`,
          get: () => item.photo,
          caption: item.caption || item.photo?.caption,
          alt: item.photo?.alt,
          set: (p) => {
            item.photo = p;
            if (p.caption) item.caption = p.caption;
          }
        });
      });
      slots.push({
        id: "visits.items.new",
        label: "+ Add as a new photo in 'From our visits'",
        isNew: true,
        set: (p) => {
          data.visits ||= {};
          data.visits.items ||= [];
          data.visits.items.push({
            label: p.caption ? p.caption.slice(0, 40) : "Visit moment",
            caption: p.caption || "[Place, date]",
            photo: p
          });
        }
      });
    }
    return slots;
  }

  if (docId === "page:gallery") {
    if (Array.isArray(data.items)) {
      data.items.forEach((item, i) => {
        slots.push({
          id: `items.${i}`,
          label: `Gallery photo #${i + 1}: ${item.label || item.caption || "Photo"}`,
          get: () => item.photo,
          caption: item.caption || item.photo?.caption,
          alt: item.photo?.alt,
          set: (p) => {
            item.photo = p;
            if (p.caption) item.caption = p.caption;
          }
        });
      });
      slots.push({
        id: "items.new",
        label: "+ Add as a new photo to Gallery",
        isNew: true,
        set: (p) => {
          data.items ||= [];
          data.items.push({
            label: p.caption ? p.caption.slice(0, 40) : "Gallery photo",
            caption: p.caption || "[Place, date]",
            categories: "schools",
            photo: p
          });
        }
      });
    }
    return slots;
  }

  if (docId === "page:ourTeam") {
    if (Array.isArray(data.members)) {
      data.members.forEach((m, i) => {
        slots.push({
          id: `members.${i}`,
          label: `Team member: ${m.name || "Member " + (i + 1)}`,
          get: () => m.photo,
          caption: m.photo?.caption || m.caption,
          alt: m.photo?.alt,
          set: (p) => {
            m.photo = p;
            if (p.caption) m.caption = p.caption;
          }
        });
      });
      slots.push({
        id: "members.new",
        label: "+ Add as a new team member",
        isNew: true,
        set: (p) => {
          data.members ||= [];
          data.members.push({
            name: p.caption || "New member",
            role: "Team",
            photo: p,
            bio: "",
            tone: "blue"
          });
        }
      });
    }
    return slots;
  }

  if (docId === "page:foundationalEducation") {
    slots.push({
      id: "intro.photo",
      label: "Introduction photo (Classroom lesson)",
      get: () => data.intro?.photo,
      caption: data.intro?.photo?.caption,
      alt: data.intro?.photo?.alt,
      set: (p) => { data.intro ||= {}; data.intro.photo = p; }
    });
    return slots;
  }

  if (docId === "page:technologyExposure") {
    slots.push({
      id: "intro.photo",
      label: "Introduction photo (Learners at laptops)",
      get: () => data.intro?.photo,
      caption: data.intro?.photo?.caption,
      alt: data.intro?.photo?.alt,
      set: (p) => { data.intro ||= {}; data.intro.photo = p; }
    });
    return slots;
  }

  if (docId === "page:girlsInTechnology") {
    slots.push({
      id: "opening.photo",
      label: "Opening photo (Girls at work)",
      get: () => data.opening?.photo,
      caption: data.opening?.photo?.caption,
      alt: data.opening?.photo?.alt,
      set: (p) => { data.opening ||= {}; data.opening.photo = p; }
    });
    return slots;
  }

  if (docId === "page:news") {
    if (Array.isArray(data.stories)) {
      data.stories.forEach((s, i) => {
        slots.push({
          id: `stories.${i}`,
          label: `News story #${i + 1}: ${s.title || "Story"}`,
          get: () => s.photo,
          caption: s.photo?.caption,
          alt: s.photo?.alt,
          set: (p) => { s.photo = p; }
        });
      });
      slots.push({
        id: "stories.new",
        label: "+ Add as a new news story",
        isNew: true,
        set: (p) => {
          data.stories ||= [];
          data.stories.push({
            title: p.caption || "New story",
            category: "General",
            date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
            summary: "",
            url: "",
            photo: p
          });
        }
      });
    }
    return slots;
  }

  if (docId === "shared") {
    slots.push({
      id: "founder.portrait",
      label: "Founder portrait (Peace Hanoch M.)",
      get: () => data.founder?.portrait,
      caption: data.founder?.portrait?.caption,
      alt: data.founder?.portrait?.alt,
      set: (p) => { data.founder ||= {}; data.founder.portrait = p; }
    });
    if (Array.isArray(data.whoWeReach)) {
      data.whoWeReach.forEach((r, i) => {
        slots.push({
          id: `whoWeReach.${i}`,
          label: `Who we reach: ${r.title || "Group " + (i + 1)}`,
          get: () => r.photo,
          caption: r.photo?.caption,
          alt: r.photo?.alt,
          set: (p) => { r.photo = p; }
        });
      });
    }
    return slots;
  }

  if (docId.startsWith("projects/")) {
    slots.push({
      id: "photo",
      label: "Primary project photo",
      get: () => data.photo,
      caption: data.photo?.caption,
      alt: data.photo?.alt,
      set: (p) => { data.photo = p; }
    });
    slots.push({
      id: "photo2",
      label: "Second project photo",
      get: () => data.photo2,
      caption: data.photo2?.caption,
      alt: data.photo2?.alt,
      set: (p) => { data.photo2 = p; }
    });
    return slots;
  }

  // Generic fallback: traverse data looking for photo objects
  function walkData(obj, path = "") {
    if (!obj || typeof obj !== "object") return;
    if (isImageObj(obj)) {
      slots.push({
        id: path,
        label: humanize(path.split(".").pop()) + ` (${path})`,
        get: () => obj,
        caption: obj.caption,
        alt: obj.alt,
        set: (p) => { Object.assign(obj, p); }
      });
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (k === "photo" && isImageObj(v)) {
        slots.push({
          id: path ? `${path}.${k}` : k,
          label: (obj.label || obj.title || obj.name || humanize(k)) + ` (${path || k})`,
          get: () => v,
          caption: obj.caption || v.caption,
          alt: v.alt,
          set: (p) => {
            obj.photo = p;
            if (p.caption && obj.caption !== undefined) obj.caption = p.caption;
          }
        });
      } else if (v && typeof v === "object") {
        walkData(v, path ? `${path}.${k}` : k);
      }
    }
  }
  walkData(data);
  return slots;
}

// ---------- Image placement modal ----------
async function openPlacementModal({ url = "", file = null, name = "", alt = "", caption = "", targetDocId = null, targetSlotId = null } = {}) {
  const d = $("#placement");
  const preview = $("#placement-preview");
  const pageSel = $("#placement-page");
  const slotSel = $("#placement-slot");
  const captionInput = $("#placement-caption");
  const altInput = $("#placement-alt");
  const errBox = $("#placement-error");
  const submitBtn = $("#placement-submit");
  const slotHint = $("#placement-slot-hint");

  errBox.hidden = true;
  errBox.textContent = "";
  submitBtn.disabled = false;
  submitBtn.textContent = "Save & place on page";

  preview.replaceChildren();
  let previewImgSrc = url;
  if (file) {
    try { previewImgSrc = URL.createObjectURL(file); } catch { previewImgSrc = ""; }
  }
  const thumbBox = h("div", { class: "placement-preview__thumb" });
  if (previewImgSrc) {
    thumbBox.append(thumbImg(previewImgSrc));
  }
  const displayName = name || file?.name || url.split("/").pop() || "Image";
  const displayMeta = file ? `${fmtSize(file.size)} · will be compressed & uploaded` : (url ? `Media library image: ${url}` : "");
  preview.append(
    thumbBox,
    h("div", { class: "placement-preview__info" },
      h("span", { class: "placement-preview__name" }, displayName),
      h("span", { class: "muted" }, displayMeta))
  );

  let projectItems = [];
  try {
    const pRes = await api("GET", "/collection?name=projects");
    projectItems = pRes.items || [];
  } catch {}

  const allPages = [
    ...state.registry.documents.filter((doc) => doc.kind !== "theme" && !doc.id.startsWith("legal:") && doc.id !== "forms"),
    ...projectItems.map((p) => ({ id: p.id, title: `Project: ${p.title}`, group: "Projects" }))
  ];

  const defaultPage = targetDocId || "page:home";
  pageSel.replaceChildren(
    ...allPages.map((p) => h("option", { value: p.id, selected: p.id === defaultPage }, `${p.title}${p.group ? " (" + p.group + ")" : ""}`))
  );

  let currentDoc = null;
  let currentSlots = [];

  async function loadSlots(pageId) {
    slotSel.replaceChildren(h("option", { value: "" }, "Loading slots…"));
    slotHint.textContent = "";
    try {
      currentDoc = await api("GET", `/doc?id=${encodeURIComponent(pageId)}`);
      currentSlots = extractDocumentSlots(pageId, currentDoc.data);
      slotSel.replaceChildren();
      if (!currentSlots.length) {
        slotSel.append(h("option", { value: "" }, "No photo slots on this page"));
        slotHint.textContent = "This page does not have photo slots. Choose another page.";
        return;
      }
      currentSlots.forEach((slot, i) => {
        slotSel.append(h("option", { value: slot.id, selected: slot.id === targetSlotId || i === 0 }, slot.label));
      });
      updateSlotInfo();
    } catch (err) {
      slotSel.replaceChildren(h("option", { value: "" }, "Could not load page"));
      slotHint.textContent = err.message;
    }
  }

  function updateSlotInfo() {
    const selectedId = slotSel.value;
    const slot = currentSlots.find((s) => s.id === selectedId);
    if (!slot) return;
    if (slot.isNew) {
      slotHint.textContent = "A new photo entry will be added with this caption and image.";
      captionInput.value = caption || "";
      altInput.value = alt || (file ? file.name.replace(/\.[^.]+$/, "") : "");
      return;
    }
    const cur = slot.get ? slot.get(currentDoc.data) : null;
    if (cur && cur.src) {
      slotHint.textContent = `Currently has: ${cur.src.split("/").pop()} (will be replaced)`;
    } else {
      slotHint.textContent = "Slot is currently empty (displays placeholder until replaced)";
    }
    if (!captionInput.value || captionInput.value === caption) {
      captionInput.value = slot.caption || cur?.caption || caption || "";
    }
    if (!altInput.value || altInput.value === alt) {
      altInput.value = slot.alt || cur?.alt || alt || "";
    }
  }

  pageSel.onchange = () => loadSlots(pageSel.value);
  slotSel.onchange = updateSlotInfo;

  await loadSlots(pageSel.value);

  submitBtn.onclick = async () => {
    errBox.hidden = true;
    const pageId = pageSel.value;
    const slotId = slotSel.value;
    const slot = currentSlots.find((s) => s.id === slotId);
    if (!slot) {
      errBox.textContent = "Please select a photo slot on the chosen page.";
      errBox.hidden = false;
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = "Saving…";
    try {
      let finalUrl = url;
      if (file) {
        toast("Uploading image…");
        const uploadRes = await uploadFile(file);
        finalUrl = uploadRes.url;
      }
      if (!finalUrl) throw new Error("No image URL available.");

      const captionVal = captionInput.value.trim();
      const altVal = altInput.value.trim();
      const photoObj = { src: finalUrl, alt: altVal, caption: captionVal };

      currentDoc = await api("GET", `/doc?id=${encodeURIComponent(pageId)}`);
      const freshSlots = extractDocumentSlots(pageId, currentDoc.data);
      const targetSlot = freshSlots.find((s) => s.id === slotId) || slot;

      targetSlot.set(photoObj);

      await api("PUT", "/doc", { id: currentDoc.id, data: currentDoc.data, body: currentDoc.body });
      d.close();
      toast(`Picture placed on “${currentDoc.title}” with caption!`, "ok");
      await refreshStatus();
      if (location.hash.startsWith("#/doc/") && decodeURIComponent(location.hash.slice(7)) === currentDoc.id) {
        route();
      } else if (location.hash === "#/media") {
        route();
      }
    } catch (ex) {
      errBox.textContent = ex.message;
      errBox.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = "Save & place on page";
    }
  };

  $("[data-cancel]", d).onclick = () => d.close();
  $("[data-close]", d).onclick = () => d.close();

  d.showModal();
}

// ---------- Media library ----------
async function viewMedia() {
  setTitle("Images and media");
  const { items } = await api("GET", "/media");
  const folders = [...new Set(items.map((m) => m.folder))].sort();
  const search = h("input", { class: "input input--search", type: "search", placeholder: "Search by file name", "aria-label": "Search images" });
  const folderSel = h("select", { class: "select input--search", "aria-label": "Folder" }, h("option", { value: "" }, "All folders"), folders.map((f) => h("option", { value: f }, f)));
  const grid = h("div", { class: "media-grid" });

  const fileInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", multiple: true, class: "visually-hidden", id: "media-upload" });
  const placeFileInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", class: "visually-hidden", id: "media-upload-place" });

  placeFileInput.addEventListener("change", () => {
    const f = placeFileInput.files[0];
    placeFileInput.value = "";
    if (f) openPlacementModal({ file: f, name: f.name });
  });

  const drop = h("div", { class: "dropzone" },
    h("p", {}, h("strong", {}, "Drag photos here"), " or ",
      h("label", { for: "media-upload-place", class: "btn btn--primary btn--sm" }, "Upload & place on page"), " ",
      h("label", { for: "media-upload", class: "btn btn--ghost btn--sm" }, "Upload to library"),
      placeFileInput, fileInput),
    h("p", { class: "muted add-row" }, "Photos are resized to at most 2000 px and compressed to WebP in your browser before upload. Use only real LightLearnTech photos, and never show a displaced child's face or name without a guardian's consent."));

  async function uploadMany(files) {
    let okCount = 0;
    for (const f of files) {
      try { toast(`Uploading ${f.name}…`); await uploadFile(f); okCount++; }
      catch (e) { toast(e.message, "error"); }
    }
    if (okCount) { toast(`${okCount} image${okCount === 1 ? "" : "s"} uploaded as a draft`, "ok"); await refreshStatus(); route(); }
  }
  fileInput.addEventListener("change", () => uploadMany([...fileInput.files]));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("is-over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("is-over");
    const files = [...e.dataTransfer.files];
    if (files.length === 1 && (/^image\//i.test(files[0].type) || /\.(png|jpe?g|webp)$/i.test(files[0].name))) {
      openPlacementModal({ file: files[0], name: files[0].name });
    } else {
      uploadMany(files);
    }
  });

  const draw = () => {
    const q = search.value.toLowerCase(), f = folderSel.value;
    const shown = items.filter((m) => (!f || m.folder === f) && m.path.toLowerCase().includes(q));
    grid.replaceChildren(...shown.map(mediaCard));
    if (!shown.length) grid.append(h("p", { class: "empty" }, "No images match."));
  };
  search.addEventListener("input", draw);
  folderSel.addEventListener("change", draw);

  function mediaCard(m) {
    const replaceInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", class: "visually-hidden" });
    replaceInput.addEventListener("change", async () => {
      const file = replaceInput.files[0];
      if (!file) return;
      try { toast("Replacing…"); await uploadFile(file, m.path); toast("Image replaced everywhere it is used (after publishing)", "ok"); await refreshStatus(); route(); }
      catch (e) { toast(e.message, "error"); }
    });
    return h("div", { class: "media-card" },
      h("div", { class: "media-card__img" }, thumbImg(m.url)),
      h("div", { class: "media-card__body" },
        h("span", { class: "media-card__name" }, m.path.split("/").pop()),
        h("span", { class: "muted" }, `${m.folder} · ${fmtSize(m.size)}`),
        m.draft ? h("span", {}, h("span", { class: "badge badge--draft" }, m.draft === "added" ? "New, unpublished" : "Changed, unpublished")) : null,
        h("span", { class: "muted" }, m.usedBy.length ? `Used on: ${m.usedBy.join(", ")}` : m.protected ? "Used by the site layout" : "Not used in page content")),
      h("div", { class: "media-card__actions" },
        h("button", { class: "btn btn--primary btn--sm", type: "button", onclick: () => {
          openPlacementModal({ url: m.url, name: m.path.split("/").pop() });
        } }, "Place on page"),
        h("button", { class: "btn btn--ghost btn--sm", type: "button", onclick: async () => {
          try { await navigator.clipboard.writeText(m.url); toast("Image address copied"); } catch { toast(m.url); }
        } }, "Copy address"),
        h("label", { class: "btn btn--ghost btn--sm" }, "Replace", replaceInput),
        m.protected ? null : h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: async () => {
          const used = m.usedBy.length ? ` It is still used on: ${m.usedBy.join(", ")}. Those places will show a broken image.` : "";
          if (!(await confirmBox(`Delete ${m.path.split("/").pop()}?${used}`, "Delete image", true))) return;
          try { await api("DELETE", `/media?path=${encodeURIComponent(m.path)}${m.usedBy.length ? "&force=1" : ""}`); toast("Image deleted (publish to remove it from the live site)", "ok"); await refreshStatus(); route(); }
          catch (e) { toast(e.message, "error"); }
        } }, "Delete")));
  }
  draw();
  $("#view").replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "page-head__text" }, h("h1", {}, "Images and media"),
      h("p", { class: "lead" }, "Upload photos, specify which page and slot each picture goes to with its caption, replace an image everywhere it appears, or delete images you no longer need."))),
    drop, h("div", { class: "media-tools" }, search, folderSel, h("span", { class: "muted" }, `${items.length} images`)), grid);
}

// ---------- Design ----------
async function viewDesign(override = null) {
  setTitle("Design");
  const doc = await api("GET", "/doc?id=theme");
  const schema = state.registry.theme, fonts = state.registry.fonts;
  const data = override || structuredClone(doc.data);
  const mini = buildMini();
  const fontStack = (k) => { const f = fonts[k]; return f.family ? `"${f.family}", ${f.fallback}` : f.fallback; };

  function applyPreview() {
    const c = data.colors, s = mini.style, b = data.buttons, t = data.type, l = data.layout;
    const map = { blue: c.blue, purple: c.purple, navy: c.navy, plum: c.plum, yellow: c.yellow, "yellow-text": c.yellowText, pale: c.pale, "page-bg": c.pageBg, ink: c.ink, slate: c.slate, line: c.line };
    for (const [k, v] of Object.entries(map)) s.setProperty(`--t-${k}`, v);
    s.setProperty("--t-font-display", fontStack(data.fonts.heading));
    s.setProperty("--t-font-body", fontStack(data.fonts.body));
    s.setProperty("--t-size", `${Math.round(t.baseSize * 0.88)}px`);
    s.setProperty("--t-line", t.lineHeight);
    s.setProperty("--t-hscale", t.headingScale);
    s.setProperty("--t-hweight", t.headingWeight);
    s.setProperty("--t-btn-radius", `${b.radius}px`);
    s.setProperty("--t-btn-py", `${Math.round(b.paddingY * 0.75)}px`);
    s.setProperty("--t-btn-px", `${Math.round(b.paddingX * 0.75)}px`);
    s.setProperty("--t-btn-size", `${b.fontSize - 2}px`);
    s.setProperty("--t-btn-weight", b.fontWeight);
    s.setProperty("--t-btn-transform", b.uppercase ? "uppercase" : "none");
    s.setProperty("--t-btn-ls", b.uppercase ? "0.06em" : "normal");
    s.setProperty("--t-radius", `${l.radius}px`);
    s.setProperty("--t-space", l.sectionSpacing);
  }

  const panels = Object.entries(schema).map(([g, group]) => h("div", { class: "panel" }, h("h2", { class: "panel__title" }, group.title),
    h("div", { class: g === "colors" ? "grid grid--2" : "" }, Object.entries(group.fields).map(([k, f]) => designField(g, k, f)))));

  function designField(g, k, f) {
    const id = `d-${g}-${k}`;
    const set = (v) => { data[g][k] = v; setDirty(true); applyPreview(); };
    if (f.type === "color") {
      const picker = h("input", { type: "color", id, value: data[g][k].toLowerCase() });
      const hex = h("input", { class: "input input--hex", type: "text", value: data[g][k], maxlength: "7", "aria-label": `${f.label} (hex)` });
      picker.addEventListener("input", () => { hex.value = picker.value.toUpperCase(); set(hex.value); });
      hex.addEventListener("input", () => { if (/^#[0-9a-f]{6}$/i.test(hex.value)) { picker.value = hex.value.toLowerCase(); set(hex.value.toUpperCase()); } });
      return h("div", { class: "field" }, h("label", { class: "field__label", for: id }, f.label), h("div", { class: "color-row" }, picker, hex));
    }
    if (f.type === "font") {
      const sample = h("div", { class: "font-sample" }, "Education. Technology. Opportunity.");
      const drawSample = () => sample.style.setProperty("font-family", fontStack(data[g][k]));
      const sel = h("select", { class: "select", id, onchange: (e) => { set(e.target.value); drawSample(); } },
        Object.entries(fonts).map(([fk, fv]) => h("option", { value: fk, selected: fk === data[g][k] }, fv.label)));
      drawSample();
      return h("div", { class: "field" }, h("label", { class: "field__label", for: id }, f.label), sel, sample);
    }
    if (f.type === "boolean") {
      return h("div", { class: "field" }, h("label", { class: "toggle" }, h("input", { type: "checkbox", id, checked: data[g][k], onchange: (e) => set(e.target.checked) }), f.label));
    }
    const out = h("output", { for: id });
    const fmt = (v) => (f.unit === "px" ? `${v} px` : f.unit === "×" ? `${Math.round(v * 100)}%` : String(v));
    out.textContent = fmt(data[g][k]);
    const range = h("input", { type: "range", id, min: f.min, max: f.max, step: f.step, value: data[g][k] });
    range.addEventListener("input", () => { const v = Number(range.value); out.textContent = fmt(v); set(v); });
    return h("div", { class: "field" }, h("label", { class: "field__label", for: id }, f.label), h("div", { class: "range-row" }, range, out));
  }

  const saveBtn = h("button", { class: "btn btn--primary", type: "button" }, "Save draft");
  const msg = h("span", { class: "savebar__msg", "data-clean": doc.changed ? "Saved as a draft, not published yet" : "No unsaved edits" }, doc.changed ? "Saved as a draft, not published yet" : "No unsaved edits");
  saveBtn.addEventListener("click", async () => {
    saveBtn.disabled = true;
    try {
      await api("PUT", "/doc", { id: "theme", data });
      setDirty(false); toast("Design saved as a draft. Open the preview to see it on every page.", "ok");
      await refreshStatus(); startPolling(4000);
    } catch (e) { toast(e.data?.errors?.join(" ") || e.message, "error"); }
    finally { saveBtn.disabled = false; }
  });
  const resetBtn = h("button", { class: "btn btn--ghost", type: "button", onclick: async () => {
    if (!(await confirmBox("Reset every design setting to the original LightLearnTech design? (Nothing changes until you save and publish.)", "Reset", true))) return;
    for (const [g, group] of Object.entries(schema)) for (const [k, f] of Object.entries(group.fields)) data[g][k] = f.default;
    await viewDesign(data); // redraw the controls with the original values
    setDirty(true);
  } }, "Reset to original design");

  applyPreview();
  $("#view").replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "page-head__text" }, h("h1", {}, "Design"),
      h("p", { class: "lead" }, "Fonts, colours, text sizes, buttons and spacing for the whole website. The small preview updates as you go; save, then open the full preview to check every page."))),
    h("div", { class: "design" }, h("div", {}, panels),
      h("div", { class: "design__preview" }, h("div", { class: "panel" }, h("h2", { class: "panel__title" }, "Quick preview"), mini,
        state.status.preview.url ? h("a", { class: "btn btn--ghost btn--sm add-row", href: state.status.preview.url, target: "_blank", rel: "noopener" }, "Open full preview ↗") : null))),
    h("div", { class: "savebar" }, msg, resetBtn, saveBtn));
}

function buildMini() {
  return h("div", { class: "mini", "aria-hidden": "true" },
    h("div", { class: "mini__hero" }, h("span", { class: "mini__label" }, "Education. Technology. Opportunity."),
      h("h3", {}, "Circumstance should never decide a child's future."),
      h("p", {}, "We strengthen the basics first, then open the way into digital skills."),
      h("div", { class: "mini__btns" }, h("span", { class: "mini__btn mini__btn--yellow" }, "Support our work"), h("span", { class: "mini__btn mini__btn--outline" }, "Our programmes"))),
    h("div", { class: "mini__body" }, h("h3", {}, "Three groups. One promise."),
      h("div", { class: "mini__card" }, h("p", {}, "In schools around our communities, we introduce students to technology."), h("span", { class: "mini__link" }, "Read more →")),
      h("div", {}, h("span", { class: "mini__btn mini__btn--blue" }, "Send message"))),
    h("div", { class: "mini__plum" }, "Help a young person take the next step."),
    h("div", { class: "mini__foot" }, "© LightLearnTech Initiative"));
}

// ---------- Publish ----------
async function viewPublish() {
  setTitle("Review and publish");
  await refreshStatus();
  const view = $("#view");
  const message = h("input", { class: "input", type: "text", id: "pub-msg", maxlength: "200", placeholder: "e.g. New team photos and updated contact details" });

  const draw = () => {
    const s = state.status, n = s.changes.length;
    const statusChip = (c) => h("span", { class: `badge badge--${c.status === "deleted" ? "deleted" : c.status === "added" ? "added" : "draft"}` },
      c.status === "deleted" ? "Deleted" : c.status === "added" ? "New" : "Changed");
    const pubBtn = h("button", { class: "btn btn--accent", type: "button", disabled: !n }, n ? `Publish ${n} change${n === 1 ? "" : "s"} to the live website` : "Nothing to publish");
    pubBtn.addEventListener("click", async () => {
      if (!(await confirmBox(`Publish ${n} change${n === 1 ? "" : "s"} to the live website? Visitors will see ${n === 1 ? "it" : "them"} once the site has rebuilt (about a minute).`, "Publish now"))) return;
      pubBtn.disabled = true; pubBtn.textContent = "Publishing…";
      try {
        const r = await api("POST", "/publish", { message: message.value });
        toast(`Published ${r.published} change${r.published === 1 ? "" : "s"}. The live site is rebuilding.`, "ok");
        message.value = "";
        await refreshStatus(); startPolling(4000); draw();
      } catch (e) { toast(e.message, "error"); pubBtn.disabled = false; pubBtn.textContent = "Publish"; }
    });
    view.replaceChildren(
      h("div", { class: "page-head" }, h("div", { class: "page-head__text" }, h("h1", {}, "Review and publish"),
        h("p", { class: "lead" }, "Saved drafts are not visible to visitors. Check them in the preview, then publish everything here."))),
      h("div", { class: "grid grid--2" },
        h("div", { class: "panel" }, h("h2", { class: "panel__title" }, "Preview of your drafts"), buildState(s.preview, "Preview"),
          s.preview.url ? h("a", { class: "btn btn--ghost btn--sm add-row", href: s.preview.url, target: "_blank", rel: "noopener" }, "Open preview ↗") : null,
          s.mode === "github" ? h("p", { class: "muted add-row" }, "The preview rebuilds about a minute after each save.") : null),
        h("div", { class: "panel" }, h("h2", { class: "panel__title" }, "Live website"), buildState(s.live, "Live website"),
          s.live.url ? h("a", { class: "btn btn--ghost btn--sm add-row", href: s.live.url, target: "_blank", rel: "noopener" }, "Open live site ↗") : null)),
      h("div", { class: "panel" }, h("h2", { class: "panel__title" }, n ? `Unpublished changes (${n})` : "Unpublished changes"),
        n ? h("ul", { class: "list" }, s.changes.map((c) => h("li", { class: "list-row" }, statusChip(c),
          h("div", { class: "list-row__main" },
            c.id && c.status !== "deleted" ? h("a", { class: "list-row__title", href: c.id === "theme" ? "#/design" : `#/doc/${encodeURIComponent(c.id)}` }, c.title) : h("span", { class: "list-row__title" }, c.title),
            h("span", { class: "muted" }, c.path)),
          h("div", { class: "list-row__actions" },
            c.url && s.preview.url && c.status !== "deleted" && c.type === "content" ? h("a", { class: "btn btn--ghost btn--sm", href: s.preview.url.replace(/\/$/, "") + c.url, target: "_blank", rel: "noopener" }, "Preview ↗") : null,
            h("button", { class: "btn btn--ghost btn--sm", type: "button", onclick: async () => {
              if (!(await confirmBox(`Undo this change (${c.title})?`, "Undo", true))) return;
              try { await api("POST", "/revert", { path: c.path }); toast("Change undone", "ok"); await refreshStatus(); draw(); }
              catch (e) { toast(e.message, "error"); }
            } }, "Undo")))))
          : h("p", { class: "empty" }, "Everything is published. Edits you save will appear here.")),
      n ? h("div", { class: "panel" },
        h("div", { class: "field" }, h("label", { class: "field__label", for: "pub-msg" }, "What changed? (optional, kept in the history)"), message),
        h("div", { class: "page-head__actions" }, pubBtn,
          h("button", { class: "btn btn--danger", type: "button", onclick: async () => {
            if (!(await confirmBox("Throw away ALL unpublished changes? This cannot be undone.", "Discard everything", true))) return;
            try { await api("POST", "/discard"); toast("All drafts discarded", "ok"); await refreshStatus(); draw(); }
            catch (e) { toast(e.message, "error"); }
          } }, "Discard all drafts"))) : null);
  };
  draw();
  const onStatus = () => { if (location.hash === "#/publish" && !view.contains(document.activeElement)) draw(); };
  document.addEventListener("cms:status", onStatus);
  window.addEventListener("hashchange", () => document.removeEventListener("cms:status", onStatus), { once: true });
  startPolling(4000);
}

// ---------- background tab efficiency ----------
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopPolling();
  } else if (!$("#app").hidden && state.registry) {
    refreshStatus();
    startPolling(15000);
  }
});

// ---------- boot ----------
(async () => {
  try {
    const s = await api("GET", "/session");
    if (s.authenticated) await startApp();
    else showLogin();
  } catch {
    showLogin();
  }
})();
