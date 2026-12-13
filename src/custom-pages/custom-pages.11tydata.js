// Pages created in the admin (Pages → Add a page). One Markdown file per page; the file name is the address.
// The body is plain Markdown and is never run as a template.
export default {
  layout: "layouts/legal.njk",
  templateEngineOverride: "md",
  permalink: (data) => `/${data.page.fileSlug}/`,
  eleventyComputed: {
    metaTitle: (data) => `${data.title} | LightLearnTech`,
    metaDescription: (data) => data.description || data.intro,
    eyebrow: (data) => data.eyebrow || data.title,
  },
};
