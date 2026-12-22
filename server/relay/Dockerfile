FROM oven/bun:1.4.5-alpine
WORKDIR /relay
COPY main.ts relay.ts ./
USER bun
CMD ["bun", "main.ts"]
