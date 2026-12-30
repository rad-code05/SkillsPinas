import { describe, expect, it, vi } from "vitest";
import type { Applicant, SessionState } from "@/server/auth/service";
import type { ApplicationView } from "./application";
import { applicantDestination, joinStart } from "./join-start";

const applicant = (status: Applicant["applicationStatus"]): Applicant => ({ id: "u-1", displayName: "Elmer", roles: [], applicationStatus: status });
const view = (status: ApplicationView["status"]): ApplicationView => ({
  status,
  barangay: "Lipata",
  city: "Surigao City",
  submittedAt: null,
  decidedAt: null,
  documents: [{ kind: "id", state: "missing" }],
  lastReturn: null,
});

function deps(state: SessionState, who: Applicant | null, app: ApplicationView | null = view("unfinished"), captain = false) {
  return {
    sessionState: async () => state,
    applicant: vi.fn(async () => who),
    isCaptain: vi.fn(async () => captain),
    readApplication: vi.fn(async () => app),
  };
}

describe("joinStart", () => {
  it("starts a visitor at the invite code, without asking who they are", async () => {
    const d = deps("none", null);
    await expect(joinStart(d)).resolves.toEqual({ kind: "visitor" });
    expect(d.applicant).not.toHaveBeenCalled();
  });

  it.each(["pending", "unverified"] as const)("sends a %s session to finish setting up its sign-in", async (state) => {
    await expect(joinStart(deps(state, applicant("unfinished")))).resolves.toEqual({ kind: "finish-setup" });
  });

  it("takes an unfinished applicant to the documents with their states", async () => {
    const d = deps("verified", applicant("unfinished"));
    await expect(joinStart(d)).resolves.toEqual({ kind: "documents", application: view("unfinished") });
    expect(d.readApplication).toHaveBeenCalledWith("u-1");
  });

  it("sends a returned applicant to My application (slice 2.3.3)", async () => {
    const d = deps("verified", applicant("returned"));
    await expect(joinStart(d)).resolves.toEqual({ kind: "returned" });
    expect(d.readApplication).not.toHaveBeenCalled();
    // Returned between the two reads (the admin acted meanwhile).
    await expect(joinStart(deps("verified", applicant("unfinished"), view("returned")))).resolves.toEqual({ kind: "returned" });
  });

  it.each(["awaiting_check", "rejected"] as const)("shows a %s application as sent", async (status) => {
    const d = deps("verified", applicant(status));
    await expect(joinStart(d)).resolves.toEqual({ kind: "sent" });
    expect(d.readApplication).not.toHaveBeenCalled();
  });

  it("shows sent when the application was sent in another tab between the reads", async () => {
    await expect(joinStart(deps("verified", applicant("unfinished"), view("awaiting_check")))).resolves.toEqual({ kind: "sent" });
  });

  it("tells someone else signed in (an admin) that it's another account", async () => {
    await expect(joinStart(deps("verified", null))).resolves.toEqual({ kind: "other-account" });
    await expect(joinStart(deps("verified", applicant("unfinished"), null))).resolves.toEqual({ kind: "other-account" });
  });

  it("sends an activated captain to My application (slice 2.3.2)", async () => {
    await expect(joinStart(deps("verified", null, null, true))).resolves.toEqual({ kind: "captain" });
  });

  it("doesn't ask about a captain when the applicant is found", async () => {
    const d = deps("verified", applicant("awaiting_check"));
    await joinStart(d);
    expect(d.isCaptain).not.toHaveBeenCalled();
  });

  it("lets a read error through (the page shows its error)", async () => {
    const d = deps("verified", applicant("unfinished"));
    d.readApplication.mockRejectedValueOnce(new Error("application read failed (500)"));
    await expect(joinStart(d)).rejects.toThrow("application read failed");
  });
});

describe("applicantDestination", () => {
  it("sends an unfinished applicant to the join and the others to My application", async () => {
    await expect(applicantDestination(deps("verified", applicant("unfinished")))).resolves.toEqual({ kind: "go", path: "/join" });
    await expect(applicantDestination(deps("verified", applicant("awaiting_check")))).resolves.toEqual({ kind: "go", path: "/captain/application" });
    await expect(applicantDestination(deps("verified", applicant("returned")))).resolves.toEqual({ kind: "go", path: "/captain/application" });
  });

  it("sends an activated captain to My application (slice 2.3.2)", async () => {
    await expect(applicantDestination(deps("verified", null, null, true))).resolves.toEqual({ kind: "go", path: "/captain/application" });
  });

  it("asks a session without a second factor to sign in again", async () => {
    await expect(applicantDestination(deps("unverified", applicant("unfinished")))).resolves.toEqual({ kind: "sign-in-again" });
    await expect(applicantDestination(deps("pending", null))).resolves.toEqual({ kind: "sign-in-again" });
  });

  it("refuses a verified account that isn't an applicant, and reports a missing session", async () => {
    await expect(applicantDestination(deps("verified", null))).resolves.toEqual({ kind: "refused" });
    await expect(applicantDestination(deps("none", null))).resolves.toEqual({ kind: "signed-out" });
  });
});
