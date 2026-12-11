import { describe, expect, it } from "vitest";
import { afterPassword } from "./after-password";

const f = (...strategies: string[]) => strategies.map((strategy) => ({ strategy }));

describe("afterPassword", () => {
  it("asks for the emailed code on a new device", () => {
    expect(afterPassword("needs_client_trust", f("email_code"))).toBe("email");
  });
  it("fails generically when a new device can't get an emailed code", () => {
    expect(afterPassword("needs_client_trust", f("phone_code"))).toBe("generic");
  });
  it("finishes a complete sign-in", () => {
    expect(afterPassword("complete", [])).toBe("finish");
  });
  it("asks for the authenticator code", () => {
    expect(afterPassword("needs_second_factor", f("totp"))).toBe("totp");
  });
  it("uses the authenticator even when SMS is also offered", () => {
    expect(afterPassword("needs_second_factor", f("phone_code", "totp", "backup_code"))).toBe("totp");
  });
  it("refuses an account whose only second factor is SMS", () => {
    expect(afterPassword("needs_second_factor", f("phone_code"))).toBe("notAllowed");
  });
  it("refuses an account with only backup codes", () => {
    expect(afterPassword("needs_second_factor", f("backup_code"))).toBe("notAllowed");
  });
  it("fails generically on any other status", () => {
    expect(afterPassword("needs_identifier", f("totp"))).toBe("generic");
    expect(afterPassword(null, [])).toBe("generic");
  });
});
