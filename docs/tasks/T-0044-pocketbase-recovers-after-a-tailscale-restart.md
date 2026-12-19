---
id: T-0044
title: "Make PocketBase on the NAS reachable again by itself after a reboot or a tailscale restart"
description: "D-0046: after the 2026-12-19 reboot left PocketBase in a stale Tailscale namespace (502 on every request until a redeploy), the NAS app gets a tailscale healthcheck, a pocketbase depends_on service_healthy with restart, and a pocketbase healthcheck that probes through the shared namespace and stops PocketBase when it is stale; proven on the NAS by restarting the tailscale container."
status: Doing
size: small
depends_on: []
decisions: [D-0046, D-0023, G-0018, G-0019, G-0023, G-0026, G-0027, D-0036, G-0009, G-0006, G-0031]
raised_on: 2026-12-19
done_on: ""
result: ["https://github.com/SanderGeraedts/diy-projects/pull/79"]
---

# Goal

On 2026-12-19 the NAS rebooted at about 13:04 UTC. Afterwards the `diy-projects` app's
containers `pocketbase` and `tailscale` were both `running`, but every request through
Funnel (443) and the tailnet-only 8443 got an instant 502: Tailscale serve couldn't reach
PocketBase on `127.0.0.1:8090`. Disks and pools were healthy and no app job had touched the
app since the boot. Sander's app couldn't sync, and visitors couldn't see public projects,
until `app.redeploy` fixed it (see the Log).

The likely cause is in D-0046's *Context*. The tailscale container started or restarted
after pocketbase, so it got a new network namespace, and pocketbase stayed in the old,
empty one. Pocketbase's healthcheck probes `127.0.0.1:8090` from inside that stale namespace,
so it stays *healthy* and nothing restarts it. The redeploy discarded the logs, so this isn't
proven yet. This task reproduces it first.

After this task, a NAS reboot or a tailscale container restart leaves PocketBase reachable
again within a few minutes, without a human. What the user sees: the app syncs again by
itself, and public pages load again, at most about three minutes after the NAS or its
Tailscale container comes back.

The change is D-0046, in `deploy/nas/compose.yml` and on the NAS:

1. **tailscale:** `TS_ENABLE_HEALTH_CHECK: "true"`, `TS_LOCAL_ADDR_PORT: 127.0.0.1:9002`,
   and a healthcheck that fetches `http://127.0.0.1:9002/healthz`. No port published;
   `serve.json` unchanged.
2. **pocketbase:** `depends_on: tailscale: {condition: service_healthy, restart: true}`
   instead of the plain list.
3. **pocketbase's healthcheck:** still checks `/api/health` on `127.0.0.1:8090`, and also
   checks that something answers on `127.0.0.1:9002` (tailscale's port, seen through the
   shared namespace; any HTTP answer counts, a 503 too, so a logged-out tailscale doesn't
   cause a restart loop). When nothing answers there, it sends SIGTERM to PID 1, so
   PocketBase shuts down cleanly, the container exits and `restart: unless-stopped` starts
   it again in tailscale's current namespace. The `start_period` must cover start-up
   migrations. Both images are Alpine-based, so busybox `wget` and `kill` exist.
4. Restart policies stay `unless-stopped`. No new container or image.

Also update the docs that describe the health check: `docs/deploy/pocketbase-on-the-nas.md`
(section 1, *Health check on the pocketbase container*, and a short section 8 on this
incident: what happened, the cause, D-0046) and `deploy/nas/README.md` where it pastes or
explains the compose.

# Done when

In the repository (the developer, before the NAS rollout):

1. `grep -c "TS_ENABLE_HEALTH_CHECK\|TS_LOCAL_ADDR_PORT\|condition: service_healthy\|restart: true\|127.0.0.1:9002" deploy/nas/compose.yml`
   prints 5 or more, and `grep -n "D-0046" deploy/nas/compose.yml docs/deploy/pocketbase-on-the-nas.md`
   prints at least one line per file.
2. `git diff origin/main -- deploy/nas/serve.json` prints nothing (Funnel paths unchanged),
   and no line added in this branch contains a host, tailnet name, address, pool or dataset
   path (G-0026): `git diff origin/main | grep -E "^\+" | grep -iE "ts\.net|/mnt/[a-z]" | grep -v "<tailnet>\|/mnt/POOL"`
   prints nothing.
3. `pnpm exec harness check` passes.

