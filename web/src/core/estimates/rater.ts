import type { Rater, Rating } from "./formula.ts";

/** A rater reached over HTTP. The request function is passed in, so nothing here touches the network itself. */
export function httpRater(send: typeof fetch, url: string): Rater {
  return async (input) => {
    try {
      const response = await send(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return null;
      const data: unknown = await response.json();
      // Unchecked here. `talonEstimate` reads it again against the assignment.
      if (typeof data !== "object" || data === null || (data as { ok?: unknown }).ok !== true)
        return null;
      return (data as { rating: Rating | null }).rating ?? null;
    } catch {
      return null;
    }
  };
}
