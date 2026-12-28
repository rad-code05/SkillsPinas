import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySender } from "@/server/email/fake";
import {
  canResend,
  canRevoke,
  inviteBarangays,
  inviteCaptain,
  inviteFormData,
  joinUrl,
  listInvites,
  parseInviteForm,
  resendInvite,
  revokeInvite,
  type InviteStore,
} from "./invites";

const BARANGAY_ID = "6f1c3c4e-8a59-4d61-9d3e-1f2a3b4c5d6e";
const INVITE_ID = "0b5d2f8a-1c3e-4a6b-8d9f-0e1a2b3c4d5e";
const SEND_ID = "7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const RESEND_ID = "8d2f3e4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a";
const SDN = "1606700000";
const BUK = "1001300000";
// As the provinces query answers: each province with at most one real city.
const PROVINCES = [
  { psgc_code: SDN, name: "Surigao del Norte", cities: [{ psgc_code: "1606724000" }] },
  { psgc_code: BUK, name: "Bukidnon", cities: [] },
];
const FORM = { fullName: "  Rene   Ancog ", email: " Rene.Ancog@Gmail.com ", barangayId: BARANGAY_ID, language: "tl" };

const RESENT = {
  invite_id: INVITE_ID,
  send_id: RESEND_ID,
  code: "MNPQRSTUVW",
  expires_at: "2026-12-30T03:00:00+00:00",
  full_name: "Rene Ancog",
  email: "rene.ancog@gmail.com",
  language: "ceb",
  barangay_name: "Trinidad",
  city_name: "Surigao City",
};

function store(overrides: Partial<Record<keyof InviteStore, unknown>> = {}) {
  const calls: Record<string, unknown[]> = { create: [], markSent: [], resend: [], revoke: [], list: [] };
  const s: InviteStore = {
    barangay: async () => (overrides.barangay as never) ?? { data: { name: "Trinidad", cities: { name: "Surigao City" } }, error: null },
    create: async (a) => {
      calls.create.push(a);
      return (overrides.create as never) ?? { data: [{ invite_id: INVITE_ID, send_id: SEND_ID, code: "ABCDEFGHJK", expires_at: "2026-12-24T03:00:00+00:00" }], error: null };
    },
    markSent: async (id) => {
      calls.markSent.push(id);
      return (overrides.markSent as never) ?? { error: null };
    },
    pickerRows: async () => (overrides.pickerRows as never) ?? { data: [], error: null },
    provinces: async () => (overrides.provinces as never) ?? { data: PROVINCES, error: null },
    resend: async (id) => {
      calls.resend.push(id);
      return (overrides.resend as never) ?? { data: [RESENT], error: null };
    },
    revoke: async (id) => {
      calls.revoke.push(id);
      return (overrides.revoke as never) ?? { error: null };
    },
    list: async (page) => {
      calls.list.push(page);
      return (overrides.list as never) ?? { data: [], error: null };
    },
  };
  return { s, calls };
}

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errors.mockRestore());

/** Nothing personal in any log line: no name, email or code. */
function expectCleanLogs() {
  const logged = JSON.stringify(errors.mock.calls);
  for (const secret of ["Rene", "rene.ancog", "ABCDEFGHJK"]) expect(logged).not.toContain(secret);
}

describe("parseInviteForm", () => {
  it("trims and lowercases", () => {
    expect(parseInviteForm(FORM)).toEqual({
      ok: true,
      data: { fullName: "Rene Ancog", email: "rene.ancog@gmail.com", barangayId: BARANGAY_ID, language: "tl" },
    });
  });
  it.each([
    [{ ...FORM, fullName: " R " }, "fullName"],
    [{ ...FORM, fullName: "x".repeat(121) }, "fullName"],
    [{ ...FORM, fullName: "Rene\u0000Ancog" }, "fullName"],
    [{ ...FORM, email: "rene@" }, "email"],
    [{ ...FORM, email: `${"a".repeat(250)}@b.co` }, "email"],
    [{ ...FORM, barangayId: "" }, "barangayId"],
    [{ ...FORM, barangayId: "1; drop table" }, "barangayId"],
    [{ ...FORM, language: "fr" }, "language"],
    [{}, "fullName"],
    [{ ...FORM, email: "bad", barangayId: "" }, "email"],
  ])("reports the first bad field for %o", (form, field) => {
    expect(parseInviteForm(form)).toEqual({ ok: false, field });
  });
});

