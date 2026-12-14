import { describe, expect, it } from "vitest";
import { recoverTabFrom } from "./recover-tab";

describe("recoverTabFrom", () => {
  it("opens the authenticator tab only for its exact name", () => {
    expect(recoverTabFrom("authenticator")).toBe("authenticator");
  });

  it("falls back to the password tab for anything else", () => {
    for (const value of [undefined, "", "password", "Authenticator", ["authenticator"], "https://evil.example"]) {
      expect(recoverTabFrom(value)).toBe("password");
    }
  });
});
