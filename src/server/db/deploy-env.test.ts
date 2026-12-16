import { describe, expect, it } from "vitest";
import { deploySupabaseEnvProblem, LOCAL_STACK_PUBLISHABLE_KEY } from "./deploy-env";

const hosted = {
  url: "https://abcdefghijklmnopqrst.supabase.co",
  key: "sb_publishable_hostedProjectKey_0123456789",
};

describe("deploySupabaseEnvProblem", () => {
  it.each([hosted.url, "https://abcdefghijklmnopqrst.supabase.co/", "https://ABCDEFGHIJKLMNOPQRST.SUPABASE.CO"])(
    "accepts a hosted project address (%s) and publishable key",
    (url) => {
      expect(deploySupabaseEnvProblem({ ...hosted, url })).toBeNull();
    },
  );

  // The 2026-12-16 bug: production was built with the local stack's values from .env.local.
  it("refuses the local stack's plain-http address", () => {
    expect(deploySupabaseEnvProblem({ ...hosted, url: "http://127.0.0.1:55321" })).toMatch(/not an https address/);
  });

  it.each(["https://127.0.0.1:55321", "https://localhost", "https://[::1]:55321", "https://0.0.0.0:55321", "https://127.1.2.3"])(
    "refuses the local address %s",
    (url) => {
      expect(deploySupabaseEnvProblem({ ...hosted, url })).toMatch(/this machine/);
    },
  );

  it.each(["https://localhost.", "https://[::]", "https://192.168.1.10:55321", "https://host.docker.internal", "https://supabase.co.example.com"])(
    "refuses an address that isn't a hosted project (%s)",
    (url) => {
      expect(deploySupabaseEnvProblem({ ...hosted, url })).toMatch(/NEXT_PUBLIC_SUPABASE_URL/);
    },
  );

  it.each([undefined, "", "not a url", "http://abcdefghijklmnopqrst.supabase.co"])(
    "refuses a missing, invalid or plain-http address (%s)",
    (url) => {
      expect(deploySupabaseEnvProblem({ ...hosted, url })).toMatch(/not an https address/);
    },
  );

  it("refuses the local stack's default publishable key", () => {
    expect(deploySupabaseEnvProblem({ ...hosted, key: LOCAL_STACK_PUBLISHABLE_KEY })).toMatch(/local stack/);
  });

  // A NEXT_PUBLIC_ value is sent to every browser: a secret key there would bypass RLS for anyone.
  it("refuses a secret key in the public variable", () => {
    expect(deploySupabaseEnvProblem({ ...hosted, key: "sb_secret_abcdefghijklmnopqrstuvwxyz" })).toMatch(/secret key/);
  });

  it("refuses a legacy JWT key, which may be the service_role secret", () => {
    expect(deploySupabaseEnvProblem({ ...hosted, key: "eyJ-legacy-key" })).toMatch(/legacy JWT/);
  });

  it.each([undefined, "", "some-other-key"])("refuses a missing or non-publishable key (%s)", (key) => {
    expect(deploySupabaseEnvProblem({ ...hosted, key })).toMatch(/not a publishable key/);
  });
});
