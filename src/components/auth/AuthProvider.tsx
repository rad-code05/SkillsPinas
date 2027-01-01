import { ClerkProvider } from "@clerk/nextjs";

// Clerk is loaded only on the pages that sign people in (the admin area), never on
// public pages. `dynamic` gives the browser the session on
// first render.
export function AuthProvider({
  loginPath,
  setupPath,
  children,
}: {
  loginPath: string;
  /** Where a session that still has to set up 2-step is sent (the admin login). */
  setupPath: string;
  children: React.ReactNode;
}) {
  return (
    <ClerkProvider
      dynamic
      // No usage data to Clerk (Data Privacy Act: send only what is needed).
      telemetry={false}
      signInUrl={loginPath}
      taskUrls={{ "setup-mfa": setupPath }}
    >
      {children}
    </ClerkProvider>
  );
}
