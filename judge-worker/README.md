# Radar Arena Judge Worker

A standalone, dependency-free Node 22 worker that claims queued Arena code submissions over HTTP and executes them inside hardened, ephemeral Docker containers.

## How it works

1. The web app queues code submissions in `arena_code_submissions` (`status = 'queued'`).
2. The worker calls `POST /api/judge/claim` with `Authorization: Bearer $JUDGE_WORKER_TOKEN` and its `workerId`. The app atomically claims one submission (`FOR UPDATE SKIP LOCKED`, with a 10-minute lease for stale claims) and returns the source code, limits, and hidden tests.
3. The worker compiles C++ once (in a sandbox container) and runs each test case in a fresh container. Input is passed via stdin; expected outputs stay on the host and are compared outside the sandbox.
4. The worker calls `POST /api/judge/complete` with the verdict, passed test count, runtime, message, and `workerId`. A stale worker's completion returns 409.

## Security controls

- `--network none`, `--read-only` rootfs, `--tmpfs /tmp:rw,nosuid,nodev,size=64m`
- `--cap-drop ALL`, `--security-opt no-new-privileges`, `--user 65534:65534`
- `--cpus 1`, `--pids-limit 64`, `--memory <problem limit>m --memory-swap <same>`
- One fresh container per test case; source mounted read-only; no host env/secrets/Docker socket passed into sandbox containers
- Per-test time limit measured inside the container with bash `time` (`TIMEFORMAT` marker); outer Docker kill timer uses `time_limit_ms + 5000ms` to absorb container-start latency on busy shared runners without misclassifying startup as TLE; compile timeout 30s; stdout/stderr capped at 256 KB
- Verdict messages never include hidden inputs, expected outputs, or full test details — only test number/status and compiler diagnostics

## Build the sandbox image

```bash
docker build -t contestradar-judge-sandbox:latest judge-worker/sandbox
```

The image contains C++17 (`g++`), Python 3, and Node 22 (from `node:22-bookworm-slim`).

## Run locally

Start the app (with `JUDGE_WORKER_TOKEN` set) and then:

```bash
JUDGE_WORKER_URL="http://127.0.0.1:3100" \
JUDGE_WORKER_TOKEN="your-token" \
node judge-worker/worker.mjs --once
```

Continuous loop:

```bash
JUDGE_WORKER_URL="http://127.0.0.1:3100" \
JUDGE_WORKER_TOKEN="your-token" \
node judge-worker/worker.mjs --poll-ms 1500 --max-seconds 270
```

Environment variables:

| Variable | Purpose |
| :--- | :--- |
| `JUDGE_WORKER_URL` | Base URL of the ContestRadar app (default `http://127.0.0.1:3100`) |
| `JUDGE_WORKER_TOKEN` | Shared bearer secret; must match the app's `JUDGE_WORKER_TOKEN` |
| `JUDGE_SANDBOX_IMAGE` | Sandbox image (default `contestradar-judge-sandbox:latest`) |
| `JUDGE_WORKER_ID` | Stable worker identifier (defaults to hostname-pid-random) |
| `JUDGE_DOCKER_BIN` | Docker CLI binary (default `docker`) |

Flags: `--once` (drain queue and exit), `--max-seconds N` (stop after N seconds; 0 = unlimited), `--poll-ms N`.

## Production deployment

The worker needs access to a Docker daemon and should run on an always-on container/VM host or CI runner with ephemeral VMs. It does **not** need database credentials.

- **Zero-cost continuous mode (default, no VPS required):** `.github/workflows/judge-worker.yml` runs a **~28-minute worker loop** (`--max-seconds 1700`, `--poll-ms 15000`) on GitHub's free public-repository runner. At the end of every cycle it uses the workflow's built-in `GITHUB_TOKEN` (`actions: write`) to dispatch the next cycle; the non-cancelling concurrency group keeps exactly one running + one pending cycle, eliminating handoff gaps beyond the ~20-30s next-run startup. Empty queues are checked every 15 seconds (plus request time), not once per second; active work is claimed immediately after each result. Heartbeats go to `/api/judge/heartbeat` while the worker is alive. The 5-minute cron remains as a fallback if a self-dispatch is ever throttled, and no card, VPS, or paid service is needed. Click **Run workflow** once after changes to restart the chain; `worker_seconds` can be set for a short manual test cycle.
- **Optional push wake-up:** add a free fine-grained GitHub token with **Actions: write** on this repository as `GITHUB_DISPATCH_TOKEN` in Vercel Production (and optionally `GITHUB_DISPATCH_REPO` / `GITHUB_DISPATCH_REF`). Queueing a submission or run then calls `workflow_dispatch` immediately; the workflow concurrency group keeps only one running + one pending job. Without this token, the overlapping schedule above already handles the queue.
- **Optional always-on VPS — one-command deploy:** if a free/Docker-capable host is ever available (old home PC/laptop, Raspberry Pi, or a free-tier VM such as Oracle Cloud Always Free), use any Docker-capable Linux host with outbound HTTPS only; no inbound ports are required.
  ```bash
  git clone https://github.com/subhajitlucky/contest_radar.git
  cd contest_radar
  JUDGE_WORKER_TOKEN="<same token as Vercel Production>" ./judge-worker/deploy-vps.sh
  ```
  This builds `contestradar-judge-sandbox:latest`, builds the worker image (`judge-worker/Dockerfile` = Node 22 + Docker CLI), writes `judge-worker/.env` with mode 600, and starts `judge-worker/docker-compose.yml` with `restart: unless-stopped`. The worker container mounts `/var/run/docker.sock` and host `/tmp` at the identical `/tmp` path so host-Docker bind mounts resolve; it never receives database credentials. Verify with `docker compose -f judge-worker/docker-compose.yml logs -f judge-worker` and check `/api/arena/judge-status` (`workersOnline >= 1`, `online: true`).
- **Heartbeats:** the worker posts `POST /api/judge/heartbeat` (worker id, version, sandbox image, processed count, current job) on startup, at the next polling round after 10s while idle (about every 15s in continuous mode), and after each verdict. The public judge status endpoint and Arena Studio indicator use heartbeats within the last 45s to report `workersOnline` and `online`.
- **GitHub Actions fallback:** `.github/workflows/judge-worker.yml` builds the sandbox image and runs the worker on GitHub's ephemeral runners on a 5-minute schedule (plus manual dispatch). Latency for verdicts can be up to a few minutes when no always-on worker is running.

Set `JUDGE_WORKER_TOKEN` on Vercel Production and configure the same secret in GitHub (`JUDGE_WORKER_TOKEN`). If the app does not have `JUDGE_WORKER_TOKEN`, `/api/judge/claim` and `/api/judge/complete` return 503 and code submissions stay queued (never lost).

## Arena Studio sample/custom runs

The worker also drains the sandboxed run queue: after claiming submissions, it calls
`POST /api/judge/claim-run` and returns results through `POST /api/judge/complete-run`.
Each run executes exactly one input in a fresh container; `expectedOutput` is supplied only
for public sample runs and compared on the worker host. Custom runs never receive expected
output or hidden tests, and run output is capped before storage.
