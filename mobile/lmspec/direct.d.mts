import type { Assignment, Announcement, Material } from '../src/data/types';
export type Source = { id: string; name: string; instance?: string };
export type Records = {
  assignments: Assignment[];
  announcements: Announcement[];
  materials: Material[];
};
export function readAdapter(
  unary: (path: string, bytes: Uint8Array) => Promise<Uint8Array>,
  source: Source,
  timezone: string,
): Promise<Records>;
export function authorization(
  id: string,
  credential: string,
  instance?: string,
  fixture?: boolean,
): string;
