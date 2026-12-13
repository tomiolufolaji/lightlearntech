// Fonts the Design panel can choose from. All are self-hosted (the Content-Security-Policy
// allows fonts from this site only), so each web font maps to a .woff2 file in node_modules
// that Eleventy copies to /assets/fonts/. "system" fonts need no download.
export const FONTS = {
  fraunces: { label: "Fraunces (serif)", family: "Fraunces", fallback: 'Georgia, serif', pkg: "fraunces", file: "fraunces-latin-wght.woff2" },
  inter: { label: "Inter (sans-serif)", family: "Inter", fallback: 'system-ui, -apple-system, "Segoe UI", sans-serif', pkg: "inter", file: "inter-latin-wght.woff2" },
  lora: { label: "Lora (serif)", family: "Lora", fallback: "Georgia, serif", pkg: "lora", file: "lora-latin-wght.woff2" },
  playfair: { label: "Playfair Display (serif)", family: "Playfair Display", fallback: "Georgia, serif", pkg: "playfair-display", file: "playfair-display-latin-wght.woff2" },
  montserrat: { label: "Montserrat (sans-serif)", family: "Montserrat", fallback: "system-ui, sans-serif", pkg: "montserrat", file: "montserrat-latin-wght.woff2" },
  nunito: { label: "Nunito (rounded sans-serif)", family: "Nunito", fallback: "system-ui, sans-serif", pkg: "nunito", file: "nunito-latin-wght.woff2" },
  sourcesans: { label: "Source Sans 3 (sans-serif)", family: "Source Sans 3", fallback: "system-ui, sans-serif", pkg: "source-sans-3", file: "source-sans-3-latin-wght.woff2" },
  georgia: { label: "Georgia (system serif)", family: null, fallback: 'Georgia, "Times New Roman", serif' },
  system: { label: "System sans-serif", family: null, fallback: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
};

// CSS font-family stack for a font key.
export function fontStack(key) {
  const f = FONTS[key] || FONTS.inter;
  return f.family ? `"${f.family}", ${f.fallback}` : f.fallback;
}

// Passthrough map for Eleventy: node_modules source → /assets/fonts/<file>
export function fontPassthrough() {
  const map = {};
  for (const f of Object.values(FONTS)) {
    if (!f.pkg) continue;
    map[`node_modules/@fontsource-variable/${f.pkg}/files/${f.pkg}-latin-wght-normal.woff2`] = `assets/fonts/${f.file}`;
  }
  return map;
}
