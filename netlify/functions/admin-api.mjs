// Netlify Function for the admin dashboard API (/api/admin/*). All logic lives in cms/api.js.
// Required environment variables (Netlify → Site configuration → Environment variables):
//   ADMIN_ACCESS_CODE_HASH (recommended, from `npm run cms:hash`) or ADMIN_ACCESS_CODE
//   SESSION_SECRET   random string, 32+ characters
//   GITHUB_TOKEN     fine-grained token with Contents: read and write on this repository only
//   GITHUB_REPO      owner/repository
// Optional: GITHUB_BRANCH (main), CMS_DRAFT_BRANCH (cms-draft), CMS_PREVIEW_URL, SITE_URL
import { createHandler } from "../../cms/api.js";
import { githubBackend } from "../../cms/backends/github.js";
import { netlifyKv } from "../../cms/kv.js";

let handler;

export default async (request, context) => {
  if (!handler) {
    const env = process.env;
    handler = createHandler({ env, backend: githubBackend(env), kv: await netlifyKv() });
  }
  return handler(request, { ip: context?.ip || request.headers.get("x-nf-client-connection-ip") || "unknown" });
};

export const config = { path: "/api/admin/*" };
