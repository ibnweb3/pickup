# Only the program, its toolkit and Node: a host service runs on the worker and takes its libraries from there.
FROM node:24-trixie-slim AS made
WORKDIR /door
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY door/door.mjs door/start ./
RUN chmod +x start && cp /usr/local/bin/node node
FROM scratch
COPY --from=made /door /door
ENTRYPOINT ["/door/start"]