describe("joinUrl", () => {
  it("puts the code after #, so it never reaches a server log", () => {
    expect(joinUrl("https://skillspinas.com", "ceb", "ABCDEFGHJK")).toBe("https://skillspinas.com/ceb/join#code=ABCDEFGHJK");
  });
});

describe("inviteCaptain", () => {
  const baseUrl = "https://skillspinas.com";

  it("creates, emails in the chosen language and marks sent", async () => {
    const { s, calls } = store();
    const email = createMemorySender();
    const result = await inviteCaptain({ store: s, email, baseUrl }, FORM);
    expect(result).toEqual({ kind: "sent", email: "rene.ancog@gmail.com", language: "tl" });
    expect(calls.create).toEqual([{ barangayId: BARANGAY_ID, fullName: "Rene Ancog", email: "rene.ancog@gmail.com", language: "tl" }]);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({ to: "rene.ancog@gmail.com", idempotencyKey: `captain-invite/${SEND_ID}` });
    expect(email.sent[0].text).toContain("https://skillspinas.com/tl/join#code=ABCDEFGHJK");
    expect(email.sent[0].text).toContain("Disyembre");
    expect(calls.markSent).toEqual([SEND_ID]);
    expectCleanLogs();
  });

  it("stops at a bad field without touching the database", async () => {
    const { s, calls } = store();
    expect(await inviteCaptain({ store: s, email: createMemorySender(), baseUrl }, { ...FORM, email: "x" })).toEqual({ kind: "invalid", field: "email" });
    expect(calls.create).toEqual([]);
  });

  it("an unknown barangay is a field error", async () => {
    const { s } = store({ barangay: { data: null, error: null } });
    expect(await inviteCaptain({ store: s, email: createMemorySender(), baseUrl }, FORM)).toEqual({ kind: "invalid", field: "barangayId" });
  });

  it.each([
    [{ code: "P0001", hint: "has_captain" }, { kind: "has-captain", barangay: "Trinidad" }],
    [{ code: "P0001", hint: "open_invite" }, { kind: "open-invite", barangay: "Trinidad" }],
    [{ code: "P0001", hint: "open_application" }, { kind: "open-application", barangay: "Trinidad" }],
    [{ code: "22023", hint: null }, { kind: "invalid", field: "barangayId" }],
    [{ code: "23505", hint: null }, { kind: "open-invite", barangay: "Trinidad" }],
    [{ code: "P0001", hint: "rate_limited" }, { kind: "rate-limited" }],
    [{ code: "42501", hint: null }, { kind: "failed" }],
    [{ code: "23514", hint: null }, { kind: "failed" }],
  ])("maps database error %o", async (error, expected) => {
    const { s } = store({ create: { data: null, error } });
    const email = createMemorySender();
    expect(await inviteCaptain({ store: s, email, baseUrl }, FORM)).toEqual(expected);
    expect(email.sent).toEqual([]);
  });

  it("keeps the invite Not sent when the email fails, and logs only ids and codes", async () => {
    const { s, calls } = store();
    const email = createMemorySender();
    email.fail = "resend:rate_limit_exceeded";
    expect(await inviteCaptain({ store: s, email, baseUrl }, FORM)).toEqual({ kind: "not-sent", email: "rene.ancog@gmail.com" });
    expect(calls.markSent).toEqual([]);
    expect(errors).toHaveBeenCalledWith("admin invites: email failed", { invite: INVITE_ID, code: "resend:rate_limit_exceeded" });
    expectCleanLogs();
  });

  it("still reports sent when only the status write fails (the email did go out)", async () => {
    const { s } = store({ markSent: { error: { code: "22023" } } });
    expect((await inviteCaptain({ store: s, email: createMemorySender(), baseUrl }, FORM)).kind).toBe("sent");
    expect(errors).toHaveBeenCalledWith("admin invites: mark-sent failed", { invite: INVITE_ID, code: "22023" });
  });

  it.each([
    ["the barangay read errs", { barangay: { data: null, error: { code: "PGRST000" } } }],
    ["the barangay row has a strange shape", { barangay: { data: { name: "" }, error: null } }],
    ["create returns a strange shape", { create: { data: [{ invite_id: INVITE_ID, send_id: SEND_ID, code: "bad", expires_at: "x" }], error: null } }],
    ["create returns no send id", { create: { data: [{ invite_id: INVITE_ID, code: "ABCDEFGHJK", expires_at: "x" }], error: null } }],
    ["create returns no row", { create: { data: [], error: null } }],
  ])("fails safely when %s", async (_label, override) => {
    const { s } = store(override);
    expect(await inviteCaptain({ store: s, email: createMemorySender(), baseUrl }, FORM)).toEqual({ kind: "failed" });
    expectCleanLogs();
  });
});

