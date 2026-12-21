import type { FlightState } from "../core/flight/index.ts";

export interface ExtensionVisit {
  id: string;
  start: number;
  minutes: number;
  blockId: string;
}

type ExtensionMessage =
  { type: "hello"; version: string } | { type: "visit"; visit: ExtensionVisit };

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const token = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 200;
const integer = (value: unknown): value is number => Number.isSafeInteger(value);
const dateLimit = 8.64e15;

export function extensionMessage(
  event: MessageEvent<unknown>,
  source: Window,
  origin: string,
): ExtensionMessage | null {
  const { data } = event;
  if (
    event.source !== source ||
    event.origin !== origin ||
    !record(data) ||
    data.source !== "talon-extension"
  )
    return null;
  if (data.type === "hello" && token(data.version)) return { type: "hello", version: data.version };
  if (data.type !== "visit" || !record(data.visit)) return null;
  const { id, blockId, start, minutes } = data.visit;
  if (
    !token(id) ||
    !token(blockId) ||
    !integer(start) ||
    Math.abs(start) > dateLimit ||
    !integer(minutes) ||
    minutes < 2 ||
    start + minutes * 60_000 > dateLimit
  )
    return null;
  return { type: "visit", visit: { id, blockId, start, minutes } };
}

export function visitStatus(visit: ExtensionVisit, runner: FlightState | null, now: number) {
  const block = runner?.flight.blocks.find((block) => block.id === visit.blockId);
  const end = visit.start + visit.minutes * 60_000;
  if (!runner || !block || visit.start > now || end > now + 30_000) return "ignore";
  if (
    runner.breaks.some(
      (pause) => visit.start < Date.parse(pause.end) && end > Date.parse(pause.start),
    )
  )
    return "overlap";
  if (
    block.state === "planned" ||
    block.state === "moved" ||
    visit.start < Date.parse(block.start) ||
    visit.start >= Date.parse(block.end) ||
    end > Date.parse(block.end) + 30_000
  )
    return "ignore";
  return "offer";
}

type PageMessage =
  | { type: "block"; block: { id: string; title: string; end: number } | null }
  | { type: "visit-seen"; id: string };

export function postToExtension(message: PageMessage) {
  window.postMessage({ source: "talon-page", ...message }, location.origin);
}
