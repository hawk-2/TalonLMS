# Build first from the repository root: bun build server/ai/main.ts --target=bun --outfile server/ai/dist/main.js
FROM oven/bun:1.4.5-alpine
WORKDIR /ai
COPY dist/main.js ./
USER bun
CMD ["bun", "main.js"]
