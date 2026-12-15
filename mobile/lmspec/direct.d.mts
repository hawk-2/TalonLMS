import type { Assignment, Announcement } from "../src/data/types";
export type Source = { id: string; name: string };
export type Records = {
  assignments: Assignment[];
  announcements: Announcement[];
};
export function readAdapter(
  unary: (path: string, bytes: Uint8Array) => Promise<Uint8Array>,
  source: Source,
  timezone: string,
): Promise<Records>;
