# The machine Pickup films in: the app, its database, the browser and ffmpeg. Build from the repository's root.
FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ffmpeg fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
COPY sample /sample
COPY machine/start /usr/local/bin/start
CMD ["start"]
