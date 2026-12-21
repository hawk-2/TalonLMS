import type { Source } from "../../web/src/core/records/index.ts";

/** The caller chooses the matching article title; never send student information in it. */
export async function wikipediaSource(
  assignmentId: string,
  title: string,
  fetchFn: typeof fetch = fetch,
): Promise<Source | undefined> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    prop: "extracts|info",
    inprop: "url",
    explaintext: "1",
    redirects: "1",
    format: "json",
    formatversion: "2",
    titles: title,
  }).toString();
  try {
    const response = await fetchFn(url, {
      headers: { "User-Agent": "Talon learning app (educational source lookup)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return undefined;
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") return undefined;
    const pages = (data as { query?: { pages?: unknown } }).query?.pages;
    if (!Array.isArray(pages) || pages.length !== 1) return undefined;
    const page = pages[0] as Record<string, unknown>;
    if (
      typeof page.extract !== "string" ||
      !page.extract.trim() ||
      typeof page.fullurl !== "string" ||
      !page.fullurl.startsWith("https://en.wikipedia.org/wiki/") ||
      typeof page.title !== "string"
    )
      return undefined;
    return {
      id: `wikipedia:${assignmentId}:${page.title}`,
      assignmentId,
      kind: "wikipedia",
      link: page.fullurl,
      credit: `${page.title}, Wikipedia contributors, CC BY-SA`,
      text: page.extract,
    };
  } catch {
    return undefined;
  }
}
