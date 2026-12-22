# Always-on Radar Arena judge worker image.
# Mount /var/run/docker.sock and host /tmp at the same /tmp path in the container.
FROM docker:27-cli AS dockercli
FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /app
COPY judge-worker/worker.mjs ./judge-worker/worker.mjs
ENV TMPDIR=/tmp
CMD ["node", "judge-worker/worker.mjs", "--poll-ms", "1500"]
