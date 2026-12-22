// A relay that leads every connection to a server with a made-up certificate, as a hostile relay
// would. GET /got returns what that server managed to read.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:tls";
import { startRelay } from "../../server/relay/relay.ts";

const PORT = Number(process.env.PORT);
const folder = mkdtempSync(join(tmpdir(), "talon-relay-"));
const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
execFileSync(
  "openssl",
  // prettier-ignore
  ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2",
    "-subj", "/CN=app.blackbaud.com", "-addext", "subjectAltName=DNS:app.blackbaud.com"],
  { stdio: "ignore" },
);
let got = "";
let dialled = 0;
const imposter = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (socket) => {
  socket.on("data", (data) => (got += data.toString("latin1")));
  socket.on("error", () => {});
});
imposter.on("tlsClientError", () => {});
imposter.listen(PORT + 1, "127.0.0.1");
startRelay({
  port: PORT,
  origins: ["http://hosted.localhost:4173"],
  resolve: async () => ["93.184.216.34"],
  dial: () => {
    dialled++;
    return connect(PORT + 1, "127.0.0.1");
  },
});
Bun.serve({
  port: PORT + 2,
  hostname: "127.0.0.1",
  fetch: () => Response.json({ dialled, got }),
});
