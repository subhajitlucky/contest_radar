FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends g++ python3 \
    && rm -rf /var/lib/apt/lists/*

USER 65534:65534
WORKDIR /work

CMD ["/bin/sh"]
