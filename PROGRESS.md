# Redesign progress

Built from the redesign brief (LightLearnTech website redesign prompt, 11 Nov 2026) and the approved `sample-homepage.html`.

## Shared parts

- [x] Colours, fonts (Fraunces headings, Inter body, self-hosted) and spacing taken from the sample
- [x] Logo: the supplied logo only (`src/assets/img/logo.webp`); icons and share card generated from it
- [x] Header: white, sticky, six items and one button; dropdowns open on hover and on tap; one menu button with accordions on phones
- [x] Closing appeal band (plum) on every page
- [x] Footer (navy): logo and tagline, menu groups, contact, social, partner line, copyright

## Pages (in the order the brief lists them)

- [x] Home – `/`
- [x] About: Our Story – `/about/our-story/`
- [x] About: Our Team – `/about/our-team/`
- [x] About: Our Partners – `/about/our-partners/`
- [x] Programmes: Foundational Education – `/programmes/foundational-education/`
- [x] Programmes: Technology Exposure – `/programmes/technology-exposure/`
- [x] Programmes: Girls in Technology – `/programmes/girls-in-technology/`
- [x] Programmes: Our Approach – `/programmes/our-approach/`
- [x] Impact: Our Impact – `/impact/our-impact/` (figures row built but hidden until three figures are real)
- [x] Impact: Projects – `/impact/projects/`, plus one page per project
  - [x] IDP Camp Education Initiative – `/impact/projects/idp-camp-education-initiative/`
  - [x] Secondary School Technology Outreach – `/impact/projects/secondary-school-technology-outreach/`
- [x] Impact: Gallery – `/impact/gallery/` (filters and a large view with caption)
- [x] News – `/news/` (shows the "first stories are on their way" message until stories exist)
- [x] Get Involved: Volunteer, Partner with Us, Support – `/get-involved/#volunteer`, `#partner`, `#support`
- [x] Get Involved: Contact – `/contact/`
- [x] Kept and restyled: Privacy Policy, Safeguarding Statement, 404, Thank you

## Checks

- [x] Every page at 390px and 1280px wide: no sideways scrolling, no text under 13px, links and buttons at least 40px tall
- [x] Every menu and footer link, and every #anchor, resolves
- [x] Dropdowns: hover opens, click or tap toggles, Escape closes; phone menu and accordions work
- [x] Old Phase 1 addresses redirect to the new pages (`netlify.toml`)

## Placeholders still to fill

See the list in the final report, or search the source for `[` inside `src/`.

## Updates, 11 Nov 2026

- [x] Contact email changed to lightlearntech@gmail.com (site, README, docs)
- [x] Our Team: Peace Hanoch M., Joshua Nwobodo and Caleb Nwobodo added with photos and bios (`src/about/our-team.njk`; photos in `src/assets/img/team/`). Roles still to fill; more members to come.
- [x] XploreSTEMi: website link and logo (from xplorestemi.org) on the Home partner strip and Our Partners page
- [x] Removed the registration number, city and state, "Follow us" and social handles placeholders. They reappear only once a real value is set in `src/_data/site.json`.
- [x] Removed "[Giving details.]" from the FAQ
- [x] Footer contact column widened so the email fits on one line

## Admin dashboard (CMS), 12 Nov 2026

- [x] All page copy moved out of the templates into `src/_data/pages/*.json` (built HTML verified identical)
- [x] Projects and legal pages use JSON front matter; new `src/custom-pages/` for pages made in the admin
- [x] Design settings (`src/_data/theme.json` → `/assets/css/theme.css`): colours, 9 self-hosted fonts, text sizes, buttons, spacing, width
- [x] `/admin/` dashboard: pages, shared content, site settings, projects, custom pages, media library, design, review and publish
- [x] Server-side sign-in (env-var access code, signed HttpOnly cookie, lockouts), CSRF protection, validation of every save
- [x] Drafts → `cms-draft` branch + Netlify branch deploy preview; Publish → merge into `main`
- [x] Local mode: `npm run cms`
- [ ] On Netlify: GitHub token, branch deploys for `cms-draft`, environment variables (README §2)
- [ ] Replace the temporary access code with a long passphrase hash before launch