On the NAS, in a session with the Engineer, following *Rollout* below. Every NAS call goes
through `pnpm exec harness nas --remote`. The Test section records each command's outcome
(state, HTTP status codes and times), never a host, address or dataset path:

4. **Reproduced (before the change):** after the tailscale container is restarted on the
   current compose, health through 443 is polled every 10 s for 3 minutes. The result goes
   in the Test section either way. Expected: 502 throughout while both containers are
   `running`, which proves the cause. If it recovers by itself instead, say so. The cause
   then stays unproven, and the rollout still goes on, because the change is harmless.
5. **Applied:** after `app.update`, `app.query` shows `diy-projects` `RUNNING` with both
   `tailscale` and `pocketbase` healthy, and `app.config` contains `TS_ENABLE_HEALTH_CHECK`
   and `service_healthy`. The incident's checks pass again: health 200, `/_/` 404 and
   superuser auth 404 on 443, and health 200 on 8443 from a tailnet device.
6. **Recovers by itself (the real check), twice:** the tailscale container is restarted
   the same way as in 4, and nothing else is done. Health through 443, polled every 10 s,
   is back at 200 within 3 minutes of the restart, both times, and `app.query` then shows
   both containers running and healthy. The Test section holds the poll's timestamps and
   status codes.
7. After 6 has passed, the architect proposes D-0046 to the harness (G-0006): a pull request
   on the harness with a proposed global decision and the same change to the spin-up
   compose (`backendCompose` in `lib/infra/project.mjs`, which has the same flaw). Its URL
   goes in the Log.

# Notes

**Rollout (in a session with Sander, the Engineer; G-0027).** Run every call as
`pnpm exec harness nas --remote ...`, with `HARNESS_INFRA_REPO` set for those commands only,
the same way as today's fix. Paste no output that contains a path into the repository, a
pull request or an issue.

1. **Baseline:** `app.query '[[["name","=","diy-projects"]]]'` gives `RUNNING`, and health
   on 443 gives 200.
2. **Reproduce (item 4).** Ask Sander in chat first: the backend is down for a few minutes.
   Then Sander opens TrueNAS → Apps → diy-projects → the `tailscale` container → Shell and
   runs `kill 1`. If the container doesn't exit, he runs `pkill tailscaled`, because
   containerboot exits when tailscaled does. Docker's restart policy brings it back in a new
   namespace, as after the reboot. Poll health on 443 every 10 s for 3 minutes. Recover with
   `app.redeploy '["diy-projects"]' --job`, which isn't destructive. Restarting the
   container through the TrueNAS UI is the only way: the API has no per-container restart,
   and `app.stop`/`app.start`/`app.redeploy` go through compose, which recreates both
   containers and so doesn't reproduce the failure.
3. **Snapshot** (needs no yes; G-0023, G-0027): `pool.snapshot.create` on the app's dataset,
   named `before-t-0044-<date>`. Look the dataset up on the NAS; never write it down.
4. **Rollback copy:** `app.config '["diy-projects"]'`. Keep the current compose only in the
   session's scratchpad, never in the repository. It holds real paths.
5. **New compose:** the live compose plus exactly D-0046's change, nothing else. Show Sander
   the diff in chat, with paths masked.
6. **Apply (item 5).** Ask Sander in chat for his yes, then run
   `app.update '["diy-projects", {"custom_compose_config_string": "<new compose>"}]' --job`.
   If TrueNAS rejects a key, stop and go back to the architect; don't drop the key.
7. **Prove (item 6):** two restarts of the tailscale container as in step 2, each followed
   by the 10-second poll, with nothing else done.
8. **If 5 or 6 fails:** put the saved compose back with `app.update` (no `--confirmed`
   needed; ask Sander in chat first), record what happened, and hand back to the architect.
   D-0046's alternative is an autoheal sidecar, which needs a new decision.
   `pool.snapshot.rollback` is only for damaged data, which this change can't cause. It is
   destructive and needs `--confirmed` and Sander's yes.

**Which calls need `--confirmed`:** none of the planned ones. `pool.snapshot.create`,
`app.query`, `app.config`, `app.update` and `app.redeploy` aren't on the NAS tool's
destructive list. Sander's yes is still asked in chat before step 2 (a planned outage),
step 6 (production changes) and a rollback `app.update` in step 8. Only these would need
`--confirmed` and his explicit yes: `pool.snapshot.rollback` (fallback, not expected) and
`system.reboot` (a real reboot test, not part of this task unless Sander asks for one).

