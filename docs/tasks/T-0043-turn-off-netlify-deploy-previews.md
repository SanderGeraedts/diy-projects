---
id: T-0043
title: "Turn off Netlify's deploy previews, with the ignore script skipping every preview as a safety net"
description: "D-0045: Sander sets Deploy Previews to 'Don't deploy pull requests' in Netlify, and scripts/netlify-ignore.mjs skips every deploy-preview build whatever changed, while production keeps D-0044's docs-only skip; proven by the script's test, a dry run, the delivery pull request's checks, and the next pull request showing no Netlify preview."
status: Doing
size: small
depends_on: []
decisions: [D-0045, G-0018, G-0019, G-0011, G-0012, G-0029, G-0031]
raised_on: 2026-12-02
done_on: ""
result: ["https://github.com/SanderGeraedts/diy-projects/pull/77"]
---

# Goal

Sander (Engineer) decided on 2026-12-02 to stop Netlify's deploy previews for this project:
he checks changes locally or in production, and the previews only spend build minutes
(D-0045, which replaces D-0044 and sets aside G-0018's "a deploy preview for every pull
request" entirely). The reading list keeps its previews; this task touches only
diy-projects.

Two layers:

- **(a) The Netlify setting, Sander's step.** Agents don't use the Netlify token, so Sander
  turns previews off in Netlify's UI for the site `diy-projects-sanderg` (the click path is
  in the last *Log* line).
- **(b) The safety net in the repository.** `scripts/netlify-ignore.mjs` (T-0042, run by
  `netlify.toml`'s `[build] ignore`) exits 0 (skip) for every build whose `CONTEXT` is exactly
  `deploy-preview`, whatever changed, before it runs any git command. If the setting is ever
  turned back on, a pull request shows its preview as skipped or cancelled instead of
  spending a build. Production keeps D-0044's docs-only rule unchanged; branch deploys and any
  other context still always build.

The developer changes the script, its test and `netlify.toml`'s comments (which name D-0044:
make them name D-0045). Keep the production code path and its tests as they are; drop
`previewBase` and the preview fetch/unshallow code only if nothing else uses them, and keep
the log lines (`CONTEXT`, both refs, the verdict with its reason) for every context.

Nothing a user sees changes: production builds as before, and the site is the same.

# Done when

1. **The script's test.** `pnpm exec vitest run scripts/netlify-ignore` (not
   `pnpm test -- …`, which runs the whole suite: T-0042's *Test*) shows `Test Files 1 passed (1)`
   and every test passing, including these cases, each run in a throwaway repository the way
   T-0042's test does:

   | Case | Exit | Verdict line |
   | --- | --- | --- |
   | `CONTEXT=deploy-preview`, only `docs/` changed since main | 0 | `skip`, reason names D-0045 |
   | `deploy-preview`, `src/x.ts` changed | 0 | same |
   | `deploy-preview`, `docs/` and `src/` both changed | 0 | same |
   | `deploy-preview`, `netlify.toml`, `scripts/netlify-ignore.mjs`, `package.json`, `pnpm-lock.yaml` changed | 0 each | same |
   | `deploy-preview`, empty range (no change since main) | 0 | same |
   | `deploy-preview`, `COMMIT_REF` unset | 0 | same |
   | `deploy-preview`, run in a directory that is not a git repository | 0 | same |
   | production, docs-only commit after the cached one | 0 | `skip (docs-only change)` |
   | production, code commit after the cached one | 1 | `build` |
   | production, `CACHED_COMMIT_REF` equal to `COMMIT_REF`, unset, unknown, or not an ancestor | 1 each | `build` |
   | `CONTEXT=branch-deploy`, `Deploy-Preview` (wrong case) or unset, docs-only | 1 each | `build (context … always builds)` |
   | production or branch-deploy, `COMMIT_REF` unset | 1 | `build (COMMIT_REF is unset)` |

   The production and branch-deploy assertions from T-0042's test are unchanged: in the
   pull request's diff of `scripts/netlify-ignore.test.mjs`, only the deploy-preview cases
   change. CI's `checks / checks` passes on its first attempt.
