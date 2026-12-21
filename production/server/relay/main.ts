// Runs the sign-in relay. RELAY_ORIGINS lists the sites that may use it, separated by commas.
import { startRelay } from "./relay.ts";

const origins = (process.env.RELAY_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
if (!origins.length) throw new Error("Set RELAY_ORIGINS to the sites that may use this relay.");
const relay = startRelay({ port: Number(process.env.PORT) || 8080, hostname: "0.0.0.0", origins });
console.log(`Relay listening on port ${relay.port}`);
