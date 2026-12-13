# LightLearnTech website

Static website for **LightLearnTech Initiative**, built with [Eleventy](https://www.11ty.dev/) and hosted on Netlify, with an **admin dashboard at `/admin/`** for editing text, images and design without touching code.

- Live domain: https://lightlearntech.org
- Admin dashboard: https://lightlearntech.org/admin/ (setup: §2)
- Assumptions and content still needed: [docs/ASSUMPTIONS-AND-CONTENT-NEEDED.md](docs/ASSUMPTIONS-AND-CONTENT-NEEDED.md)

---

## 1. Run, build and deploy

You need **Node.js 20 or newer**.

```bash
npm install        # once
npm start          # local preview with live reload at http://localhost:8080 (for template/CSS work)
npm run build      # production build into _site/
npm run cms        # the site + admin dashboard locally: http://localhost:8090/admin/
```

Other scripts:

| Command | What it does |
|---|---|
| `npm run cms:hash -- "code"` | Turns an admin access code into a hash for `ADMIN_ACCESS_CODE_HASH` (§2) |
| `npm run images` | Compresses photos placed in `photos-originals/` into WebP + JPEG at 800px and 1600px (§6) |
| `npm run brand` | Regenerates the social share card and PNG icons from the logo |

> Forms only send email once the site is deployed on Netlify. Locally they will show an error when submitted.

### Deploy to Netlify (first time)

1. Put this folder in a GitHub repository.
2. In Netlify: **Add new site → Import an existing project** and choose the repository. The build settings come from `netlify.toml` (`npm run build`, publish `_site`, functions in `netlify/functions`).
3. **Domain:** Site configuration → Domain management → add `lightlearntech.org` (and `www.lightlearntech.org`). HTTPS certificates are issued automatically. `www` redirects to the main domain.
4. **Forms:** Site configuration → Forms → **Enable form detection**, then redeploy. You should see one form: contact.
5. **Email delivery:** Site configuration → Notifications → Emails and webhooks → **Form submission notifications** → add an email notification to `lightlearntech@gmail.com` for *Any form*.
6. Send one test submission from the contact form on the live site and confirm the emails arrive.
7. Set up the admin dashboard (§2).

After that, every push to the main branch rebuilds and redeploys automatically.

### Security

`netlify.toml` sets HTTPS-only (HSTS), a strict Content-Security-Policy (no third-party scripts, styles, fonts or frames), `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`. The admin dashboard runs under the same policy. If you ever add an external script (for example analytics), add its domain to the CSP in `netlify.toml` **and** update the Privacy Policy.

---

## 2. Admin dashboard

### How it works

```
 Browser /admin/  ──►  /api/admin/*  (Netlify Function: netlify/functions/admin-api.mjs → cms/)
                          │
             Save draft   │  commit to the `cms-draft` branch ──► Netlify branch deploy = PREVIEW
             Publish      │  merge `cms-draft` into `main`    ──► Netlify production deploy = LIVE SITE
                          ▼
                 GitHub repository (the content database: every change is versioned)
```

- **Content** lives in the same JSON and Markdown files developers use (§3), so the admin and the code never disagree.
- **Images** are resized and compressed to WebP in the browser, checked on the server (real PNG/JPEG/WebP only, max 4 MB), and committed to `src/assets/img/uploads/`.
- **Design** (fonts, colours, text sizes, buttons, spacing) is saved to `src/_data/theme.json` and generated into `/assets/css/theme.css`. Every value is validated, so a setting can never inject arbitrary CSS.
- **Sign-in:** one access code, checked only on the server. Sessions are signed cookies (HttpOnly, Secure, SameSite=Strict, 8 hours). After 5 wrong codes from one address, sign-in locks for 15 minutes; after 30 failures site-wide in an hour, it locks for everyone for 15 minutes. Counters are kept in Netlify Blobs.
- A publish takes about a minute to appear (Netlify rebuild). The dashboard shows "Building…" until the preview or live site has caught up (it reads `/cms-build.json` on each deploy).

### One-time setup on Netlify

1. **GitHub token.** GitHub → Settings → Developer settings → Fine-grained tokens → *Generate new token*. Repository access: **only this repository**. Permissions: **Contents: Read and write**. Copy the token.
2. **Branch deploys.** Netlify → Site configuration → Build & deploy → Branches and deploy contexts → Branch deploys: **Let me add individual branches** → add `cms-draft`. The preview address is then `https://cms-draft--<your-netlify-site-name>.netlify.app`.
3. **Environment variables.** Netlify → Site configuration → Environment variables (scope: Functions):

   | Name | Value |
   |---|---|
   | `ADMIN_ACCESS_CODE_HASH` | output of `npm run cms:hash -- "your code"` (recommended), **or** `ADMIN_ACCESS_CODE` = the code itself |
   | `SESSION_SECRET` | a random string of 32+ characters (e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Changing it signs everyone out. |
   | `GITHUB_TOKEN` | the token from step 1 |
   | `GITHUB_REPO` | `tomiolufolaji/lightlearntech` |
   | `CMS_PREVIEW_URL` | the branch deploy address from step 2 |
   | `SITE_URL` | `https://lightlearntech.org` |
   | `GITHUB_BRANCH`, `CMS_DRAFT_BRANCH` | optional, default `main` and `cms-draft` |

4. Redeploy, open `/admin/`, sign in.

**Access code:** the temporary code is set only in your local `.env` and in Netlify's environment variables, never in the code. Replace it with a long passphrase (12+ characters) before launch: run `npm run cms:hash -- "new passphrase"`, paste the result into `ADMIN_ACCESS_CODE_HASH`, delete `ADMIN_ACCESS_CODE`, and redeploy.

### Running it locally

Create `.env` from `.env.example` (only `ADMIN_ACCESS_CODE` or `ADMIN_ACCESS_CODE_HASH` is needed locally), then `npm run cms`:

- site and admin: http://localhost:8090/admin/, draft preview: http://localhost:8091/
- drafts are kept in `.cms/` (ignored by Git); **Publish** writes them into `src/`. Commit and push with Git to put them on the real site.

### What editors can do

| Area | Where in the dashboard |
|---|---|
| Every heading, paragraph, button and list on each page | **Pages** → choose the page |
| Team members and biographies, the founder | **Pages → About · Our Team**; founder under **Shared content → Founder** |
| Projects (add, edit, delete) | **Projects** |
| New simple pages (heading, intro, Markdown text) | **Pages → + Custom pages**, then link them from **Site settings → Nav** |
| Gallery photos, hero banner photos, news stories | the page's photo fields (**Choose image**), **Impact · Gallery**, **News** |
| Upload, replace (everywhere at once) and delete images | **Images and media** (deleting an image still in use asks first; the logo can only be replaced) |
| Contact details, menu, partner, social links, contact form labels | **Site settings**, **Contact form** |
| Fonts, colours, text sizes, buttons, spacing, content width | **Design** (with a live mini-preview and "Reset to original design") |
| Check drafts, undo single changes, publish or discard | **Review and publish** |

Text in [square brackets] shows on the site as a dashed placeholder until replaced. In the home page hero heading, put \*stars\* around one word to give it the yellow underline. In Markdown text, `{email}` becomes the contact email link.

### Troubleshooting

- **"Please sign in" straight after signing in:** `SESSION_SECRET` is missing or changed between function instances; set it in Netlify.
- **Preview stays on "Building…":** check that branch deploys are on for `cms-draft` and that `CMS_PREVIEW_URL` matches the branch deploy address.
- **"The draft conflicts with a change made directly to the live branch":** a developer changed the same file in Git. Merge `main` into `cms-draft` (or discard the drafts) and try again.
- **A publish broke the build:** Netlify keeps the previous version live. Fix the file or roll back the commit in GitHub; every publish is one merge commit.

---

## 3. Where the content lives

Text in [square brackets] is a placeholder: it shows on the site with a dashed outline until you replace it. All of this is editable in the admin; developers can also edit the files directly.

| What | File |
|---|---|
| Site name, tagline, contact details, location, social links, registration number, partner, menu | `src/_data/site.json` |
| Copy used on several pages: vision, mission, belief, principles, who we reach, programmes, pathway, Get Involved cards, what support provides, giving details, questions, closing appeal, founder | `src/_data/shared.json` |
| Each page's own text, photos, page title and search description | `src/_data/pages/<page>.json` (e.g. `home.json`, `ourTeam.json`, `gallery.json`, `news.json`) |
| Design settings | `src/_data/theme.json` (→ `/assets/css/theme.css`; schema in `cms/theme.js`) |
| Contact form fields and the thank-you message | `src/_data/forms.json` |
| Each project | `src/projects/*.md` |
| Custom pages made in the admin | `src/custom-pages/*.md` |
| Privacy Policy, Safeguarding Statement | `src/legal/*.md` |

Page templates (`src/*.njk`, `src/about/`, `src/programmes/`, `src/impact/`, `src/news/`) contain layout only. Each sets `pageKey`, which selects its file in `src/_data/pages/`. Shared parts: header `src/_includes/components/header.njk`, footer `footer.njk`, and reusable pieces in `ui.njk` (`ui.slot` renders a photo slot, or its placeholder until a photo is chosen). Styles are in `src/assets/css/main.css`; the design settings override its variables. `src/assets/js/main.js` adds the menu, gentle fade-ins, gallery filters and viewer, and form checks.

Markdown files (projects, legal, custom pages) use **JSON front matter** (`---json`) so the admin can read and write them safely, and their bodies are plain Markdown, never run as templates.

**Showing the impact figures:** in the admin (Impact · Our Impact) fill in at least three figure values and switch on *Show*.

---

## 4. Add a new project

In the admin: **Projects → Add a project**. By hand: copy `src/projects/idp-camp-education-initiative.md` and rename it. The file name becomes `/impact/projects/<file-name>/`. `order` 1 is featured; `status` is Planned, Under way or Completed.

---

## 5. Change contact details, social links or registration number

In the admin: **Site settings**. Empty values (location, registration number, social links) are hidden; fill one in and it appears in the footer and on the Contact page. If the contact email changes, also update the email notification in Netlify.

---

## 6. Photos

Use only real LightLearnTech photos, never stock images. Never show a displaced child's face or name without a guardian's consent. Until a photo is chosen, each slot is a tinted block of the right size, labelled with the photo that belongs there.

- **In the admin:** open the page, use **Choose image** on the photo slot (upload from there or pick from the library), and fill in the image description.
- **By hand:** put the original in `photos-originals/`, run `npm run images`, and set the slot's `photo` to `{ "src": "/assets/img/photos/<name>-1600.webp", "alt": "…" }`.

The logo is `src/assets/img/logo.webp` (replace it in **Images and media**). After replacing it by hand, run `npm run brand` to regenerate the icons and share card.

---

## 7. Forms and spam protection

There is one form, on the Contact page: Name, Email, Subject and Message. It goes to **Netlify Forms**, which emails it to the contact address. Buttons elsewhere link to `/contact/?enquiry=Volunteering`, `Partnership` or `Support`, which pre-selects the Subject. Spam protection is a hidden honeypot field, Netlify's Akismet filtering and a 30-second limit per visitor. Delete stored submissions in Netlify at least every 30 days, as the Privacy Policy commits to.

---

## 8. Hosting

**Netlify (free Starter plan):** free hosting at this size, global CDN, automatic HTTPS, deploys from Git, built-in form handling, and Functions + Blobs for the admin. Each admin save triggers a preview build and each publish a production build, so watch the monthly build minutes if the team saves very often.

---

## 9. Quality checks performed

- Moving all copy out of the templates: the built HTML of every page is identical to before (apart from character escaping and the new `Disallow: /admin/` in robots.txt).
- Every page checked in Microsoft Edge at 390px and 1280px: no sideways scrolling, no text under 13px, and links and buttons at least 40px tall.
- Admin dashboard, tested end to end in Edge and against the API: sign-in (wrong code, lockout, sign-out), cross-site request refusal, content validation, saving drafts, preview, image upload/replace/delete, design changes, creating and deleting projects and pages, undo, publish, discard; no console or CSP errors; usable at phone, tablet and desktop widths. The GitHub publishing path was tested against a mock of the GitHub API, including merging alongside a developer's commit and refusing conflicting changes.
