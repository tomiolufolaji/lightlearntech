// Everything the admin can edit, and where it lives in the repository.
// This list is also the whitelist: the API refuses to read or write any other path.

// Shared field hints for the generic form editor (by key name).
export const TONES = ["blue", "purple", "navy"];
export const TINTS = ["blue", "blue-2", "blue-3", "lilac", "lilac-2", "on-blue", "on-purple", "on-navy"];
// Lucide icons offered in icon pickers (all exist in lucide-static; unknown names fall back to a circle).
export const ICONS = [
  "book-open", "presentation", "users", "projector", "laptop", "code", "bot", "lightbulb", "globe", "graduation-cap",
  "hand-heart", "handshake", "gift", "heart", "school", "pencil", "notebook-pen", "monitor", "cpu", "wifi",
  "rocket", "star", "target", "trophy", "sparkles", "puzzle", "microscope", "calculator", "library", "map-pin",
  "calendar", "mail", "phone", "camera", "image", "video", "megaphone", "shield-check", "sprout", "smile",
];

const page = (key, title, url, extra = {}) => ({
  id: `page:${key}`, group: "Pages", kind: "json", path: `src/_data/pages/${key}.json`, title, url, ...extra,
});

export const DOCUMENTS = [
  page("home", "Home", "/", {
    templates: {
      "visits.items": { label: "", caption: "[Place, date]", photo: { src: "", alt: "", caption: "" } },
      "gaps.cards": { label: "", stat: "", statStyle: "words", text: "", source: "", tone: "blue" },
    },
    options: { statStyle: ["number", "words"] },
  }),
  page("ourStory", "About · Our Story", "/about/our-story/"),
  page("ourTeam", "About · Our Team", "/about/our-team/", {
    templates: { members: { name: "", photo: { src: "", alt: "", caption: "" }, bio: "", tone: "blue" } },
  }),
  page("ourPartners", "About · Our Partners", "/about/our-partners/"),
  page("foundationalEducation", "Programmes · Foundational Education", "/programmes/foundational-education/"),
  page("technologyExposure", "Programmes · Technology Exposure", "/programmes/technology-exposure/"),
  page("girlsInTechnology", "Programmes · Girls in Technology", "/programmes/girls-in-technology/"),
  page("ourApproach", "Programmes · Our Approach", "/programmes/our-approach/"),
  page("ourImpact", "Impact · Our Impact", "/impact/our-impact/"),
  page("projects", "Impact · Projects list", "/impact/projects/"),
  page("gallery", "Impact · Gallery", "/impact/gallery/", {
    templates: { items: { label: "", caption: "", categories: "", photo: { src: "", alt: "", caption: "" } } },
  }),
  page("news", "News", "/news/", {
    templates: {
      stories: { title: "", category: "", date: "", summary: "", url: "", photo: { src: "", alt: "", caption: "" } },
      suggested: { title: "", category: "[Category]", date: "[Date]", summary: "[One-line summary]", tint: "blue-2" },
    },
  }),
  page("getInvolved", "Get Involved", "/get-involved/"),
  page("contact", "Contact", "/contact/"),
  page("thankYou", "Thank-you page", "/thank-you/"),
  page("notFound", "Page not found (404)", "/404.html"),
  { id: "legal:privacy-policy", group: "Pages", kind: "markdown", path: "src/legal/privacy-policy.md", title: "Privacy Policy", url: "/privacy-policy/" },
  { id: "legal:safeguarding", group: "Pages", kind: "markdown", path: "src/legal/safeguarding.md", title: "Safeguarding Statement", url: "/safeguarding/" },

  { id: "shared", group: "Shared content", kind: "json", path: "src/_data/shared.json", title: "Shared content (several pages)", url: "/",
    description: "Vision, mission, principles, who we reach, programmes, pathway, get involved, questions, closing appeal and founder.",
    templates: {
      whoWeReach: { title: "", text: "", photoLabel: "", tone: "blue", photo: { src: "", alt: "", caption: "" } },
      "principles.items": { title: "", text: "" },
      "pathway.steps": { title: "", text: "" },
      "faq.items": { q: "", a: "" },
      "whatSupportProvides.items": { title: "", text: "", icon: "lightbulb" },
    },
  },
  { id: "site", group: "Site settings", kind: "json", path: "src/_data/site.json", title: "Site settings", url: "/",
    description: "Name, tagline, contact details, social links, partner, main menu and header button." },
  { id: "forms", group: "Site settings", kind: "json", path: "src/_data/forms.json", title: "Contact form", url: "/contact/",
    description: "Field labels, subject options and the thank-you message. Keep each field's 'name' unchanged once live." },
  { id: "theme", group: "Design", kind: "theme", path: "src/_data/theme.json", title: "Design", url: "/" },
];

