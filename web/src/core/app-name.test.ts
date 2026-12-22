import { expect, test } from "bun:test";
import { appName } from "./app-name.ts";

test("uses the product name", () => {
  expect(appName).toBe("Talon");
});