describe("inviteCaptain when the network fails", () => {
  it("fails safely when a call throws", async () => {
    const { s } = store();
    s.barangay = async () => {
      throw new Error("fetch failed");
    };
    expect(await inviteCaptain({ store: s, email: createMemorySender(), baseUrl: "https://skillspinas.com" }, FORM)).toEqual({ kind: "failed" });
    expect(errors).toHaveBeenCalledWith("admin invites: call failed", { step: "barangay", code: "Error" });
  });

  it("keeps the invite Not sent when the email can't be built (bad APP_URL)", async () => {
    const { s, calls } = store();
    const email = createMemorySender();
    expect(await inviteCaptain({ store: s, email, baseUrl: "http://skillspinas.com" }, FORM)).toEqual({ kind: "not-sent", email: "rene.ancog@gmail.com" });
    expect(email.sent).toEqual([]);
    expect(calls.markSent).toEqual([]);
    expect(errors).toHaveBeenCalledWith("admin invites: email render failed", { invite: INVITE_ID, code: "Error" });
    expectCleanLogs();
  });
});

describe("inviteBarangays", () => {
  it("maps rows and adds a folded search text", async () => {
    const { s } = store({
      pickerRows: {
        data: [{ barangay_id: BARANGAY_ID, barangay_name: "Osmeña", city_name: "Surigao City", state: "invite_not_sent", is_test: false }],
        error: null,
      },
    });
    expect(await inviteBarangays(s, "1606700000")).toEqual([
      { id: BARANGAY_ID, name: "Osmeña", city: "Surigao City", state: "invite_not_sent", isTest: false, search: "osmena surigao city" },
    ]);
  });
  it.each([
    [{ data: null, error: { code: "42501" } }],
    [{ data: [{ barangay_id: BARANGAY_ID, barangay_name: "X", city_name: "Y", state: "weird", is_test: false }], error: null }],
    [{ data: [{ barangay_id: BARANGAY_ID, barangay_name: "X", city_name: "Y", state: "no_captain" }], error: null }],
  ])("returns null on %o", async (answer) => {
    const { s } = store({ pickerRows: answer });
    expect(await inviteBarangays(s, "1606700000")).toBeNull();
  });
});

describe("inviteFormData", () => {
  const LIPATA = { barangay_id: BARANGAY_ID, barangay_name: "Lipata", city_name: "Surigao City", state: "no_captain", is_test: false };
  const MASAGANA = { ...LIPATA, barangay_name: "Masagana-Test", city_name: "Bagong Pag-asa-Test", is_test: true };
  function provinceStore(overrides: Partial<Record<keyof InviteStore, unknown>> = {}) {
    const asked: string[] = [];
    const { s } = store(overrides);
    const pickerRows = s.pickerRows;
    s.pickerRows = async (code) => {
      asked.push(code);
      return overrides.pickerRows ? pickerRows(code) : { data: code === BUK ? [MASAGANA] : [LIPATA], error: null };
    };
    return { s, asked };
  }

  it("defaults to the first province with real places, not the first by name", async () => {
    const { s, asked } = provinceStore();
    const data = await inviteFormData(s);
    expect(data?.province).toEqual({ code: SDN, name: "Surigao del Norte" });
    expect(data?.isDefault).toBe(true);
    expect(data?.provinces.map((p) => p.name)).toEqual(["Bukidnon", "Surigao del Norte"]);
    expect(data?.barangays.map((b) => b.name)).toEqual(["Lipata"]);
    expect(asked).toEqual([SDN]);
  });

  it("gives the chosen province's barangays, test places marked", async () => {
    const { s, asked } = provinceStore();
    const data = await inviteFormData(s, BUK);
    expect(data?.province).toEqual({ code: BUK, name: "Bukidnon" });
    expect(data?.isDefault).toBe(false);
    expect(data?.barangays).toEqual([expect.objectContaining({ name: "Masagana-Test", isTest: true })]);
    expect(asked).toEqual([BUK]);
  });

  it.each([["9999999999"], ["abc"], [""], [SDN]])("falls back to the default for %o", async (wanted) => {
    const { s, asked } = provinceStore();
    const data = await inviteFormData(s, wanted);
    expect(data?.province.code).toBe(SDN);
    expect(data?.isDefault).toBe(true);
    expect(asked).toEqual([SDN]);
  });

  it("takes the first by name when no province has real places", async () => {
    const { s } = provinceStore({ provinces: { data: [{ ...PROVINCES[1], name: "Zamboanga" }, { ...PROVINCES[1], psgc_code: "1000000001", name: "Agusan" }], error: null } });
    expect((await inviteFormData(s))?.province.name).toBe("Agusan");
  });

  it.each([
    [{ provinces: { data: null, error: { code: "PGRST000" } } }],
    [{ provinces: { data: [], error: null } }],
    [{ provinces: { data: [{ psgc_code: SDN, name: "Surigao del Norte" }], error: null } }],
    [{ pickerRows: { data: null, error: { code: "42501" } } }],
  ])("returns null on %o", async (override) => {
    const { s } = store(override);
    expect(await inviteFormData(s)).toBeNull();
  });
});

