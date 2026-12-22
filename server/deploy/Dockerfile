# Build from the repository root with server/deploy as documented in server/README.md.
FROM oven/bun:1.4.5 AS dependencies
WORKDIR /app
COPY package.json bun.lock ./
COPY server/package.json server/
COPY web/package.json web/
COPY packages/ packages/
RUN bun install --frozen-lockfile --production --filter @talon/estimate-server

FROM rust:1-bookworm AS corvus
ARG BUF_VERSION=1.76.0
RUN curl --fail --silent --show-error --location \
      "https://github.com/bufbuild/buf/releases/download/v${BUF_VERSION}/buf-Linux-x86_64" \
      --output /usr/local/bin/buf \
    && chmod +x /usr/local/bin/buf
WORKDIR /src
COPY server/deploy/corvus-src/ ./
RUN cargo build --release --locked --bin corvus --bin corvus-signin

FROM oven/bun:1.4.5-slim
ENV NODE_ENV=production
RUN apt-get update \
    && apt-get install --yes --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=dependencies /app/ ./
COPY server/gateway ./server/gateway
COPY --from=corvus /src/target/release/corvus /src/target/release/corvus-signin /usr/local/bin/
COPY server/deploy/start.sh /usr/local/bin/start.sh
# Corvus and the sign-in service listen on loopback. Only the gateway faces the network.
ENV CORVUS_PROFILE=hunter TALON_GATEWAY_PORT=8787
EXPOSE 8787
# start.sh starts as root only to hand the data volume to bun, then runs everything as bun.
CMD ["/usr/local/bin/start.sh"]
