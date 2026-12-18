import { ClerkProvider } from "@clerk/nextjs";

// Clerk is loaded only on the pages that sign people in (the admin area and the
// captain join),
// never on public pages. `dynamic` gives the browser the session on first render.
export function AuthProvider({ loginPath, children }: { loginPath: string; children: React.ReactNode }) {
  return (
    <ClerkProvider
      dynamic
      // No usage data to Clerk (Data Privacy Act: send only what is needed).
      telemetry={false}
      signInUrl={loginPath}
      // A session that still has to set up 2-step comes back to our own screen.
      taskUrls={{ "setup-mfa": loginPath }}
    >
      {children}
    </ClerkProvider>
  );
}