2. **A dry run in this checkout**, in Git Bash on a commit that changes code:
   - `CONTEXT=deploy-preview COMMIT_REF=$(git rev-parse HEAD) node scripts/netlify-ignore.mjs; echo $?`
     prints the `netlify-ignore: skip (…D-0045…)` line and `0`.
   - `CONTEXT=production COMMIT_REF=$(git rev-parse HEAD) CACHED_COMMIT_REF=$(git rev-parse HEAD~1) node scripts/netlify-ignore.mjs; echo $?`
     prints a range, the changed paths, `build (a changed path is not docs-only)` and `1`.
3. **The docs say it.** `netlify.toml`'s comment names D-0045; `docs/deploy/netlify.md`
   (updated by the architect in this task's first commit) says in step 2 that previews are
   off, with the click path, and in *Checking a change before and after the merge* that a
   change is checked on a local production build, by CI's e2e and in production.
   `grep -rn "D-0044" netlify.toml scripts/` shows nothing.
4. **`pnpm exec harness check`** passes: tasks, decisions (D-0045 in the index, D-0044 under
   *Replaced*), overrules, generated files.
5. **The delivery pull request's own preview**, if Sander hasn't turned the setting off yet:
   Netlify runs the ignore script from the pull request's commit, so `gh pr checks <pr>`
   shows `netlify/diy-projects-sanderg/deploy-preview` as skipped or cancelled, not
   "Deploy Preview ready!". The tester records that line. If the setting is already off,
   there is no Netlify line at all; record that instead. After the merge, the production
   deploy builds (the merge changes the script), and the `build-id` meta tag on the
   production site names the merge commit.
6. **Sander confirms (Remaining):** (a) Deploy Previews are set to "Don't deploy pull
   requests" for `diy-projects-sanderg`; (b) the next pull request that changes code shows no
   Netlify line in `gh pr checks` (no `deploy-preview`, "Pages changed", "Header rules" or
   "Redirect rules"), and still merges itself on `checks / checks`.

# Notes

- **Decision:** D-0045 (replaces D-0044; overrules G-0018's preview part entirely; supersedes
  D-0023's "every PR gets a deploy preview"). G-0019 still holds: the script reads only
  `CONTEXT`, `COMMIT_REF` and `CACHED_COMMIT_REF`; nothing here touches `POCKETBASE_URL`, the
  production PocketBase address or the NAS.
- **Earlier work:** T-0042 built `scripts/netlify-ignore.mjs`, its test and the `ignore` line
  in `netlify.toml`; read its *Done when*, *Notes* and *Test*. Its open Remaining item (3)
  loses its preview half under D-0045; its production half (a docs-only merge skips the
  production build) still stands, and its last *Log* line says so.
- **Nothing depends on a Netlify preview** (checked 2026-12-02):
  - The ruleset "harness: default branch" (`gh api repos/SanderGeraedts/diy-projects/rulesets`)
    requires only `checks / checks` (GitHub Actions), plus pull request, no deletion and no
    force-push.
  - `.github/workflows/auto-merge.yml` (harness v0.9.0) runs on `workflow_run` of `CI` and
    `backend` only and reads no commit status.
  - `gh pr checks 76` lists Netlify's four statuses (`netlify/diy-projects-sanderg/deploy-preview`,
    "Pages changed", "Header rules", "Redirect rules"); none is required. They come from the
    deploy preview and disappear with it. "Header rules" and "Redirect rules" only reported
    that `netlify.toml`'s headers and redirects parsed; a change to them still shows up in the
    production deploy, and `checks / checks` serves the built app through `vite preview`, not
    Netlify. Don't make any Netlify status required.
- **What replaces the preview** (D-0045): a local `pnpm run build` + `pnpm run preview` (the
  same build command with no deploy context: demo data, sync off); CI's `checks / checks`,
  which builds the same way and runs the Playwright e2e suite against it; and production
  after the merge. Neither CI nor the local build is the `production` context: production's
  PocketBase address and sync are only ever seen in production (G-0019).
- **Other places that mention previews:**
  - `docs/deploy/netlify.md`: updated in this task's first commit.
  - `AGENTS.md` ("Previews, the dev server and tests never get the production PocketBase
    address") and `deploy/nas/README.md` ("Never a value for Deploy Previews"): still true
    and still needed should previews come back; left as they are.
  - `e2e/*.ts`, `playwright.config.ts`, `package.json`'s `preview` script and older tasks
    mean Vite's local `vite preview` server, not Netlify's: unchanged.
  - `docs/tasks/_template.md` has no preview pattern; no open task's *Done when* names a
    Netlify preview (T-0034, the only other open task, is NAS work).
  - **Generated by the harness, not edited here:** `.claude/agents/ux-designer.md` step 5
    ("Look at the result itself: the preview address, the running app or its screenshots")
    still works here through "the running app"; under D-0045 that means the local production
    build. The harness's rules (`rules/AGENTS.md`, *Talking to a Requester*: "Show the result
    (a preview address, a screenshot)") assume previews too. A harness change would word both
    as "a preview address where the project has previews, otherwise a local build or a
    screenshot". Not proposed now: D-0045 is this project's choice only (the reading list
    keeps previews), so it isn't a global decision.
- The pull request changes `netlify.toml` (deploy configuration, comment only) and a script
  Netlify runs: say so in its description. No workflow, `.claude/` or `.githooks/` change.
- Size small: tooling and deploy settings only, nothing a user sees. No UX design or review.

# Design

Nothing visible.

# Test

# Log

- 2026-12-02 architect: raised on Sander's decision (Engineer) to turn Netlify's deploy previews off for diy-projects only (the reading list keeps them); recorded D-0045 (replaces D-0044, overrules G-0018's preview part entirely, keeps production's docs-only skip); checked that the ruleset requires only `checks / checks` and auto-merge reads no Netlify status; updated `docs/deploy/netlify.md` (step 2 and how a change is checked without a preview); noted the harness-generated texts that assume a preview address. Size small (tooling, nothing visible), to the developer for (b). Remaining: Sander, in Netlify → project `diy-projects-sanderg` → *Site configuration* → *Build & deploy* → *Continuous deployment* → *Deploy Previews* → *Configure* → select "Don't deploy pull requests" → *Save*; then confirm that the next pull request changing code shows no Netlify line in `gh pr checks` and still merges itself.
- 2026-12-02 developer: (b) built in PR #77. `scripts/netlify-ignore.mjs` returns `skip (D-0045: deploy previews are off)` for `CONTEXT=deploy-preview` right after its three log lines, before any git command; the preview merge-base/fetch/unshallow code is gone (nothing else used it); production and other contexts unchanged. `netlify.toml`'s comment names D-0045. Test: deploy-preview cases rewritten per *Done when* 1 (docs, src, both, the four config files, empty range, COMMIT_REF unset, not a git repository, git not on PATH), plus a wrong-case `Deploy-Preview` build case and COMMIT_REF-unset build cases for production and branch-deploy; production and branch-deploy assertions unchanged. With the old script the 11 new skip tests fail. Check: `pnpm exec vitest run scripts/netlify-ignore` → `Test Files  1 passed (1)`, `Tests  23 passed (23)`. Dry run on code commit 69d596b: deploy-preview → `netlify-ignore: skip (D-0045: deploy previews are off)`, `0`; production with CACHED=HEAD~1 → `range 4b45731…..69d596b…`, `3 changed path(s)` (netlify.toml, scripts/netlify-ignore.mjs, scripts/netlify-ignore.test.mjs), `netlify-ignore: build (a changed path is not docs-only)`, `1`. `grep -rn "D-0044" netlify.toml scripts/` → nothing (exit 1). `pnpm run typecheck` clean. Done when 5: the setting is still on; `gh pr checks 77` shows `netlify/diy-projects-sanderg/deploy-preview  pass  Deploy Preview canceled.` (the ignore script cancelled it). Remaining: Sander sets Deploy Previews to "Don't deploy pull requests" (click path above) and confirms the next code PR shows no Netlify line in `gh pr checks` and still merges itself.