describe("resendInvite", () => {
  const baseUrl = "https://skillspinas.com";

  it("emails the new code in the invite's language with a per-send idempotency key, then marks that send", async () => {
    const { s, calls } = store();
    const email = createMemorySender();
    expect(await resendInvite({ store: s, email, baseUrl }, { inviteId: INVITE_ID })).toEqual({
      kind: "sent",
      email: "rene.ancog@gmail.com",
      language: "ceb",
    });
    expect(calls.resend).toEqual([INVITE_ID]);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({ to: "rene.ancog@gmail.com", idempotencyKey: `captain-invite/${RESEND_ID}` });
    expect(email.sent[0].text).toContain("https://skillspinas.com/ceb/join#code=MNPQRSTUVW");
    expect(email.sent[0].text).toContain("Trinidad");
    expect(calls.markSent).toEqual([RESEND_ID]);
    expectCleanLogs();
  });

  it("stays Not sent when the email fails", async () => {
    const { s, calls } = store();
    const email = createMemorySender();
    email.fail = "resend:application_error";
    expect(await resendInvite({ store: s, email, baseUrl }, { inviteId: INVITE_ID })).toEqual({ kind: "not-sent", email: "rene.ancog@gmail.com" });
    expect(calls.markSent).toEqual([]);
    expectCleanLogs();
  });

  it.each([[{}], [{ inviteId: "" }], [{ inviteId: "1; drop table" }], [{ inviteId: null }]])(
    "refuses a bad invite id %o without touching the database",
    async (form) => {
      const { s, calls } = store();
      expect(await resendInvite({ store: s, email: createMemorySender(), baseUrl }, form)).toEqual({ kind: "invalid" });
      expect(calls.resend).toEqual([]);
    },
  );

  it.each([
    [{ code: "P0001", hint: "not_resendable" }, { kind: "not-resendable" }],
    [{ code: "P0001", hint: "rate_limited" }, { kind: "rate-limited" }],
    [{ code: "P0001", hint: "has_captain" }, { kind: "has-captain" }],
    [{ code: "P0001", hint: "open_invite" }, { kind: "open-invite" }],
    [{ code: "P0001", hint: "open_application" }, { kind: "open-application" }],
    [{ code: "23505", hint: null }, { kind: "open-invite" }],
    [{ code: "22023", hint: null }, { kind: "invalid" }],
    [{ code: "42501", hint: null }, { kind: "failed" }],
  ])("maps database error %o", async (error, expected) => {
    const { s } = store({ resend: { data: null, error } });
    const email = createMemorySender();
    expect(await resendInvite({ store: s, email, baseUrl }, { inviteId: INVITE_ID })).toEqual(expected);
    expect(email.sent).toEqual([]);
  });

  it.each([
    ["no row", { resend: { data: [], error: null } }],
    ["a bad code", { resend: { data: [{ ...RESENT, code: "bad" }], error: null } }],
    ["an unknown language", { resend: { data: [{ ...RESENT, language: "fr" }], error: null } }],
  ])("fails safely on %s", async (_label, override) => {
    const { s } = store(override);
    const email = createMemorySender();
    expect(await resendInvite({ store: s, email, baseUrl }, { inviteId: INVITE_ID })).toEqual({ kind: "failed" });
    expect(email.sent).toEqual([]);
    expectCleanLogs();
  });

  it("fails safely when the call throws", async () => {
    const { s } = store();
    s.resend = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await resendInvite({ store: s, email: createMemorySender(), baseUrl }, { inviteId: INVITE_ID })).toEqual({ kind: "failed" });
    expect(errors).toHaveBeenCalledWith("admin invites: call failed", { step: "resend", code: "TypeError" });
  });
});

