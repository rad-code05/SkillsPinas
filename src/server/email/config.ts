import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { createOutboxSender, createUnconfiguredSender } from "./fake";
import { createResendSender, resendEmails } from "./resend";
import type { EmailSender } from "./types";

type Env = Record<string, string | undefined>;

export type Transport =
  | { kind: "resend"; apiKey: string; from: string }
  | { kind: "outbox"; dir: string }
  | { kind: "unconfigured"; reason: string };

const resendEnv = z.object({
  RESEND_API_KEY: z.string().regex(/^re_\w{8,}$/),
  // "SkillsPinas <invites@skillspinas.com>" or a bare address.
  EMAIL_FROM: z.string().regex(/^([^<>]+<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>|[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)$/),
});

/**
 * Which way email goes (pure, unit-tested). `EMAIL_TRANSPORT=resend` needs
 * RESEND_API_KEY and EMAIL_FROM. Unset on Vercel (previews and production): every
 * send fails (the caller records it as not sent), rather than claim Sent. Previews share the
 * database with production, and an outbox file on a function's disk reaches
 * nobody (decision 2026-12-17). Unset elsewhere (local dev, e2e, CI): the outbox fake.
 */
export function pickTransport(env: Env): Transport {
  const choice = env.EMAIL_TRANSPORT;
  if (choice === "resend") {
    const parsed = resendEnv.safeParse(env);
    return parsed.success
      ? { kind: "resend", apiKey: parsed.data.RESEND_API_KEY, from: parsed.data.EMAIL_FROM }
      : { kind: "unconfigured", reason: "resend settings missing or malformed" };
  }
  if (choice !== undefined && choice !== "" && choice !== "outbox") {
    return { kind: "unconfigured", reason: "unknown EMAIL_TRANSPORT" };
  }
  if ((choice === undefined || choice === "") && (env.VERCEL || env.VERCEL_ENV)) {
    return { kind: "unconfigured", reason: "EMAIL_TRANSPORT not set on Vercel" };
  }
  const dir = env.EMAIL_OUTBOX_DIR || (env.VERCEL ? path.join(os.tmpdir(), "skillspinas-outbox") : path.resolve(".outbox"));
  return { kind: "outbox", dir };
}

let warned = false;

/** The sender for this deployment, from the environment. */
export function emailSender(env: Env = process.env): EmailSender {
  const transport = pickTransport(env);
  switch (transport.kind) {
    case "resend":
      return createResendSender({ from: transport.from, emails: resendEmails(transport.apiKey) });
    case "outbox":
      return createOutboxSender(transport.dir);
    case "unconfigured":
      if (!warned) {
        warned = true;
        console.warn("email: not configured", { reason: transport.reason });
      }
      return createUnconfiguredSender();
  }
}

/**
 * The public address that links in emails point to. Never taken from the request's
 * Host header (that can be forged). APP_URL wins; then Vercel's own variables;
 * then the local server.
 */
export function appBaseUrl(env: Env = process.env): string {
  if (env.APP_URL) return env.APP_URL.replace(/\/+$/, "");
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return `http://localhost:${env.PORT || "3000"}`;
}
