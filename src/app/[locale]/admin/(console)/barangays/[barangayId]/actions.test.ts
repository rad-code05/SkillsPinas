import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivateResult } from "@/server/admin/activate";

// The wrapper's own rules (2.3.2 review): the role check first, which answers refresh the
// page, and the answer counter that doesn't trust what the browser sends back.
const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireRole: vi.fn(),
  currentUserDb: vi.fn(),
  activateApplication: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/server/auth", () => ({ requireRole: mocks.requireRole, currentUserDb: mocks.currentUserDb }));
vi.mock("@/server/email/config", () => ({ emailSender: () => ({}), appBaseUrl: () => "https://example.test" }));
vi.mock("@/server/admin/activate", () => ({
  activateApplication: mocks.activateApplication,
  supabaseActivateStore: () => ({}),
}));

const { activateAction } = await import("./actions");

function form(): FormData {
  const data = new FormData();
  data.set("applicationId", "aaaaaaaa-0000-4000-8000-00000000000a");
  data.set("dilgConfirmed", "on");
  data.set("dilgDate", "2026-12-28");
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireRole.mockResolvedValue({ id: "admin" });
  mocks.currentUserDb.mockResolvedValue({});
});

describe("activateAction", () => {
  it("checks the admin role before anything else", async () => {
    mocks.requireRole.mockRejectedValue(new Error("redirected"));
    await expect(activateAction({ seq: 0, result: null }, form())).rejects.toThrow("redirected");
    expect(mocks.requireRole).toHaveBeenCalledWith("admin");
    expect(mocks.activateApplication).not.toHaveBeenCalled();
  });

  it.each<[ActivateResult, boolean]>([
    [{ kind: "activated", emailed: true }, true],
    [{ kind: "wrong-state" }, true],
    [{ kind: "captain-taken" }, true],
    [{ kind: "bad-date" }, false],
    [{ kind: "invalid", field: "dilgDate" }, false],
    [{ kind: "not-found" }, false],
    [{ kind: "failed" }, false],
  ])("%o refreshes the page: %s", async (result, refreshes) => {
    mocks.activateApplication.mockResolvedValue(result);
    expect(await activateAction({ seq: 4, result: null }, form())).toEqual({ seq: 5, result });
    expect(mocks.refresh).toHaveBeenCalledTimes(refreshes ? 1 : 0);
  });

  it("passes the form's three fields to the service", async () => {
    mocks.activateApplication.mockResolvedValue({ kind: "failed" });
    await activateAction({ seq: 0, result: null }, form());
    expect(mocks.activateApplication.mock.calls[0][1]).toEqual({
      applicationId: "aaaaaaaa-0000-4000-8000-00000000000a",
      dilgConfirmed: "on",
      dilgDate: "2026-12-28",
    });
  });

  it("answers failed without a database client", async () => {
    mocks.currentUserDb.mockResolvedValue(null);
    expect(await activateAction({ seq: 0, result: null }, form())).toEqual({ seq: 1, result: { kind: "failed" } });
    expect(mocks.activateApplication).not.toHaveBeenCalled();
  });

  it("starts the counter again when the browser sends back something odd", async () => {
    mocks.activateApplication.mockResolvedValue({ kind: "failed" });
    for (const previous of [null, {}, { seq: "7" }, { seq: Number.MAX_VALUE }, { seq: 1.5 }]) {
      // @ts-expect-error -- the browser can send anything back
      expect((await activateAction(previous, form())).seq).toBe(1);
    }
  });
});