describe("revokeInvite", () => {
  it("revokes", async () => {
    const { s, calls } = store();
    expect(await revokeInvite(s, { inviteId: INVITE_ID })).toEqual({ kind: "revoked" });
    expect(calls.revoke).toEqual([INVITE_ID]);
  });
  it("refuses a bad invite id", async () => {
    const { s, calls } = store();
    expect(await revokeInvite(s, { inviteId: "x" })).toEqual({ kind: "invalid" });
    expect(calls.revoke).toEqual([]);
  });
  it.each([
    [{ code: "P0001", hint: "not_revocable" }, { kind: "not-revocable" }],
    [{ code: "22023", hint: null }, { kind: "invalid" }],
    [{ code: "42501", hint: null }, { kind: "failed" }],
  ])("maps database error %o", async (error, expected) => {
    const { s } = store({ revoke: { error } });
    expect(await revokeInvite(s, { inviteId: INVITE_ID })).toEqual(expected);
  });
});

describe("listInvites", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    invite_id: INVITE_ID,
    full_name: "Rene Ancog",
    email: "rene.ancog@gmail.com",
    barangay_name: "Trinidad",
    city_name: "Surigao City",
    is_test: false,
    status: "sent",
    sent_at: "2026-12-14T02:00:00+00:00",
    expires_at: "2026-12-21T02:00:00+00:00",
    total_count: 26,
    ...over,
  });

  it("maps a page and counts the pages (25 per page)", async () => {
    const { s, calls } = store({ list: { data: [row(), row({ invite_id: SEND_ID, status: "not_sent", sent_at: null })], error: null } });
    const result = await listInvites(s, 2);
    expect(calls.list).toEqual([2]);
    expect(result).toMatchObject({ kind: "ok", page: 2, pageCount: 2, total: 26 });
    if (result.kind !== "ok") throw new Error("not ok");
    expect(result.rows[0]).toEqual({
      id: INVITE_ID,
      fullName: "Rene Ancog",
      email: "rene.ancog@gmail.com",
      barangay: "Trinidad",
      city: "Surigao City",
      isTest: false,
      status: "sent",
      sentAt: new Date("2026-12-14T02:00:00Z"),
      expiresAt: new Date("2026-12-21T02:00:00Z"),
    });
    expect(result.rows[1].sentAt).toBeNull();
  });

  it("carries is_test (slice 2.3.0) and refuses rows without it", async () => {
    const test = store({ list: { data: [row({ is_test: true })], error: null } });
    const result = await listInvites(test.s, 1);
    expect(result.kind === "ok" && result.rows[0].isTest).toBe(true);
    const old: Record<string, unknown> = row();
    delete old.is_test;
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await listInvites(store({ list: { data: [old], error: null } }).s, 1)).toEqual({ kind: "failed" });
  });

  it("an empty first page is an empty list, an empty later page is past the end", async () => {
    const { s } = store({ list: { data: [], error: null } });
    expect(await listInvites(s, 1)).toEqual({ kind: "ok", page: 1, pageCount: 1, total: 0, rows: [] });
    expect(await listInvites(s, 3)).toEqual({ kind: "past-end" });
  });

  it.each([
    [{ data: null, error: { code: "42501" } }],
    [{ data: [row({ status: "weird" })], error: null }],
    [{ data: [row({ total_count: "26" })], error: null }],
  ])("fails safely on %o", async (answer) => {
    const { s } = store({ list: answer });
    expect(await listInvites(s, 1)).toEqual({ kind: "failed" });
    expectCleanLogs();
  });
});

describe("canResend and canRevoke", () => {
  it.each([
    ["not_sent", true, true],
    ["sent", true, true],
    ["expired", true, false],
    ["used", false, false],
    ["revoked", false, false],
  ] as const)("%s: resend %s, revoke %s", (status, resend, revoke) => {
    expect(canResend(status)).toBe(resend);
    expect(canRevoke(status)).toBe(revoke);
  });
});
