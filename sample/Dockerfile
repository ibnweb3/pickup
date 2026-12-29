# The sample as an app of anybody's: its own system, its own start command, and nothing of Pickup's.
FROM node:24-alpine
WORKDIR /sample
COPY . .
RUN mkdir /data
ENV DB=/data/savings.db
EXPOSE 8080
CMD ["node", "server.mjs"]
