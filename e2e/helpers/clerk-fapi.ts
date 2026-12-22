import type { Page } from "@playwright/test";

// Answers from Clerk's Frontend API (FAPI) that a test can't wait for: the browser's
// call is answered here instead of by Clerk (as e2e/admin-session-refresh.spec.ts
// blocks the token refresh). Development instances only (`*.clerk.accounts.dev`).

const SECOND_FACTOR = /\.clerk\.accounts\.dev\/v1\/client\/sign_ins\/[^/]+\/attempt_second_factor/;

/**
 * From now on, Clerk answers a sign-in's 2-step code with "verification_expired",
 * as when the attempt's lifetime ran out (the app reads it as `sessionExpired`).
 * Undo with `page.unrouteAll()`.
 */
export async function expireSecondFactorAttempt(page: Page): Promise<void> {
  await page.route(SECOND_FACTOR, (route) => {
    // The browser calls FAPI from our origin with credentials: the answer must allow both.
    const origin = route.request().headers()["origin"] ?? "http://localhost:3000";
    const cors = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" };
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: { ...cors, "access-control-allow-methods": "POST", "access-control-allow-headers": route.request().headers()["access-control-request-headers"] ?? "*" },
      });
    }
    return route.fulfill({
      status: 422,
      contentType: "application/json",
      headers: cors,
      body: JSON.stringify({
        errors: [{ code: "verification_expired", message: "Verification expired", long_message: "This verification has expired. Start again." }],
      }),
    });
  });
}
