import { createServer } from "node:http";
import { createHash } from "node:crypto";
const digest = (s) => createHash("sha256").update(s).digest("hex");
export function createTalon({ accounts, provider, read, origins = [] }) {
  const users = new Map();
  for (const { tokenHash, expiresAt } of accounts) {
    const until = Date.parse(expiresAt);
    if (
      !/^[a-f0-9]{64}$/.test(tokenHash) ||
      !Number.isFinite(until) ||
      users.has(tokenHash)
    )
      throw new Error("Invalid or duplicate account");
    users.set(tokenHash, { until, busy: false, next: 0 });
  }
  if (!users.size) throw new Error("No Talon accounts configured");
  return createServer(
    { maxHeaderSize: 8192, requestTimeout: 15000 },
    async (req, res) => {
      const send = (code, data) => {
        res.writeHead(code, {
          "content-type": "application/json",
          "cache-control": "no-store",
          vary: "Origin",
        });
        res.end(JSON.stringify(data));
      };
      const origin = req.headers.origin;
      if (origin) {
        if (!origins.includes(origin)) return send(403, {});
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Authorization,Content-Type,X-LMSpec-Authorization,X-Talon-Adapter",
        );
        res.setHeader("Access-Control-Allow-Methods", "POST");
      }
      if (req.url !== "/v1/assist") return send(404, {});
      if (req.method === "OPTIONS") return send(204, {});
      if (req.method !== "POST") return send(405, {});
      for (const name of [
        "authorization",
        "x-lmspec-authorization",
        "x-talon-adapter",
      ]) {
        if ((req.headersDistinct[name]?.length ?? 0) > 1) return send(400, {});
      }
      const token = /^Bearer ([!-~]{32,256})$/.exec(
        req.headers.authorization ?? "",
      )?.[1];
      const account = token && users.get(digest(token));
      if (!account || account.until <= Date.now()) return send(401, {});
      if (account.busy || account.next > Date.now()) return send(429, {});
      const adapter = req.headers["x-talon-adapter"];
      const packageHeader = req.headers["x-lmspec-authorization"];
      let input;
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 8192) return send(413, {});
          chunks.push(chunk);
        }
        input = JSON.parse(Buffer.concat(chunks).toString());
        if (
          typeof input.question !== "string" ||
          !input.question.trim() ||
          input.question.length > 2000 ||
          typeof input.includeWork !== "boolean" ||
          Object.keys(input).length !== 2
        )
          return send(400, {});
      } catch {
        return send(400, {});
      }
      if (account.until <= Date.now()) return send(401, {});
      if (account.busy || account.next > Date.now()) return send(429, {});
      if (
        input.includeWork &&
        (!["merlin", "corvus"].includes(adapter) ||
          !/^LMSpec [A-Za-z0-9_-]{1,6137}$/.test(packageHeader ?? ""))
      )
        return send(400, {});
      if (!input.includeWork && (adapter || packageHeader))
        return send(400, {});
      account.busy = true;
      account.next = Date.now() + 2000;
      try {
        const records = input.includeWork
          ? await read(adapter, packageHeader)
          : [];
        const work = records.slice(0, 40).map((a) => ({
          title: a.title.slice(0, 180),
          course: a.course.slice(0, 120),
          date: a.due?.date,
          time: a.due?.time,
          status: a.status,
        }));
        const answer = await provider.answer({
          question: input.question.trim(),
          work,
        });
        send(200, { answer, provider: provider.name, count: work.length });
      } catch {
        send(502, {});
      } finally {
        account.busy = false;
      }
    },
  );
}
