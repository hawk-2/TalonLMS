import type { Source, Records } from "./direct.mjs";
export function readBrowser(
  source: Source,
  endpoint: string,
  token?: string,
): Promise<Records>;
