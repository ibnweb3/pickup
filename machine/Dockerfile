# The machine Pickup films in: a browser, ffmpeg, and somebody's app with its whole system under /app. machine/build fills it in.
ARG APP
FROM ${APP} AS app
FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ffmpeg fonts-dejavu-core fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/*
COPY machine/start.mjs /pickup/start.mjs
COPY --from=app / /app
ARG CONFIG
RUN printf '%s' "$CONFIG" > /pickup/app.json
CMD ["node", "/pickup/start.mjs"]
