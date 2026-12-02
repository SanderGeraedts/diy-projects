# Setting up Netlify

The front end runs on Netlify at your own domain, written `<your-domain>` here (D-0023). The build settings live in
[`netlify.toml`](../../netlify.toml); these are the one-off steps in the Netlify and DNS
dashboards.

1. **Create the site.** Netlify → *Add new site* → *Import an existing project* → GitHub →
   grant the Netlify app access to your copy of `diy-projects` → pick the repo. Leave
   the build settings empty; `netlify.toml` provides them. Production branch: `main`.
2. **No deploy previews** (D-0045). *Site configuration → Build & deploy → Continuous
   deployment → Deploy Previews* → *Configure* → **Don't deploy pull requests** → *Save*.
   Branch deploys: off. Production still builds on every merge to `main`, except a merge
   that changes only documentation (files under `docs/` or Markdown files at the root):
   `netlify.toml`'s `ignore` command skips those. The same command also skips every deploy
   preview, so if the setting is ever turned back on, a pull request shows its preview as
   skipped or cancelled instead of spending build minutes.
3. **Domain.** *Domain management → Add a domain* → `<your-domain>`, then add the
   CNAME record Netlify shows at your DNS provider. Netlify issues the certificate. The
   PocketBase backend must allow this origin: `APP_ORIGIN=https://<your-domain>`
   ([`deploy/nas/README.md`](../../deploy/nas/README.md), step 4).
4. **PocketBase address — only when the sync task needs it.** *Site configuration →
   Environment variables → Add* `POCKETBASE_URL`, with **Scopes: Builds** and **Deploy
   contexts: Production only**. Never give it a value for Deploy Previews, Branch deploys
   or Local development (G-0019). The build ignores it outside production regardless.

## Checking a change before and after the merge

There is no preview address (D-0045). Instead:

1. **Locally:** `pnpm run build`, then `pnpm run preview`. The same build Netlify runs,
   but with no deploy context, so without a PocketBase address: it shows the yellow "Demodata · synchronisatie
   staat uit (local)" bar and the seeded demo projects. In Chrome, the address bar offers an
   app install, and the app opens with the network off after the first load.
2. **In CI:** `checks / checks` makes the same build and runs the e2e tests against it.
3. **In production, after the merge:** the real data and the install on the phone. The
   page's `build-id` meta tag names the commit of the last real build.
