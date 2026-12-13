// Shared settings for every project file in this folder.
export default {
  layout: "layouts/project.njk",
  // The Markdown body (optional extra content) is plain Markdown, never run as a template.
  templateEngineOverride: "md",
  permalink: (data) => `/impact/projects/${data.page.fileSlug}/`,
  eleventyComputed: {
    metaTitle: (data) => `${data.title} | Projects | LightLearnTech`,
    metaDescription: (data) => data.description,
  },
};
