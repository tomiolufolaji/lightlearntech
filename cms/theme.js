// Design settings: the schema the admin's Design panel edits, validation, and the CSS that
// Eleventy writes to /assets/css/theme.css. Every value is checked against this schema before
// it is saved or written into CSS, so a setting can never inject arbitrary CSS.
import { FONTS, fontStack } from "./fonts.js";

export const THEME_SCHEMA = {
  colors: {
    title: "Colours",
    fields: {
      blue: { label: "Royal blue (hero, buttons, links)", type: "color", css: "--blue", default: "#1F44C7" },
      blueDark: { label: "Link hover blue", type: "color", css: "--blue-dark", default: "#16339A" },
      navy: { label: "Navy (headings, footer, dark bands)", type: "color", css: "--navy", default: "#0D1B4C" },
      purple: { label: "Purple (programmes band, labels)", type: "color", css: "--purple", default: "#5B2DAE" },
      purpleDark: { label: "Dark purple", type: "color", css: "--purple-dark", default: "#4A2496" },
      plum: { label: "Plum (closing appeal band)", type: "color", css: "--plum", default: "#3E1C8A" },
      yellow: { label: "Yellow (buttons on colour, accents)", type: "color", css: "--yellow", default: "#F6B91C" },
      yellowText: { label: "Light yellow (labels on dark bands)", type: "color", css: "--yellow-text", default: "#FFD257" },
      pale: { label: "Pale blue background", type: "color", css: "--pale", default: "#EEF2FF" },
      lilac: { label: "Pale lilac background", type: "color", css: "--lilac", default: "#F3EEFC" },
      pageBg: { label: "Page background (white sections)", type: "color", css: "--page-bg", default: "#FFFFFF" },
      ink: { label: "Body text", type: "color", css: "--ink", default: "#141A33" },
      slate: { label: "Secondary text and captions", type: "color", css: "--slate", default: "#4A5270" },
      line: { label: "Borders and dividers", type: "color", css: "--line", default: "#DDE4F7" },
    },
  },
  fonts: {
    title: "Fonts",
    fields: {
      heading: { label: "Heading font", type: "font", css: "--font-display", default: "fraunces" },
      body: { label: "Body font", type: "font", css: "--font-body", default: "inter" },
    },
  },
  type: {
    title: "Text sizes",
    fields: {
      baseSize: { label: "Body text size", type: "number", unit: "px", min: 14, max: 22, step: 1, css: "--font-size-body", default: 17 },
      headingScale: { label: "Heading size", type: "number", unit: "×", min: 0.7, max: 1.4, step: 0.05, css: "--heading-scale", default: 1 },
      headingWeight: { label: "Heading weight", type: "number", min: 300, max: 900, step: 100, css: "--heading-weight", default: 600 },
      lineHeight: { label: "Line spacing", type: "number", min: 1.2, max: 2, step: 0.05, css: "--line-height", default: 1.6 },
    },
  },
  buttons: {
    title: "Buttons",
    fields: {
      radius: { label: "Corner rounding", type: "number", unit: "px", min: 0, max: 40, step: 1, css: "--btn-radius", default: 8 },
      paddingY: { label: "Height padding", type: "number", unit: "px", min: 6, max: 24, step: 1, css: "--btn-pad-y", default: 13 },
      paddingX: { label: "Width padding", type: "number", unit: "px", min: 12, max: 56, step: 1, css: "--btn-pad-x", default: 28 },
      fontSize: { label: "Text size", type: "number", unit: "px", min: 13, max: 20, step: 1, css: "--btn-font-size", default: 16 },
      fontWeight: { label: "Text weight", type: "number", min: 400, max: 800, step: 100, css: "--btn-weight", default: 600 },
      uppercase: { label: "Capital letters", type: "boolean", default: false },
    },
  },
  layout: {
    title: "Layout and spacing",
    fields: {
      maxWidth: { label: "Content width", type: "number", unit: "px", min: 960, max: 1600, step: 20, css: "--wrap", default: 1200 },
      sectionSpacing: { label: "Space between sections", type: "number", unit: "×", min: 0.5, max: 1.5, step: 0.05, css: "--space-scale", default: 1 },
      radius: { label: "Card and photo rounding", type: "number", unit: "px", min: 0, max: 32, step: 1, css: "--radius", default: 8 },
    },
  },
};

export function defaultTheme() {
  const t = {};
  for (const [g, group] of Object.entries(THEME_SCHEMA)) {
    t[g] = {};
    for (const [k, f] of Object.entries(group.fields)) t[g][k] = f.default;
  }
  return t;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

// Returns { value, errors }. Unknown keys are dropped; missing ones take their default.
export function validateTheme(input) {
  const errors = [];
  const out = {};
  const src = input && typeof input === "object" ? input : {};
  for (const [g, group] of Object.entries(THEME_SCHEMA)) {
    out[g] = {};
    const gi = src[g] && typeof src[g] === "object" ? src[g] : {};
    for (const [k, f] of Object.entries(group.fields)) {
      let v = gi[k] === undefined ? f.default : gi[k];
      if (f.type === "color") {
        if (typeof v !== "string" || !HEX.test(v)) { errors.push(`${f.label}: use a colour like #1F44C7`); v = f.default; }
        else v = v.toUpperCase();
      } else if (f.type === "font") {
        if (!Object.hasOwn(FONTS, v)) { errors.push(`${f.label}: unknown font`); v = f.default; }
      } else if (f.type === "number") {
        v = Number(v);
        if (!Number.isFinite(v) || v < f.min || v > f.max) { errors.push(`${f.label}: must be between ${f.min} and ${f.max}`); v = f.default; }
      } else if (f.type === "boolean") {
        v = v === true;
      }
      out[g][k] = v;
    }
  }
  return { value: out, errors };
}

// Fonts the theme uses that need a file (for @font-face and <link rel=preload>).
export function themeFontFiles(theme) {
  const t = validateTheme(theme).value;
  const keys = [...new Set([t.fonts.heading, t.fonts.body])];
  return keys.map((k) => FONTS[k]).filter((f) => f.family);
}

export function themeCss(theme) {
  const t = validateTheme(theme).value;
  const lines = [];
  // Fraunces and Inter are declared in main.css; other web fonts are declared here.
  for (const f of themeFontFiles(t)) {
    if (f.family === "Fraunces" || f.family === "Inter") continue;
    lines.push(`@font-face { font-family: "${f.family}"; font-style: normal; font-display: swap; font-weight: 100 900; src: url("/assets/fonts/${f.file}") format("woff2-variations"), url("/assets/fonts/${f.file}") format("woff2"); }`);
  }
  const vars = [];
  for (const [g, group] of Object.entries(THEME_SCHEMA)) {
    for (const [k, f] of Object.entries(group.fields)) {
      const v = t[g][k];
      if (!f.css) continue;
      if (f.type === "font") vars.push(`${f.css}: ${fontStack(v)};`);
      else if (f.type === "number") vars.push(`${f.css}: ${v}${f.unit === "px" ? "px" : ""};`);
      else vars.push(`${f.css}: ${v};`);
    }
  }
  vars.push(`--btn-transform: ${t.buttons.uppercase ? "uppercase" : "none"};`);
  vars.push(`--btn-letter-spacing: ${t.buttons.uppercase ? "0.06em" : "normal"};`);
  lines.push(`:root {\n  ${vars.join("\n  ")}\n}`);
  return `/* Generated from src/_data/theme.json (edit in the admin: Design). Do not edit by hand. */\n${lines.join("\n")}\n`;
}
