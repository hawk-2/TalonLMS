import { expect, test } from "bun:test";
import { openMode } from "./live.ts";

const store = (values: Record<string, string> = {}) => ({
  values,
  getItem: (key: string) => values[key] ?? null,
  setItem: (key: string, value: string) => void (values[key] = value),
});
const at = (query: string) => `http://127.0.0.1/${query}`;

test("a first visit opens the linking screen", () => {
  expect(openMode(at(""), store(), store())).toEqual({ mode: "live", begun: false });
  expect(openMode(at(""), undefined, undefined)).toEqual({ mode: "live", begun: false });
});

test("mock data stays on in the tab that turned it on, and nowhere else", () => {
  const storage = store();
  const tab = store();
  expect(openMode(at("?mode=demo"), storage, tab)).toEqual({ mode: "demo", begun: true });
  expect(openMode(at(""), storage, tab)).toEqual({ mode: "demo", begun: true });
  expect(openMode(at(""), storage, store())).toEqual({ mode: "live", begun: false });
});

test("a choice of mock data saved by an earlier version is ignored", () => {
  const storage = store({ "talon-mode": "demo" });
  expect(openMode(at(""), storage, store())).toEqual({ mode: "live", begun: false });
});

test("a linked school wins over mock data, saved or asked for", () => {
  const storage = store({ "talon-linked": "1" });
  const tab = store({ "talon-mode": "demo" });
  expect(openMode(at(""), storage, tab).mode).toBe("live");
  expect(openMode(at("?mode=demo"), storage, tab).mode).toBe("live");
});

test("someone who has started keeps their own homework", () => {
  expect(openMode(at(""), store({ "talon-mode": "live" }), store())).toEqual({
    mode: "live",
    begun: true,
  });
});

test("blocked storage still opens what was asked for", () => {
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem() {},
  };
  expect(openMode(at("?mode=demo"), blocked, blocked).mode).toBe("demo");
  expect(openMode(at(""), blocked, blocked).mode).toBe("live");
});
