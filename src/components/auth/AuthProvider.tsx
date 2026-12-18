import { ClerkProvider } from "@clerk/nextjs";

// Clerk is loaded only on the pages that sign people in (the admin area and the
// captain join), never on public pages. `dynamic` gives the browser the session on
// first render.
export function AuthProvider({
  loginPath,
  setupPath,
  children,
}: {
  loginPath: string;
  /**
   * Where a session that still has to set up 2-step is sent (the admin login).
   * Left out on the join: it sets up 2-step on its own screens, and with a task URL
   * Clerk navigates there instead of calling the join's `navigate` (docs/gotchas.md).
   */
  setupPath?: string;
  children: React.ReactNode;
}) {
  return (
    <ClerkProvider
      dynamic
      // No usage data to Clerk (Data Privacy Act: send only what is needed).
      telemetry={false}
      signInUrl={loginPath}
      taskUrls={setupPath ? { "setup-mfa": setupPath } : undefined}
    >
      {children}
    </ClerkProvider>
  );
}
