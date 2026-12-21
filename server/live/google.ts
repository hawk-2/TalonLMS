// Reads Google Classroom through Merlin, a small program that runs beside Talon. Merlin opens
// Google's own sign-in page in the student's browser, so Talon never sees the password.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access, chmod, mkdir, rm } from "node:fs/promises";
import { connect, type ClientHttp2Session } from "node:http2";
import { connect as dial } from "node:net";
import { join } from "node:path";
import { readAdapter, type Records } from "@hawk/lms-client";

/** What the helper needs from a Classroom connection. */
export interface Classroom {
  /** False until Merlin and the Google app file are both on this computer. */
  ready(): Promise<boolean>;
  linked(): Promise<boolean>;
  /** Opens Google's page. `done` is true once the login is saved. */
  signIn(): { done: Promise<boolean>; cancel(): void };
  read(): Promise<Records>;
  signOut(): Promise<void>;
}

/** Google no longer accepts the saved login. */
export class LoginExpired extends Error {}

const UNAUTHENTICATED = 16;
const UNAVAILABLE = 14;
const MAX_REPLY = 32 * 1024 * 1024;

class RpcError extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`The Classroom reader answered with code ${code}`);
    this.code = code;
  }
}

/** One gRPC call with one reply, over an open connection to this computer. */
function unary(session: ClientHttp2Session, credential: string, timeoutMs: number) {
  return (path: string, message: Uint8Array) =>
    new Promise<Uint8Array>((resolve, reject) => {
      const stream = session.request({
        ":method": "POST",
        ":path": path,
        "content-type": "application/grpc",
        te: "trailers",
        ...(credential ? { authorization: `Bearer ${credential}` } : {}),
      });
      const chunks: Buffer[] = [];
      let size = 0;
      let code: number | undefined;
      const note = (headers: Record<string, unknown>) => {
        if (headers["grpc-status"] !== undefined) code = Number(headers["grpc-status"]);
      };
      const fail = (value: number) => {
        reject(new RpcError(value));
        stream.destroy();
      };
      stream.setTimeout(timeoutMs, () => fail(UNAVAILABLE));
      stream.on("response", note);
      stream.on("trailers", note);
      stream.on("error", () => reject(new RpcError(UNAVAILABLE)));
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_REPLY) return fail(UNAVAILABLE);
        chunks.push(chunk);
      });
      stream.on("close", () => {
        const body = Buffer.concat(chunks);
        // A reply is one frame: a compression flag, a length, then the message.
        if (code === 0 && body.length >= 5 && body[0] === 0 && body.readUInt32BE(1) === size - 5)
          resolve(body.subarray(5));
        else reject(new RpcError(code || UNAVAILABLE));
      });
      const frame = Buffer.alloc(5);
      frame.writeUInt32BE(message.length, 1);
      stream.end(Buffer.concat([frame, message]));
    });
}

/** Reads every class from a Merlin that's already listening at `address`. */
export async function readClassroom(
  address: string,
  credential = "",
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): Promise<Records> {
  const session = connect(`http://${address}`);
  session.on("error", () => session.destroy());
  try {
    return await readAdapter(
      unary(session, credential, 45_000),
      { id: "merlin", name: "Google Classroom" },
      timeZone,
    );
  } catch (error) {
    if ((error as { code?: unknown }).code === UNAUTHENTICATED) throw new LoginExpired();
    throw error;
  } finally {
    session.destroy();
  }
}

const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

const listening = (host: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = dial({ host, port });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => (socket.destroy(), resolve(false)));
  });

export interface MerlinOptions {
  /** The folder with the built `merlin` and `merlin-login`. */
  bin: string;
  /** Where Talon keeps the Google login. */
  folder: string;
  /** The Google app file, downloaded from Google Cloud. */
  clientFile: string;
}

export function merlinClassroom({ bin, folder, clientFile }: MerlinOptions): Classroom {
  const tokenFile = join(folder, "google-classroom.json");
  const port = 50052;
  const credential = randomBytes(32).toString("hex");
  let reader: ChildProcess | undefined;
  const env = (more: Record<string, string>) => ({
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    MERLIN_CLIENT_FILE: clientFile,
    MERLIN_TOKEN_FILE: tokenFile,
    ...more,
  });
  const stop = () => {
    reader?.kill();
    reader = undefined;
  };
  process.once("exit", stop);

  async function start() {
    if (reader && reader.exitCode === null && !reader.killed) return;
    // Another program on this port would be given the reader's credential.
    if (await listening("127.0.0.1", port)) throw new Error("The Classroom port is in use");
    const child = spawn(join(bin, "merlin"), {
      cwd: folder,
      stdio: "ignore",
      env: env({
        MERLIN_PROFILE: "google",
        MERLIN_GRPC_TOKEN: credential,
        MERLIN_TIMEZONE: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }) as NodeJS.ProcessEnv,
    });
    let failed = false;
    child.once("error", () => (failed = true));
    child.once("exit", () => (failed = true));
    reader = child;
    for (let i = 0; i < 50 && !failed; i++) {
      if (await listening("127.0.0.1", port)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    stop();
    throw new Error("The Classroom reader didn't start");
  }

  return {
    ready: async () =>
      (await Promise.all(["merlin", "merlin-login"].map((name) => exists(join(bin, name))))).every(
        Boolean,
      ) && (await exists(clientFile)),
    linked: () => exists(tokenFile),
    signIn() {
      let child: ChildProcess | undefined;
      let cancelled = false;
      const done = (async () => {
        await mkdir(folder, { recursive: true, mode: 0o700 });
        if (cancelled) return false;
        stop();
        const code = await new Promise<number | null>((resolve) => {
          child = spawn(join(bin, "merlin-login"), {
            cwd: folder,
            stdio: "ignore",
            env: env({}) as NodeJS.ProcessEnv,
          });
          child.once("error", () => resolve(null));
          child.once("exit", resolve);
        });
        if (cancelled || code !== 0 || !(await exists(tokenFile))) return false;
        await chmod(tokenFile, 0o600);
        return true;
      })();
      return {
        done,
        cancel() {
          cancelled = true;
          child?.kill();
        },
      };
    },
    async read() {
      await start();
      return readClassroom(`127.0.0.1:${port}`, credential);
    },
    async signOut() {
      stop();
      await rm(tokenFile, { force: true });
    },
  };
}
