import { describe, expect, it } from "vitest";
import { afterSetup } from "./after-setup";

describe("afterSetup", () => {
  it("goes on to the console when a second factor was verified (e.g. Device Trust's emailed code)", () => {
    expect(afterSetup([0, 0])).toBe("console");
    expect(afterSetup([3, 2])).toBe("console");
  });

  it("asks to log in again when no second factor was verified (setup on a trusted device)", () => {
    expect(afterSetup([0, -1])).toBe("signInAgain");
  });

  it("asks to log in again when Clerk gives no age at all", () => {
    expect(afterSetup(null)).toBe("signInAgain");
    expect(afterSetup(undefined)).toBe("signInAgain");
    expect(afterSetup([0, Number.NaN])).toBe("signInAgain");
  });
});