// Folders where the admin can add and delete items. Each file is one item; the file name is the address.
export const COLLECTIONS = {
  projects: {
    title: "Projects", folder: "src/projects", urlPattern: "/impact/projects/{slug}/",
    description: "One entry per project. The project with order 1 is featured on the Projects page.",
    template: {
      title: "New project", order: 9, status: "Planned", location: "", projectDate: "", photoLabel: "A photo from this project",
      summary: "", sections: [
        { heading: "Purpose", text: "" }, { heading: "What we did", text: "" },
        { heading: "What we found", text: "" }, { heading: "Next steps", text: "" },
      ],
      description: "", photo: { src: "", alt: "", caption: "" }, photo2: { src: "", alt: "", caption: "" },
    },
    templates: { sections: { heading: "", text: "" } },
    options: { status: ["Planned", "Under way", "Completed"] },
    reserved: [],
  },
  customPages: {
    title: "Custom pages", folder: "src/custom-pages", urlPattern: "/{slug}/",
    description: "Simple extra pages (heading, introduction and Markdown text). Add a link to them in Site settings → Main menu or Legal links.",
    template: { title: "New page", eyebrow: "", intro: "", description: "", order: 9 },
    // Addresses already used by the site
    reserved: ["about", "programmes", "impact", "news", "get-involved", "contact", "thank-you", "privacy-policy",
      "safeguarding", "admin", "api", "assets", "projects", "what-we-do", "our-programme", "404", "sitemap", "robots", "cms-build"],
  },
};

// Keys never shown in the form editor (technical settings that would break the site if changed).
export const HIDDEN_KEYS = ["_comment", "layout", "permalink", "templateEngineOverride", "eleventyExcludeFromCollections"];

export const MEDIA_ROOT = "src/assets/img/";
export const UPLOAD_DIR = "src/assets/img/uploads/";
// Images the templates use directly. They can be replaced, never deleted.
export const PROTECTED_MEDIA = ["src/assets/img/logo.webp", "src/assets/img/logo-mark.webp", "src/assets/img/share-card.png"];

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function findDocument(id) {
  const doc = DOCUMENTS.find((d) => d.id === id);
  if (doc) return doc;
  const m = /^([a-zA-Z]+)\/([a-z0-9-]+)$/.exec(id || "");
  if (m && COLLECTIONS[m[1]] && SLUG_RE.test(m[2])) {
    const c = COLLECTIONS[m[1]];
    return {
      id, group: c.title, kind: "markdown", collection: m[1], slug: m[2], path: `${c.folder}/${m[2]}.md`,
      title: m[2], url: c.urlPattern.replace("{slug}", m[2]), templates: c.templates, options: c.options,
    };
  }
  return null;
}

// Map a changed file path back to something readable for the Publish list.
export function describePath(p) {
  const doc = DOCUMENTS.find((d) => d.path === p);
  if (doc) return { id: doc.id, title: doc.title, type: "content", url: doc.url };
  for (const [key, c] of Object.entries(COLLECTIONS)) {
    const m = new RegExp(`^${c.folder}/([a-z0-9-]+)\\.md$`).exec(p);
    if (m) return { id: `${key}/${m[1]}`, title: `${c.title}: ${m[1]}`, type: "content", url: c.urlPattern.replace("{slug}", m[1]) };
  }
  if (p.startsWith(MEDIA_ROOT)) return { id: null, title: `Image: ${p.slice(MEDIA_ROOT.length)}`, type: "image", url: "/" + p.slice(4) };
  return { id: null, title: p, type: "other", url: null };
}

// Is the admin allowed to write this path at all?
export function isWritablePath(p) {
  if (typeof p !== "string" || p.includes("..") || p.includes("\\") || p.startsWith("/")) return false;
  if (DOCUMENTS.some((d) => d.path === p)) return true;
  for (const c of Object.values(COLLECTIONS)) {
    if (new RegExp(`^${c.folder}/[a-z0-9]+(?:-[a-z0-9]+)*\\.md$`).test(p)) return true;
  }
  return p.startsWith(MEDIA_ROOT) && /^[a-zA-Z0-9/_.-]+\.(webp|png|jpe?g)$/.test(p);
}
