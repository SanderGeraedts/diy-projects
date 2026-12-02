---
id: D-0045
title: "Netlify builds no deploy previews; production still skips a change that touches only documentation"
description: "Replaces D-0044 and sets aside G-0018's deploy preview for every pull request entirely, and D-0023's 'every PR gets a deploy preview': Deploy Previews are off in Netlify's settings, and scripts/netlify-ignore.mjs skips every deploy-preview build as a safety net; changes are checked locally on a production build and by CI's e2e on it, and in production after the merge; production keeps D-0044's docs-only skip unchanged."
status: Accepted
date: 2026-12-02
decided_by: engineer
overrules: [G-0018]
replaces: [D-0044]
replaced_by: []
resolves: []
tags: [hosting, process]
---

# Context

G-0018 puts the front end on Netlify "with a deploy preview for every pull request", and
D-0023 says the same for this project ("every PR gets a deploy preview"). D-0044 already set
previews aside for docs-only changes, to save Netlify's build minutes (300 a month on the free
plan, shared with the Engineer's other Netlify project).

Sander (Engineer) decided on 2026-12-02: "Turn off deploy previews in Netlify, I'm either
testing locally or in prod, they're just wasting build minutes." Asked about his other Netlify
project (the reading list), he chose this project only: the reading list keeps its previews.

Nothing depends on a preview. The default branch's ruleset requires only `checks / checks`
(GitHub Actions); the auto-merge workflow waits only for the `CI` and `backend` workflow runs
and reads no commit status. Netlify's statuses on a pull request
(`netlify/diy-projects-sanderg/deploy-preview`, "Pages changed", "Header rules", "Redirect
rules") were never required (checked 2026-12-02 with `gh api .../rulesets` and
`gh pr checks 76`). A preview runs on seeded demo data without sync (G-0019), which is what a
local production build shows too.

# Decision

- **No deploy previews.** In Netlify's site settings for this project, Deploy Previews are
  set to "Don't deploy pull requests". That setting is the Engineer's: agents don't use the
  Netlify token.
- **Safety net in the repository.** `scripts/netlify-ignore.mjs` (`netlify.toml`'s
  `[build] ignore`) exits 0, skipping the build, for every build whose `CONTEXT` is
  `deploy-preview`, whatever changed and before any git command. So a setting that is turned
  back on, by hand or by a re-created site, can't spend build minutes unnoticed; the pull
  request shows the preview as skipped or cancelled.
- **Production is unchanged from D-0044:** it skips a build only when at least one path
  changed and every changed path is under `docs/` or is a Markdown file at the repository
  root, comparing `CACHED_COMMIT_REF..COMMIT_REF` only when both are set, they differ and the
  cached commit is an ancestor of `COMMIT_REF`. Anything else, any doubt and any error builds.
  Branch deploys (and any other context) always build, as before; they are off in Netlify.
- **What replaces the preview:**
  1. Locally, `pnpm run build` then `pnpm run preview`: the same production bundle Netlify
     would make, with `CONTEXT` unset, so it runs on the seeded demo data with sync off
     (G-0019), exactly as a deploy preview did.
  2. CI's `checks / checks` builds the same bundle (`pnpm run build`, no `CONTEXT`) and runs
     the Playwright e2e suite against it; it stays the only required check.
  3. Production after the merge, at the production address, for what only real data or a
     phone shows.

# Rationale

Sander checks changes locally or in production; the previews in between spent about half of
the project's build minutes and nobody opened them. A preview showed the same demo-data build
that `pnpm run preview` serves locally and CI's e2e already tests, so dropping it loses no
check that runs anywhere else. Keeping the skip in the script as well as in the setting makes
the choice visible in the repository and fails cheaply: a skipped build costs seconds, not a
full build.

Replacing D-0044 rather than adding to it keeps one record that says, in full, when Netlify
builds this project.

# Consequences

- A pull request has no preview address. A UX review or a tester's look at the result uses a
  local production build (`pnpm run build`, `pnpm run preview`), the dev server or
  screenshots; anything that needs real data or the phone is checked in production after the
  merge, and a task's *Done when* says so.
- A *Done when* never asks for a Netlify deploy preview or its address.
- The reading list (the Engineer's other Netlify project) is not changed by this record.
- This holds only for this project: it isn't proposed to the harness, since the Engineer kept
  previews in his other project.

# Guidance for agents

- Don't write "the preview address" or "Netlify's deploy preview" into a task, a design or a
  test plan here; point at the local production build, CI's e2e or production.
- Never make a Netlify status a required check, and never make the ignore script build a
  deploy preview again without a decision that replaces this one.
- Keep the production rule exactly as D-0044 defined it; when in doubt, production builds.
- The Netlify setting is the Engineer's to change; an agent records it as a `Remaining:` step.
