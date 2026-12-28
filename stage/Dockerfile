# The guest service's files. Its program runs on the node that is in the machine. Build from the repository's root.
FROM node:24-trixie-slim AS build
WORKDIR /stage
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY stage/*.mjs ./
RUN chmod +x service.mjs

FROM scratch
COPY --from=build /stage /stage
