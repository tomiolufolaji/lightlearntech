// Small key-value store for login-attempt counters.
// On Netlify: Netlify Blobs (persists across function instances). Locally: a JSON file in .cms/.
import fs from "node:fs";
import path from "node:path";

export async function netlifyKv(name = "cms-auth") {
  const { getStore } = await import("@netlify/blobs");
  const store = getStore({ name, consistency: "strong" });
  return {
    get: (key) => store.get(key, { type: "json" }),
    set: (key, value) => store.setJSON(key, value),
  };
}

export function fileKv(file) {
  const read = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } };
  return {
    async get(key) { return read()[key] ?? null; },
    async set(key, value) {
      const all = read();
      all[key] = value;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(all));
    },
  };
}
