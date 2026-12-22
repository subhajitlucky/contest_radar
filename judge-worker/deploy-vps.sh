#!/usr/bin/env bash
# One-command always-on judge worker deployment on any Docker-capable Linux VPS.
# Usage:
#   JUDGE_WORKER_TOKEN="..." ./judge-worker/deploy-vps.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required. Install Docker Engine + docker compose plugin first." >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker daemon is not reachable for the current user. Run as root or add the user to the docker group." >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "The docker compose plugin is required." >&2
  exit 1
fi

if [ ! -f judge-worker/.env ]; then
  if [ -z "${JUDGE_WORKER_TOKEN:-}" ]; then
    echo "Set JUDGE_WORKER_TOKEN (same value as Vercel Production) before deploying." >&2
    exit 1
  fi
  umask 077
  cat > judge-worker/.env <<ENV
JUDGE_WORKER_URL=${JUDGE_WORKER_URL:-https://contestradar.vercel.app}
JUDGE_WORKER_TOKEN=${JUDGE_WORKER_TOKEN}
JUDGE_WORKER_ID=${JUDGE_WORKER_ID:-vps-$(hostname -s 2>/dev/null || echo worker)}
JUDGE_SANDBOX_IMAGE=${JUDGE_SANDBOX_IMAGE:-contestradar-judge-sandbox:latest}
ENV
fi

echo "Building hardened sandbox image..."
docker build -t contestradar-judge-sandbox:latest judge-worker/sandbox

echo "Starting always-on judge worker container..."
docker compose -f judge-worker/docker-compose.yml up -d --build

echo "Worker status:"
docker compose -f judge-worker/docker-compose.yml ps
echo "Recent logs:"
docker compose -f judge-worker/docker-compose.yml logs --tail=20 judge-worker