- TrueNAS 25.10's Compose v2 supports `depends_on` with `condition` and `restart` (Compose
  2.17 and later), and `app.update` validates the compose before applying it. A rejected
  update leaves the running app as it was.
- `depends_on ... restart: true` only acts when Compose itself restarts tailscale
  (`app.update`, `app.redeploy`, an app start). The reboot and crash cases are covered by
  pocketbase's healthcheck (D-0046), so item 6 must restart tailscale outside Compose.
- How the app is managed through the runner: `deploy/nas/admin/README.md` (T-0034 brings it
  in line with G-0027; D-0036 allows the laptop's key only as a fallback). No schema
  change, and no data changes on the NAS.
- `docs/deploy/pocketbase-on-the-nas.md` sections 1, 2 and 6 describe the shape, `serve.json`
  and the outside checks.
- Nothing a user sees changes in the app itself, so the UX designer has nothing to design
  or review (G-0031, small).
- Items 4 to 6 need Sander in the session. Until then the developer hands over with a
  `Remaining:` line for them, and the pull request stays a draft.

# Design

Nothing visible.

# Test

# Log

- 2026-12-19 engineer session (incident): NAS rebooted about 13:04 UTC; afterwards `diy-projects` had `pocketbase` and `tailscale` both `running`, and every request on 443 and 8443 got an instant 502. Disks and pools healthy, no app job since boot. Through `pnpm exec harness nas --remote`: `pool.snapshot.create` of the app's dataset, named `before-redeploy-2026-12-19` (no yes needed), then `app.redeploy diy-projects`. Afterwards: health 200, `/_/` 404 and superuser auth 404 on 443, health 200 on 8443. Container logs were lost with the redeploy, so the cause is unproven.
- 2026-12-19 architect: raised from the incident; recorded D-0046 (tailscale healthcheck, pocketbase depends_on service_healthy with restart, pocketbase healthcheck that probes through the shared namespace and stops PocketBase when it is stale); planned the rollout, where no call needs `--confirmed` and Sander's yes is asked in chat before the reproduction, the `app.update` and any rollback; to be proposed to the harness after the NAS check. Size: small (NAS configuration only, nothing a user sees changes in the app), so it goes straight to the developer.
- 2026-12-19 developer: built D-0046 in `deploy/nas/compose.yml`: tailscale gets `TS_ENABLE_HEALTH_CHECK`, `TS_LOCAL_ADDR_PORT: 127.0.0.1:9002` and a busybox `wget` check on `/healthz` (15 s interval, 5 s timeout, 4 retries, 60 s start period); pocketbase `depends_on: tailscale: {condition: service_healthy, restart: true}` and a `CMD-SHELL` check (20 s, 10 s, 3 retries, 60 s) that first asks for `127.0.0.1:9002/healthz` through the shared namespace (any HTTP answer, a 503 too, counts), after three misses in a row sends SIGTERM to PID 1, then checks `/api/health` without stopping anything; no `$` in it. Checked against the images in the registry: both are Alpine with busybox 1.37 (`wget` with `-T`, `nc`, `kill`; no `curl`), the pocketbase entrypoint `exec`s pocketbase so it is PID 1, and containerboot v1.104.7 knows `TS_ENABLE_HEALTH_CHECK`, `TS_LOCAL_ADDR_PORT` and `/healthz`. Docs: `docs/deploy/pocketbase-on-the-nas.md` section 1 and a new section 8, `deploy/nas/README.md`. Compose parsed with the `yaml` package and every D-0046 key checked; the check's command run with busybox `wget` against a `harness backend` throwaway and a stub health port: 200 and 503 on the port → exit 0, no miss; nothing on the port → exit 1 three times, a stop on the third, counter reset; a hit between misses resets it; port fine and PocketBase down → exit 1, no stop. Live compose read with `app.config` (read-only, kept only in the session's scratchpad): the same as the repo's apart from the filled-in paths and origin and the comments. The new live compose (the live one plus exactly D-0046's change) is ready for the rollout. Done when: (1) the grep prints 6, and `D-0046` is in both files; (2) the `serve.json` diff and the identifier grep print nothing; (3) `harness check` passes.
- Remaining: the NAS rollout with Sander in the session, *Rollout* steps 1 to 8 (Done when 4 to 6): baseline; reproduce by restarting the tailscale container from its shell, with Sander's yes; snapshot `before-t-0044-<date>`; rollback copy through `app.config`; show Sander the masked diff; `app.update` with his yes; two more tailscale restarts with the 10-second poll; then the architect's harness proposal (7). The pull request stays a draft until then.
