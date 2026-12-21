import { expect, test } from "bun:test";
import { openMode } from "./live.ts";

const store = (values: Record<string, string> = {}) => ({
  values,
  getItem: (key: string) => values[key] ?? null,
  setItem: (key: string, value: string) => void (values[key] = value),
});
const at = (query: string) => `http://127.0.0.1/${query}`;

test("a first visit opens the linking screen", () => {
  expect(openMode(at(""), store())).toEqual({ mode: "live", begun: false });
  expect(openMode(at(""), undefined)).toEqual({ mode: "live", begun: false });
});

test("mock data stays on once chosen", () => {
  const storage = store();
  expect(openMode(at("?mode=demo"), storage)).toEqual({ mode: "demo", begun: true });
  expect(openMode(at(""), storage)).toEqual({ mode: "demo", begun: true });
});

test("a linked school wins over mock data, saved or asked for", () => {
  const storage = store({ "talon-linked": "1", "talon-mode": "demo" });
  expect(openMode(at(""), storage).mode).toBe("live");
  expect(openMode(at("?mode=demo"), storage).mode).toBe("live");
});

test("someone who has started keeps their own homework", () => {
  expect(openMode(at(""), store({ "talon-mode": "live" }))).toEqual({ mode: "live", begun: true });
});

test("blocked storage still opens what was asked for", () => {
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem() {},
  };
  expect(openMode(at("?mode=demo"), blocked).mode).toBe("demo");
  expect(openMode(at(""), blocked).mode).toBe("live");
});
