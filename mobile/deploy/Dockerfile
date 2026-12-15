# Builds Corvus and the Talon gateway into one image for Fly.io.
# Build from the mobile folder after `deploy/prepare.sh <path to the Corvus clone>`:
#   cd mobile && fly deploy --config deploy/fly.toml --dockerfile deploy/Dockerfile

FROM rust:1-bookworm AS corvus
ARG BUF_VERSION=1.76.0
RUN curl --fail --silent --show-error --location \
      "https://github.com/bufbuild/buf/releases/download/v${BUF_VERSION}/buf-Linux-x86_64" \
      --output /usr/local/bin/buf \
    && chmod +x /usr/local/bin/buf
WORKDIR /src
COPY deploy/corvus-src/ ./
RUN cargo build --release --locked --bin corvus --bin corvus-signin

FROM node:22-bookworm-slim
ENV NODE_ENV=production
RUN apt-get update \
    && apt-get install --yes --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY deploy/package.json deploy/package-lock.json ./
RUN npm ci --omit=dev
COPY gateway ./server
COPY --from=corvus /src/target/release/corvus /src/target/release/corvus-signin /usr/local/bin/
COPY deploy/start.sh /usr/local/bin/start.sh
RUN chmod +x /usr/local/bin/start.sh
# Corvus and the sign-in service listen on loopback; only the gateway faces the network.
ENV CORVUS_PROFILE=hunter TALON_GATEWAY_PORT=8787
EXPOSE 8787
USER node
CMD ["/usr/local/bin/start.sh"]
