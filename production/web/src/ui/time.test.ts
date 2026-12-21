import { describe, expect, test } from "bun:test";
import { localInstant, localValue } from "./time.ts";

describe("sample local clock", () => {
  test("uses Eastern time regardless of the machine timezone", () => {
    expect(localInstant("2026-12-20T14:00")).toBe("2026-12-20T19:00:00.000Z");
    expect(localValue(new Date("2026-12-21T13:00:00Z"))).toBe("2026-12-21T08:00");
    expect(localInstant("2026-07-20T14:00")).toBe("2026-07-20T18:00:00.000Z");
  });
  test("rejects a local time skipped by the spring clock change", () => {
    expect(() => localInstant("2026-03-08T02:30")).toThrow();
  });
});
