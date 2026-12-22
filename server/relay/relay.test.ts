import { afterEach, expect, test } from "bun:test";
import { createServer, connect, type AddressInfo, type Server } from "node:net";
import { isPublic, startRelay } from "./relay.ts";

const ORIGIN = "https://talon.test";
const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((close) => close()));

/** A relay whose every public address leads to a local server that repeats what it's sent. */
async function setup(options: { maxStreams?: number; origin?: string } = {}) {
  const dialled: string[] = [];
  const echo: Server = createServer((s) => s.on("error", () => {}).pipe(s));
  await new Promise<void>((resolve) => echo.listen(0, "127.0.0.1", resolve));
  const relay = startRelay({
    port: 0,
    origins: [ORIGIN],
    ...(options.maxStreams ? { maxStreams: options.maxStreams } : {}),
    resolve: async (host) => {
      if (host === "slow.test") await Bun.sleep(1000);
      if (host === "missing.test") throw new Error("not found");
      return host === "inside.test"
        ? ["10.0.0.5"]
        : host === "both.test"
          ? ["fdaa::3", "93.184.216.34"]
          : [host === "app.blackbaud.com" ? "20.0.0.1" : host];
    },
    dial: (address, port) => {
      dialled.push(`${address} ${port}`);
      return connect((echo.address() as AddressInfo).port, "127.0.0.1");
    },
  });
  closers.push(
    () => void relay.stop(true),
    () => echo.close(),
  );
  const socket = new WebSocket(`ws://127.0.0.1:${relay.port}/`, {
    headers: { origin: options.origin ?? ORIGIN },
  } as never);
  socket.binaryType = "arraybuffer";
  const packets: { type: number; id: number; body: Buffer }[] = [];
  socket.onmessage = (e) => {
    const b = Buffer.from(e.data as ArrayBuffer);
    packets.push({ type: b[0]!, id: b.readUInt32LE(1), body: b.subarray(5) });
  };
  const opened = await new Promise<boolean>((resolve) => {
    socket.onopen = () => resolve(true);
    socket.onclose = () => resolve(false);
  });
  const send = (type: number, id: number, body: Uint8Array) => {
    const head = Buffer.alloc(5);
    head[0] = type;
    head.writeUInt32LE(id, 1);
    socket.send(Buffer.concat([head, body]));
  };
  const dial = (id: number, host: string, port = 443) => {
    const head = Buffer.from([1, 0, 0]);
    head.writeUInt16LE(port, 1);
    send(1, id, Buffer.concat([head, Buffer.from(host)]));
  };
  const next = async (type: number, id: number) => {
    for (let i = 0; i < 200; i++) {
      const at = packets.findIndex((p) => p.type === type && p.id === id);
      if (at >= 0) return packets.splice(at, 1)[0]!.body;
      await Bun.sleep(5);
    }
    throw new Error("no such packet");
  };
  return { relay, dialled, opened, send, dial, next };
}

test("tells public addresses from private ones", () => {
  for (const address of ["93.184.216.34", "20.0.0.1", "2606:4700::1111"])
    expect(isPublic(address)).toBe(true);
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::ffff:10.0.0.1",
    "fdaa::3",
    "fe80::1",
    "2002:a00:1::",
  ])
    expect(isPublic(address)).toBe(false);
});

test("carries bytes both ways and gives the browser more credit", async () => {
  const t = await setup();
  expect((await t.next(3, 0)).readUInt32LE()).toBeGreaterThan(0);
  t.dial(1, "app.blackbaud.com");
  t.send(2, 1, Buffer.from("hello"));
  expect((await t.next(2, 1)).toString()).toBe("hello");
  expect((await t.next(3, 1)).readUInt32LE()).toBeGreaterThan(0);
  expect(t.dialled).toEqual(["20.0.0.1 443"]);
});

test("reaches any public server, and never a private address", async () => {
  const t = await setup();
  t.dial(1, "93.184.216.34", 8443);
  t.send(2, 1, Buffer.from("x"));
  await t.next(2, 1);
  t.dial(2, "both.test");
  t.send(2, 2, Buffer.from("x"));
  await t.next(2, 2);
  expect(t.dialled).toEqual(["93.184.216.34 8443", "93.184.216.34 443"]);
  for (const [id, host] of [
    [3, "inside.test"],
    [4, "127.0.0.1"],
  ] as const) {
    t.dial(id, host);
    expect([...(await t.next(4, id))]).toEqual([0x48]);
  }
  t.dial(5, "missing.test");
  expect([...(await t.next(4, 5))]).toEqual([3]);
  expect(t.dialled).toHaveLength(2);
});

test("limits how many streams one browser opens", async () => {
  const t = await setup({ maxStreams: 1 });
  t.dial(1, "app.blackbaud.com");
  t.dial(2, "app.blackbaud.com");
  expect([...(await t.next(4, 2))]).toEqual([0x49]);
});

test("ends a stream that queues more than the relay will hold", async () => {
  const t = await setup();
  t.dial(1, "slow.test");
  for (let i = 0; i < 9; i++) t.send(2, 1, Buffer.alloc(1000 * 1000));
  expect([...(await t.next(4, 1))]).toEqual([0x49]);
});

test("turns away other sites and plain requests", async () => {
  const t = await setup({ origin: "https://example.com" });
  expect(t.opened).toBe(false);
  expect((await fetch(`http://127.0.0.1:${t.relay.port}/`)).status).toBe(404);
  expect((await fetch(`http://127.0.0.1:${t.relay.port}/healthz`)).status).toBe(200);
});
