// Reading, validating and writing content documents.
import { HIDDEN_KEYS, ICONS, TONES, TINTS } from "./registry.js";
import { validateTheme } from "./theme.js";

// ---------- Markdown files with JSON front matter ----------
export function parseMarkdown(text) {
  const m = /^---json\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error("This file has no JSON front matter.");
  return { data: JSON.parse(m[1]), body: m[2] };
}
export function serializeMarkdown(data, body) {
  const b = String(body ?? "").replace(/\r\n/g, "\n");
  return `---json\n${JSON.stringify(data, null, 2)}\n---\n${b.endsWith("\n") || !b ? b : b + "\n"}`;
}
export function serializeJson(data) {
  return JSON.stringify(data, null, 2) + "\n";
}

// ---------- Validation ----------
const MAX_STRING = 20000;
const MAX_BODY = 200000;
const kindOf = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);

// Check the edited data against the saved version: same keys, same kinds of value.
// The form editor never adds or removes keys, so a mismatch means a broken or hostile request.
function checkShape(orig, next, at, errors, templates, protectedKeys) {
  const ko = kindOf(orig), kn = kindOf(next);
  if (ko === "null") return; // anything allowed where the original had null
  if (ko !== kn && !(ko === "number" && kn === "number")) {
    errors.push(`${at || "document"}: expected ${ko}, got ${kn}`);
    return;
  }
  if (ko === "object") {
    const isOrigImg = "src" in orig && "alt" in orig;
    const isNextImg = next && typeof next === "object" && "src" in next && "alt" in next;
    const isImage = isOrigImg || isNextImg;
    for (const k of Object.keys(orig)) {
      if (!(k in next)) {
        if (isImage && ["caption", "width", "height"].includes(k)) continue;
        errors.push(`${at ? at + "." : ""}${k}: missing`);
        continue;
      }
      if (protectedKeys.includes(k) && JSON.stringify(orig[k]) !== JSON.stringify(next[k])) {
        errors.push(`${at ? at + "." : ""}${k}: cannot be changed here`); continue;
      }
      checkShape(orig[k], next[k], at ? `${at}.${k}` : k, errors, templates, protectedKeys);
    }
    for (const k of Object.keys(next)) {
      if (!(k in orig)) {
        if (isImage && ["caption", "width", "height"].includes(k)) continue;
        errors.push(`${at ? at + "." : ""}${k}: unknown field`);
      }
    }
  } else if (ko === "array") {
    // Items may differ (a menu has plain links and dropdowns): each new item must match the
    // shape of one of the original items, or the item template for this list.
    const tpl = templates[at.replace(/\.\d+(?=\.|$)/g, "")];
    const candidates = [...orig, ...(tpl !== undefined ? [tpl] : [])];
    if (next.length > 500) errors.push(`${at}: too many items`);
    if (!candidates.length) return;
    next.forEach((item, i) => {
      let best = null;
      for (const c of candidates) {
        const e = [];
        checkShape(c, item, `${at}.${i}`, e, templates, []);
        if (!e.length) { best = null; break; }
        if (!best || e.length < best.length) best = e;
      }
      if (best) errors.push(...best);
    });
  }
}

// Field-level checks by key name.
function checkValues(v, key, at, errors) {
  if (typeof v === "string") {
    if (v.length > MAX_STRING) errors.push(`${at}: too long`);
    if (/url|website|href|^src$|logo/i.test(key) && /^\s*(javascript|data|vbscript):/i.test(v)) errors.push(`${at}: this kind of link is not allowed`);
    if (key === "icon" && !ICONS.includes(v)) errors.push(`${at}: choose an icon from the list`);
    if (key === "tone" && !TONES.includes(v)) errors.push(`${at}: choose blue, purple or navy`);
    if (key === "tint" && v && !TINTS.includes(v)) errors.push(`${at}: unknown tint`);
    if (key === "src" && v && !/^\/assets\/img\/[a-zA-Z0-9/_.-]+$/.test(v) && !/^https:\/\//.test(v)) errors.push(`${at}: pick an image from the media library`);
  } else if (Array.isArray(v)) {
    v.forEach((x, i) => checkValues(x, key, `${at}.${i}`, errors));
  } else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) checkValues(x, k, at ? `${at}.${k}` : k, errors);
  } else if (typeof v === "number" && !Number.isFinite(v)) {
    errors.push(`${at}: not a number`);
  }
}

// Validate an edit. `original` is the current saved data (null for a new collection item → use template).
export function validateDocument(doc, original, next, body) {
  const errors = [];
  if (doc.kind === "theme") {
    const { value, errors: e } = validateTheme(next);
    return { errors: e, data: value };
  }
  if (!next || typeof next !== "object" || Array.isArray(next)) return { errors: ["Content must be an object."] };
  checkShape(original, next, "", errors, doc.templates || {}, HIDDEN_KEYS);
  checkValues(next, "", "", errors);
  if (doc.kind === "markdown") {
    if (typeof body !== "string") errors.push("Body: missing");
    else if (body.length > MAX_BODY) errors.push("Body: too long");
    if (typeof next.title !== "string" || !next.title.trim()) errors.push("title: required");
  }
  return { errors: errors.slice(0, 20), data: next };
}

// Every image path mentioned in a piece of content.
export function findImageRefs(text) {
  return [...String(text).matchAll(/\/assets\/img\/[a-zA-Z0-9/_.-]+\.(?:webp|png|jpe?g)/g)].map((m) => m[0]);
}
