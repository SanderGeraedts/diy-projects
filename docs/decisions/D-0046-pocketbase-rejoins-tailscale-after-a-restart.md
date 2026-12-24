---
id: D-0046
title: "PocketBase leaves a stale Tailscale network namespace by itself: both containers get a healthcheck, and PocketBase stops when it can't see Tailscale"
description: "Tailscale gets a healthcheck on containerboot's local health port; PocketBase waits for it (depends_on service_healthy, restart: true) and its own healthcheck also probes that port through the shared namespace, stopping PocketBase when it doesn't answer so its restart policy rejoins Tailscale's current namespace; no extra container."
status: Accepted
date: 2026-12-19
decided_by: architect
overrules: []
replaces: []
replaced_by: []
resolves: []
tags: [infrastructure, nas, backend]
---

# Context

On 2026-12-19 the NAS rebooted. Afterwards both containers of the `diy-projects` app were
`running`, yet every request through Funnel (443) and the tailnet-only 8443 got an instant
502: Tailscale serve couldn't reach `127.0.0.1:8090`. A redeploy fixed it (T-0044's Log).

`pocketbase` runs with `network_mode: service:tailscale`. Docker resolves that to the
tailscale *container*, and the pocketbase container joins that container's network
namespace once, when it starts. When the tailscale container restarts (its own restart
policy, or the daemon starting containers after a boot), it gets a new namespace. The
pocketbase process keeps the old one: it still listens on `127.0.0.1:8090`, but in a
namespace nothing else is in. Its healthcheck probes `127.0.0.1:8090` from inside that same
stale namespace, so it stays *healthy*, and nothing restarts it. That fits everything seen;
it isn't proven, because the redeploy discarded the logs. T-0044 reproduces it first.

What was weighed:

- **Compose `depends_on: tailscale: {condition: service_healthy, restart: true}`.** Compose
  then starts pocketbase only once tailscale is healthy, and restarts pocketbase when *it*
  restarts or updates tailscale (`app.update`, `app.redeploy`, an app start). It does
  nothing when the Docker daemon restarts tailscale through its restart policy, which is
  the reboot and crash case. Needed, not enough.
- **A healthcheck on tailscale.** containerboot serves `/healthz` on `TS_LOCAL_ADDR_PORT`
  when `TS_ENABLE_HEALTH_CHECK=true` (200 once the node has a tailnet address). Needed for
  `service_healthy`, and it gives pocketbase something to probe.
- **A pocketbase healthcheck that probes through the shared namespace.** Probing
  tailscale's local health port from pocketbase fails exactly when pocketbase is in a stale
  namespace. Docker outside Swarm never restarts an *unhealthy* container, so a failing
  check alone changes nothing.
- **Acting on it:** an autoheal sidecar (a third-party image with the Docker socket, to pin
  and update by hand), or letting the healthcheck stop PocketBase (SIGTERM to PID 1, which
  PocketBase handles with a clean shutdown) so the container exits and `restart:
  unless-stopped` starts it again, joining the tailscale container's current namespace.
- **Restart policies:** `unless-stopped` already restarts a container whose process exits;
  `always` adds only a restart after a manual stop, which isn't wanted.

TrueNAS 25.10 runs custom apps with Docker Engine and Compose v2 versions that support
`depends_on` with `condition` and `restart` (Compose 2.17 and later) and healthchecks with
`start_period`. `app.update` validates the compose before applying it, so an unsupported key
fails the update and leaves the running app as it was.

# Decision

In `deploy/nas/compose.yml`, and on the NAS through `app.update`:

1. **tailscale** gets `TS_ENABLE_HEALTH_CHECK: "true"` and `TS_LOCAL_ADDR_PORT` on a
   loopback address and a fixed port (`127.0.0.1:9002`), and a healthcheck that fetches
   `/healthz` there. No port is published; Funnel and `serve.json` don't change.
2. **pocketbase** `depends_on: tailscale: {condition: service_healthy, restart: true}`.
3. **pocketbase's healthcheck** checks both its own `/api/health` and that tailscale's local
   health port answers at all from inside its namespace. When the port doesn't answer, the
   check stops PocketBase gently (SIGTERM to PID 1), so the container exits and
   `restart: unless-stopped` brings it back in tailscale's current namespace. PocketBase's
   own health failing stays an ordinary unhealthy state. It doesn't kill anything.
4. Restart policies stay `unless-stopped`. No new container or image.

The test of the decision is T-0044's check: after the tailscale container restarts, the
health address answers 200 through Funnel again within three minutes, with no human action.

# Rationale

The failure is a container that looks healthy but sits in a namespace that's no longer
there. Only a probe that crosses to tailscale can see it, and only an exit puts the
container back through Docker's restart policy, which works for daemon restarts as well as
compose-driven ones. The compose `depends_on` covers the starts and updates Compose drives.
Stopping PocketBase from its own healthcheck uses what the image already has (busybox
`wget`/`kill`) and adds no image with Docker socket access, which a sidecar would.

# Consequences

- After a NAS reboot or a tailscale restart, PocketBase is unreachable for at most a few
  healthcheck intervals instead of until someone redeploys.
- If tailscale is up but not answering on its health port (a broken config), pocketbase
  restarts every few minutes. That is visible in the app's container states and harmless to
  its data: PocketBase shuts down cleanly on SIGTERM.
- The healthcheck's stop must not hit PocketBase while it applies migrations at start-up.
  The `start_period` must cover that.
- If the restarted pocketbase container can't rejoin (tailscale itself not running), Docker
  retries it. If T-0044's check shows it ending `exited` instead, the autoheal sidecar is
  the alternative, as a new decision.
- The harness's spin-up compose (`backendCompose`) has the same flaw for every project. This
  is proposed to the harness once T-0044's check has proven it on the NAS (G-0006).

# Guidance for agents

- Keep pocketbase's healthcheck probing *through* the shared namespace. A check on
  `127.0.0.1:8090` alone can't see this failure.
- Keep `TS_LOCAL_ADDR_PORT` on loopback; never publish it or add it to `serve.json`.
- Keep `deploy/nas/compose.yml` and the app's compose on the NAS the same, apart from the
  placeholders (paths, origin) that are filled in on the NAS.
- Changing the NAS app goes through `pnpm exec harness nas --remote app.update` in a session
  with the Engineer, after a snapshot (G-0027). Stop and ask if `app.update` rejects a key.
  Don't drop the key to get it through.
