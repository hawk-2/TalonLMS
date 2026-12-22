import { describe, expect, test } from "bun:test";
import { LAYERS, litWindows } from "./city.ts";
import { mixHex, skyAt, starPaths, veilFor, wrapMinute } from "./sky.ts";

describe("sky", () => {
  test("is bright at noon and dark with stars at midnight", () => {
    const noon = skyAt(12 * 60);
    expect(noon.night).toBe(0);
    expect(noon.sun).not.toBeNull();
    expect(noon.moon).toBeNull();
    const midnight = skyAt(0);
    expect(midnight.night).toBe(1);
    expect(midnight.sun).toBeNull();
    expect(midnight.moon).not.toBeNull();
  });
  test("stars come in over the ninety minutes after sunset", () => {
    expect(skyAt(16 * 60 + 30).night).toBe(0);
    expect(skyAt(16 * 60 + 75).night).toBeCloseTo(0.5, 5);
    expect(skyAt(18 * 60).night).toBe(1);
  });
  test("folds any minute into one day", () => {
    expect(wrapMinute(-1)).toBe(1439);
    expect(wrapMinute(1440)).toBe(0);
    expect(skyAt(1500)).toEqual(skyAt(60));
  });
  test("a veil is only needed when the sky is bright behind the text", () => {
    expect(veilFor(0)).toBe(0);
    expect(veilFor(12 * 60)).toBeGreaterThan(0);
    expect(veilFor(12 * 60)).toBeLessThanOrEqual(1);
  });
  test("mixHex blends and leaves non-hex input alone", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("rgb(0,0,0)", "#ffffff", 0.5)).toBe("rgb(0,0,0)");
  });
  test("star paths are stable", () => {
    expect(starPaths()).toEqual(starPaths());
    expect(starPaths(100, 100, 10)[0].length + starPaths(100, 100, 10)[1].length).toBeGreaterThan(
      0,
    );
  });
});

describe("city", () => {
  test("windows are dark by day and lit in the evening", () => {
    const far = LAYERS[0]!;
    expect(litWindows(far.buildings, 12 * 60, 1).every((d) => d === "")).toBe(true);
    expect(litWindows(far.buildings, 21 * 60, 1).some((d) => d !== "")).toBe(true);
  });
});
