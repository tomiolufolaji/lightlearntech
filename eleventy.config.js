// Eleventy configuration for the LightLearnTech website.
// Layout code lives in src/_includes; all copy lives in src/_data (JSON)
// and in Markdown files (projects, legal pages). See README.md.
import fs from "node:fs";
import path from "node:path";
import { fontPassthrough } from "./cms/fonts.js";
import { themeCss, themeFontFiles, validateTheme } from "./cms/theme.js";

// The admin's local preview builds the draft copy of the site from another folder.
const SRC = process.env.LLT_SRC || "src";
const OUT = process.env.LLT_OUT || "_site";

const ICON_DIR = path.resolve("node_modules/lucide-static/icons");
const iconCache = new Map();

// Inline a Lucide line icon. Decorative by default (aria-hidden).
// An unknown name (for example a typo made in the admin) falls back to a plain circle
// with a warning, so content edits can never break the build.
function icon(name, className = "icon") {
  if (!/^[a-z0-9-]+$/.test(String(name)) || !fs.existsSync(path.join(ICON_DIR, `${name}.svg`))) {
    console.warn(`[icons] Unknown icon "${name}", using "circle"`);
    name = "circle";
  }
  if (!iconCache.has(name)) {
    const file = path.join(ICON_DIR, `${name}.svg`);
    const raw = fs
      .readFileSync(file, "utf8")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/\s*\n\s*/g, " ")
      .replace(/<svg[^>]*>/, "")
      .replace(/<\/svg>\s*$/, "")
      .trim();
    iconCache.set(name, raw);
  }
  return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${iconCache.get(name)}</svg>`;
}

export default function (eleventyConfig) {
  // Preview builds read from .cms/preview-src, which .gitignore lists; don't let that hide the pages.
  if (SRC !== "src") eleventyConfig.setUseGitIgnore(false);

  // Static assets
  eleventyConfig.addPassthroughCopy({ [`${SRC}/assets/css`]: "assets/css" });
  eleventyConfig.addPassthroughCopy({ [`${SRC}/assets/js`]: "assets/js" });
  eleventyConfig.addPassthroughCopy({ [`${SRC}/assets/img`]: "assets/img" });
  // Every font the Design panel offers (cms/fonts.js), self-hosted
  eleventyConfig.addPassthroughCopy(fontPassthrough());
  eleventyConfig.addPassthroughCopy({ [`${SRC}/static`]: "/" });
  // Admin dashboard (static app; its API is the Netlify Function in netlify/functions/)
  eleventyConfig.addPassthroughCopy({ [`${SRC}/admin`]: "admin" });

  eleventyConfig.addShortcode("icon", icon);
  eleventyConfig.addNunjucksGlobal("iconSvg", icon);

  // Projects collection: one Markdown file per project, ordered by `order`
  eleventyConfig.addCollection("projects", (api) =>
    api
      .getFilteredByGlob(`${SRC}/projects/*.md`)
      .filter((p) => !p.data.draft)
      .sort((a, b) => (a.data.order ?? 99) - (b.data.order ?? 99))
  );

  // Custom pages created in the admin: src/custom-pages/*.md
  eleventyConfig.addCollection("customPages", (api) =>
    api.getFilteredByGlob(`${SRC}/custom-pages/*.md`).sort((a, b) => (a.data.order ?? 99) - (b.data.order ?? 99))
  );

  eleventyConfig.addFilter("findBySlug", (items, slug) =>
    (items || []).find((p) => p.fileSlug === slug)
  );

  // Slugify helper for anchor ids
  eleventyConfig.addFilter("anchor", (str) =>
    String(str)
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
  );

  // Turn a status into a CSS modifier
  eleventyConfig.addFilter("statusClass", (s) =>
    "status--" + String(s || "").toLowerCase().replace(/\s+/g, "-")
  );

  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString().slice(0, 10));

  // Placeholders: wrap any [SQUARE BRACKET] text in a visible marker; {email} becomes the contact email.
  // True when a value has real content once any [placeholder] text is taken out.
  eleventyConfig.addFilter("filled", (str) => String(str ?? "").replace(/\[[^\]]*\]/g, "").trim().length > 0);

  // Unfinished [placeholder] text is left out of the published site.
  eleventyConfig.addFilter("ph", function (str) {
    const email = this.ctx?.site?.contact?.email || "[YOUR EMAIL]";
    const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return esc(str)
      .replace(/\s*\[([^\]]+)\]/g, "")
      .replace(/\{email\}/g, `<a href="mailto:${email}">${email}</a>`);
  });

  // Hero heading: escape, then turn one *word* into the word with the hand-drawn yellow underline.
  eleventyConfig.addFilter("underlineWord", (str) => {
    const esc = String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    return esc.replace(/\*([^*]+)\*/, (_, w) =>
      `<span class="underline-word">${w}<svg aria-hidden="true" viewBox="0 0 200 14" preserveAspectRatio="none"><path d="M3 9 C 45 2, 95 12, 197 5" fill="none" stroke="#F6B91C" stroke-width="5" stroke-linecap="round"/></svg></span>`
    );
  });

  // Markdown bodies (legal, projects, custom pages): {email} becomes the contact email link.
  eleventyConfig.addFilter("emailLinks", (html, email) =>
    String(html ?? "").replace(/\{email\}/g, email ? `<a href="mailto:${email}">${email}</a>` : "[YOUR EMAIL]")
  );

  // True when one of a dropdown's links points at the current page (ignoring #anchors)
  eleventyConfig.addFilter("hasUrl", (items, url) => (items || []).some((i) => i.url.split("#")[0] === url));

  // Design settings → CSS (/assets/css/theme.css), font preloads and the browser theme colour
  eleventyConfig.addFilter("themeCss", (t) => themeCss(t));
  eleventyConfig.addFilter("themeFonts", (t) => themeFontFiles(t));
  eleventyConfig.addFilter("themeColor", (t) => validateTheme(t).value.colors.blue);

  // Which commit this build came from (Netlify sets COMMIT_REF; local admin builds set LLT_BUILD_ID)
  eleventyConfig.addGlobalData("buildInfo", () => ({
    commit: process.env.COMMIT_REF || process.env.LLT_BUILD_ID || "local",
    built: new Date().toISOString(),
  }));

  eleventyConfig.addGlobalData("buildYear", () => new Date().getFullYear());
  eleventyConfig.addGlobalData("buildDate", () => new Date().toISOString().slice(0, 10));

  return {
    dir: { input: SRC, includes: "_includes", data: "_data", output: OUT },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
    templateFormats: ["njk", "md"],
  };
}
