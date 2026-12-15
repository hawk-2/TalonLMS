import grpc from "@grpc/grpc-js";
import { readAdapter } from "../mobile/lmspec/direct.mjs";

const targets = {
  merlin: ["127.0.0.1:50052", "Google Classroom"],
  corvus: ["127.0.0.1:50051", "Blackbaud"],
};
export async function readWork(id, header) {
  const [host, name] = targets[id];
  const client = new grpc.Client(host, grpc.credentials.createInsecure());
  const metadata = new grpc.Metadata();
  metadata.set("authorization", header);
  const deadline = Date.now() + 15000;
  const unary = (path, bytes) =>
    new Promise((resolve, reject) => {
      client.makeUnaryRequest(
        path,
        (b) => Buffer.from(b),
        (b) => b,
        bytes,
        metadata,
        { deadline },
        (err, result) => (err ? reject(err) : resolve(result)),
      );
    });
  try {
    const snapshot = await readAdapter(
      unary,
      { id, name },
      process.env.TALON_TIMEZONE || "America/New_York",
      { workOnly: true },
    );
    return snapshot.assignments;
  } finally {
    client.close();
  }
}
