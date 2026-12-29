# Pickup as an app to be filmed by Pickup. Its machines are asked for through the door.
FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /pickup
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY stage stage
COPY studio studio
COPY door door
COPY page page
ENV PICKUP_DOOR=http://10.64.255.200:8080/ OUT=/tmp/films
EXPOSE 8090
CMD ["node", "studio/main.mjs"]
