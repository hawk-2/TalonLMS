// A general Wisp relay: it carries a browser's connections to any public server. Talon's sign-in
// page encrypts everything for Blackbaud before it gets here, so for a sign-in this only holds
// scrambled bytes and the name of the server they're for.
import { lookup } from "node:dns/promises";
import { BlockList, connect, isIPv4, type Socket } from "node:net";
import type { ServerWebSocket } from "bun";

const CONNECT = 1;
const DATA = 2;
const CONTINUE = 3;
const CLOSE = 4;
const REASON = { ended: 2, network: 3, invalid: 0x41, blocked: 0x48, busy: 0x49 } as const;
/** How many messages a browser may send on one stream before it waits for more credit. */
const CREDIT = 64;
const MAX_WAITING = 1024 * 1024;
const MAX_QUEUED = 8 * 1024 * 1024;

// Everything that isn't the public internet, including the host's own private network.
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv4");
// These public-looking ranges wrap an IPv4 address, which could be a private one.
PRIVATE.addSubnet("2001::", 32, "ipv6");
PRIVATE.addSubnet("2002::", 16, "ipv6");
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet("2000::", 3, "ipv6");

export function isPublic(address: string): boolean {
  if (isIPv4(address)) return !PRIVATE.check(address, "ipv4");
  return PUBLIC_V6.check(address, "ipv6") && !PRIVATE.check(address, "ipv6");
}

export interface RelayOptions {
  port?: number;
  hostname?: string;
  /** The sites whose pages may use this relay. */
  origins: string[];
  maxBrowsers?: number;
  maxStreams?: number;
  /** For tests. */
  resolve?: (host: string) => Promise<string[]>;
  dial?: (address: string, port: number) => Socket;
}

interface Stream {
  /** Absent until the address has been looked up. */
  socket?: Socket;
  /** What the browser sent before then. */
  early: Buffer[];
  waiting: number;
}
interface Browser {
  streams: Map<number, Stream>;
  open: boolean;
}

const packet = (type: number, id: number, body: Uint8Array) => {
  const out = Buffer.alloc(5 + body.length);
  out[0] = type;
  out.writeUInt32LE(id, 1);
  out.set(body, 5);
  return out;
};
const credit = (count: number) => {
  const body = Buffer.alloc(4);
  body.writeUInt32LE(count);
  return body;
};

function write(browser: ServerWebSocket<Browser>, id: number, stream: Stream, chunk: Buffer) {
  if (!stream.socket) return void stream.early.push(chunk);
  stream.socket.write(chunk, () => {
    stream.waiting -= chunk.length;
    if (browser.data.open && browser.data.streams.get(id) === stream)
      browser.send(packet(CONTINUE, id, credit(CREDIT)));
  });
}

export function startRelay(options: RelayOptions) {
  const { origins, maxBrowsers = 200, maxStreams = 64 } = options;
  const resolve =
    options.resolve ??
    (async (host) => (await lookup(host, { all: true })).map((found) => found.address));
  const dial = options.dial ?? ((host, port) => connect({ host, port }));
  let browsers = 0;

  return Bun.serve<Browser>({
    port: options.port ?? 8080,
    hostname: options.hostname ?? "127.0.0.1",
    fetch(request, server) {
      if (new URL(request.url).pathname === "/healthz") return new Response("ok");
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket")
        return new Response("Not found", { status: 404 });
      if (!origins.includes(request.headers.get("origin") ?? ""))
        return new Response("This site can't use the relay", { status: 403 });
      if (browsers >= maxBrowsers) return new Response("Busy", { status: 503 });
      const protocol = request.headers.get("sec-websocket-protocol")?.split(",")[0]?.trim();
      const upgraded = server.upgrade(request, {
        data: { streams: new Map(), open: true },
        headers: protocol ? { "sec-websocket-protocol": protocol } : {},
      });
      return upgraded ? undefined : new Response("Not found", { status: 404 });
    },
    websocket: {
      idleTimeout: 300,
      maxPayloadLength: 1024 * 1024,
      open(browser) {
        browsers++;
        browser.send(packet(CONTINUE, 0, credit(CREDIT)));
      },
      message(browser, message) {
        const { streams } = browser.data;
        if (typeof message === "string" || message.length < 5) return browser.close();
        const type = message[0];
        const id = message.readUInt32LE(1);
        const body = message.subarray(5);
        const end = (reason: number) => browser.send(packet(CLOSE, id, Uint8Array.of(reason)));

        if (type === CONNECT) {
          if (body.length < 4 || body[0] !== 1 || streams.has(id)) return void end(REASON.invalid);
          if (streams.size >= maxStreams) return void end(REASON.busy);
          const port = body.readUInt16LE(1);
          const host = body.subarray(3).toString("utf8");
          const stream: Stream = { early: [], waiting: 0 };
          streams.set(id, stream);
          const current = () => browser.data.open && streams.get(id) === stream;
          const stop = (reason: number) => {
            if (!current()) return;
            streams.delete(id);
            end(reason);
          };
          void resolve(host).then(
            (addresses) => {
              if (!current()) return;
              // The checked address is the one used, so a second lookup can't swap it.
              const address = addresses.find(isPublic);
              if (!address) return stop(REASON.blocked);
              const socket = dial(address, port);
              stream.socket = socket;
              let failed = false;
              socket.on("data", (data) => {
                if (!current()) return;
                browser.send(packet(DATA, id, data));
                // A slow browser holds the server back instead of filling this one's memory.
                if (browser.getBufferedAmount() > MAX_WAITING)
                  for (const s of streams.values()) s.socket?.pause();
              });
              socket.on("error", () => (failed = true));
              socket.on("close", () => stop(failed ? REASON.network : REASON.ended));
              for (const chunk of stream.early.splice(0)) write(browser, id, stream, chunk);
            },
            () => stop(REASON.network),
          );
        } else if (type === DATA) {
          const stream = streams.get(id);
          // Copied, because the buffer is reused once this returns.
          if (!stream) return;
          stream.waiting += body.length;
          // A browser that ignores its credit would otherwise fill this server's memory.
          if (stream.waiting > MAX_QUEUED) {
            streams.delete(id);
            stream.socket?.destroy();
            return void end(REASON.busy);
          }
          write(browser, id, stream, Buffer.from(body));
        } else if (type === CLOSE) {
          const stream = streams.get(id);
          streams.delete(id);
          stream?.socket?.end();
        }
      },
      drain(browser) {
        for (const { socket } of browser.data.streams.values()) socket?.resume();
      },
      close(browser) {
        browsers--;
        browser.data.open = false;
        for (const { socket } of browser.data.streams.values()) socket?.destroy();
        browser.data.streams.clear();
      },
    },
  });
}
