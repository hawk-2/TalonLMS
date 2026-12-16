FROM oven/bun:1.4.5
WORKDIR /app
COPY package.json ./
RUN bun install
COPY . .
RUN bun run build
ENV PORT=8788
EXPOSE 8788
CMD ["bun", "server.mjs"]
