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

2026-12-02, tester, on head `2103921`. **Verdict: sent back** (a coverage regression in
`scripts/netlify-ignore.test.mjs`; the script itself behaves correctly in every case tried).

**CI (read, not repeated).** `gh run view 46839331331 --json attempt,conclusion,headSha,jobs`
→ `attempt 1`, `success`, head `21039211…`; jobs `pocketbase-auth` success, `checks / checks`
success, the e2e shard jobs skipped (the workflow's own matrix skip). `gh run list --branch
t-netlify-no-previews` → that run (attempt 1) and run 46839265554 on `69d596b`, `cancelled`
(superseded by the newer push), so no retry. `gh pr checks 77`:
`netlify/diy-projects-sanderg/deploy-preview  pass  0  …  Deploy Preview canceled.`, and
"Header rules", "Pages changed", "Redirect rules" `skipping` (*Done when* 5: the setting is
still on and the script cancelled the preview).

**Done when 1.** After `pnpm install --frozen-lockfile` (`Done in 670ms`):
`pnpm exec vitest run scripts/netlify-ignore` → `Test Files  1 passed (1)`,
`Tests  23 passed (23)`. Repeated three times with `--sequence.concurrent --maxWorkers=4`:
`23 passed (23)` each time. The diff of the test file against main touches only the
deploy-preview block, the old preview `COMMIT_REF is unset` case (moved to production and
branch-deploy) and the new wrong-case test; production and branch-deploy assertions are
unchanged.

**Done when 2.** Exactly as written, on HEAD `2103921` (a docs-only commit): deploy-preview →
`netlify-ignore: skip (D-0045: deploy previews are off)`, `0`; production with HEAD~1 →
`2 changed path(s)` (the task file and the index), `skip (docs-only change)`, `0`. On the code
commit `69d596b` (checked out detached, then back): deploy-preview → `skip (D-0045: deploy
previews are off)`, `0`; production → `range 4b45731…..69d596b…`, `3 changed path(s)`
(`netlify.toml`, `scripts/netlify-ignore.mjs`, `scripts/netlify-ignore.test.mjs`),
`build (a changed path is not docs-only)`, `1`.

**Done when 3.** `grep -rn "D-0044" netlify.toml scripts/` → nothing, exit 1.

**Done when 4.** `pnpm exec harness check` → `✓ tasks: 43 tasks, index in step`,
`✓ decisions: 52 records, index complete, 3 overrules valid`, `✓ engineers: 2 listed`,
`✓ generated files: current`, exit 0.

**Tried by hand** (a throwaway repository, `node scripts/netlify-ignore.mjs`):
- Context case and spelling: `DEPLOY-PREVIEW`, `Deploy-Preview`, ` deploy-preview`,
  `deploy-preview `, `deploy_preview`, `deploy-previews`, empty → each
  `build (context … always builds)`, exit 1. Only the exact `deploy-preview` skips.
- `deploy-preview` in a non-repository directory with `PATH` and `Path` empty → skip, 0;
  production there → `build (COMMIT_REF is not a known commit)`, 1.
- branch-deploy, docs-only → build, 1.
- Production ancestor guard: docs-only after cached → skip, 0; cached a descendant of
  COMMIT_REF → `build (CACHED_COMMIT_REF is not an ancestor of COMMIT_REF)`, 1; cached on a
  sibling branch → same, 1; refs given as `main` and a 7-character sha → resolve, skip, 0.
- Production paths: `.claude/agents/x.md`, `deploy/nas/README.md`, `public/x.md`,
  `src/notes.md`, `docsx/a.md`, `LICENSE` → build; `README.md` → skip; deleting
  `src/main.ts` → build; renaming `src/main.ts` to `docs/main.ts` → build (both sides listed).

**Failed: the coverage gap the developer flagged is real.** Main's test ran
`.claude/agents/x.md`, `deploy/nas/README.md`, `public/x.md` (and `e2e/x.md`, `backend/x.md`,
`vite.config.ts`, `LICENSE`) through the script; the branch dropped them with the preview
block, and neither the production tests (only `docs/tasks/T-0002.md` and `src/x.ts`) nor the
`isDocsOnlyPath` unit test (`docs/…`, `README.md`, `src/notes.md`, `docsx/a.md`, `LICENSE`)
names them. To see it, add
`/^(\.claude|deploy|public)\/.*\.md$/.test(path) ||` to `isDocsOnlyPath` (a rule that would
skip production builds for those paths): on this branch
`pnpm exec vitest run scripts/netlify-ignore` → `Tests  23 passed (23)`; the same change
against main's script and test → `3 failed | 30 passed (33)` (`builds when
deploy/nas/README.md changed`, `… .claude/agents/x.md …`, `… public/x.md …`). Production is
the only context where the docs-only rule still decides anything, so those cases belong
there. To fix: run main's old path list (each must build) and the root-Markdown skip case
(`README.md`, `AGENTS.md`, `CLAUDE.md`, `docs/lessons.md`) through the production context,
without changing the existing production assertions.

Not a regression, for the developer's information: with `--diff-filter=d` or without
`--no-renames` in the script's `git diff`, both main's and this branch's tests still pass (no
test covers a docs change together with a deleted `src/` file, or a rename from `src/` into
`docs/`). Worth a production case each while the test is open.

**Re-check after the send-back** (2026-12-02, head `c2b68ed`, only the fix). The test diff from `668a2b0` only adds production cases; the script is unchanged and the existing production assertions are untouched. `pnpm install --frozen-lockfile` → `Done in 279ms`; `pnpm exec vitest run scripts/netlify-ignore` → `Test Files  1 passed (1)`, `Tests  38 passed (38)`; three more runs with `--sequence.concurrent --maxWorkers=4` → `38 passed (38)` each. Mutations, each applied to the script and put back (`git status` clean after): `isDocsOnlyPath` also accepting `/^(.claude|deploy|public)/.*.md$/` → `Tests  3 failed | 35 passed (38)` (deploy/nas/README.md, .claude/agents/x.md, public/x.md); `--diff-filter=d` → `2 failed | 36 passed (38)` (deletion and rename cases); no `--no-renames` → `1 failed | 37 passed (38)` (rename case). CI: `gh run list --branch t-netlify-no-previews` → run 46841519935 on `c2b68ed`, attempt 1, success (`checks / checks` pass 2m56s, `pocketbase-auth` pass); earlier runs all attempt 1. `gh pr checks 77`: `netlify/diy-projects-sanderg/deploy-preview  pass  …  Deploy Preview canceled.`. `pnpm exec harness check` → `✓ tasks: 43 tasks, index in step`, `✓ decisions: 52 records, index complete, 3 overrules valid`, `✓ engineers: 2 listed`, `✓ generated files: current`, exit 0. **Verdict: passed.**

# Log

- 2026-12-02 architect: raised on Sander's decision (Engineer) to turn Netlify's deploy previews off for diy-projects only (the reading list keeps them); recorded D-0045 (replaces D-0044, overrules G-0018's preview part entirely, keeps production's docs-only skip); checked that the ruleset requires only `checks / checks` and auto-merge reads no Netlify status; updated `docs/deploy/netlify.md` (step 2 and how a change is checked without a preview); noted the harness-generated texts that assume a preview address. Size small (tooling, nothing visible), to the developer for (b). Remaining: Sander, in Netlify → project `diy-projects-sanderg` → *Site configuration* → *Build & deploy* → *Continuous deployment* → *Deploy Previews* → *Configure* → select "Don't deploy pull requests" → *Save*; then confirm that the next pull request changing code shows no Netlify line in `gh pr checks` and still merges itself.
- 2026-12-02 developer: (b) built in PR #77. `scripts/netlify-ignore.mjs` returns `skip (D-0045: deploy previews are off)` for `CONTEXT=deploy-preview` right after its three log lines, before any git command; the preview merge-base/fetch/unshallow code is gone (nothing else used it); production and other contexts unchanged. `netlify.toml`'s comment names D-0045. Test: deploy-preview cases rewritten per *Done when* 1 (docs, src, both, the four config files, empty range, COMMIT_REF unset, not a git repository, git not on PATH), plus a wrong-case `Deploy-Preview` build case and COMMIT_REF-unset build cases for production and branch-deploy; production and branch-deploy assertions unchanged. With the old script the 11 new skip tests fail. Check: `pnpm exec vitest run scripts/netlify-ignore` → `Test Files  1 passed (1)`, `Tests  23 passed (23)`. Dry run on code commit 69d596b: deploy-preview → `netlify-ignore: skip (D-0045: deploy previews are off)`, `0`; production with CACHED=HEAD~1 → `range 4b45731…..69d596b…`, `3 changed path(s)` (netlify.toml, scripts/netlify-ignore.mjs, scripts/netlify-ignore.test.mjs), `netlify-ignore: build (a changed path is not docs-only)`, `1`. `grep -rn "D-0044" netlify.toml scripts/` → nothing (exit 1). `pnpm run typecheck` clean. Done when 5: the setting is still on; `gh pr checks 77` shows `netlify/diy-projects-sanderg/deploy-preview  pass  Deploy Preview canceled.` (the ignore script cancelled it). Remaining: Sander sets Deploy Previews to "Don't deploy pull requests" (click path above) and confirms the next code PR shows no Netlify line in `gh pr checks` and still merges itself.
- 2026-12-02 tester: sent back: CI run 46839331331 green on attempt 1, Done when 1 to 4 pass and the script behaves correctly in every case tried, but the test no longer covers `.claude/agents/x.md`, `deploy/nas/README.md`, `public/x.md` (and main's other build paths and the root-Markdown skip) through the script: production must cover them (details in *Test*). PR #77 stays a draft. Remaining: Sander sets Deploy Previews to "Don't deploy pull requests" (click path in the architect's line) and confirms the next code PR shows no Netlify line in `gh pr checks` and still merges itself.
- 2026-12-02 developer: send-back fixed in `scripts/netlify-ignore.test.mjs` only (script unchanged). The production block now also runs main's old preview path list (`deploy/nas/README.md`, `.claude/agents/x.md`, `src/notes.md`, `public/x.md`, `e2e/x.md`, `backend/x.md`, `netlify.toml`, `scripts/netlify-ignore.mjs`, `vite.config.ts`, `package.json`, `pnpm-lock.yaml`, `LICENSE`: each `build (a changed path is not docs-only)`, 1) and the root-Markdown case (`README.md`, `AGENTS.md`, `CLAUDE.md`, `docs/lessons.md`, `docs/deploy/netlify.md`: `skip (docs-only change)`, 0), plus a docs change with a deleted `src/main.ts` (build) and a rename `src/main.ts` → `docs/main.ts` (build); the existing production assertions are untouched. Mutations, each applied to the script and then put back (`git status` shows only the test file): `isDocsOnlyPath` accepting `/^(\.claude|deploy|public)\/.*\.md$/` → `Tests  3 failed | 35 passed (38)` (deploy/nas/README.md, .claude/agents/x.md, public/x.md); `--diff-filter=d` → `2 failed | 36 passed (38)` (the deletion and the rename case); no `--no-renames` → `1 failed | 37 passed (38)` (the rename case). Check: `pnpm exec vitest run scripts/netlify-ignore` → `Test Files  1 passed (1)`, `Tests  38 passed (38)`. Remaining: as above (Sander's Netlify setting and the next-PR check).
- 2026-12-02 tester: passed: the send-back is fixed (38/38, each of the three mutations now fails 3, 2 and 1 tests, CI run 46841519935 green on attempt 1, `harness check` passes); PR #77 marked ready. Remaining: Sander sets Deploy Previews to "Don't deploy pull requests" (click path in the architect's line) and confirms the next code PR shows no Netlify line in `gh pr checks` and still merges itself; after the merge, the production deploy builds and its `build-id` names the merge commit.
- 2026-12-02 coordinator: at Sander's request, set the Netlify setting in Chrome myself. The path in the architect's line is out of date: the setting now sits under Project configuration → *Developer settings* → *Branches and deploy contexts* → *Configure*, where I set *Deploy Previews* to "None" and pressed *Save*. The section now reads `Deploy Previews: Don't deploy pull requests`, with branch deploys `Deploy only the production branch`. Netlify's deploy list shows `Production: main@6b00f85 Published`, deployed in 15s at 9:42, so the merge of #77 built production. All five #77 previews show `Canceled`. Remaining: the next pull request that changes code shows no Netlify line in `gh pr checks` and still merges itself.
