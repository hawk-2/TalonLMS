import { createTalon } from "./service.mjs";
import { readWork } from "./adapters.mjs";
import { providerFromEnv } from "./ai.mjs";

const accounts = JSON.parse(process.env.TALON_ACCOUNTS ?? "[]");
const provider = providerFromEnv(process.env);
const origins = (
  process.env.TALON_ORIGINS ??
  "http://localhost:5173,http://127.0.0.1:5173,http://tauri.localhost,tauri://localhost,https://tauri.localhost,http://localhost:8081"
).split(",");
createTalon({ accounts, provider, read: readWork, origins }).listen(
  8790,
  "127.0.0.1",
  () => console.log("Talon listening on 127.0.0.1:8790"),
);
