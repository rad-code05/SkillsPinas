// npm run admin:create -- --email <email> --name "<name>" [--role helpdesk] [--production]
//
// Creates an admin (story 1.3). Asks for the password without showing it; nothing
// secret is printed. Reads CLERK_SECRET_KEY, NEXT_PUBLIC_SUPABASE_URL and
// SUPABASE_SECRET_KEY from the environment (values set in the shell win over
// .env.local). Steps: docs/setup/accounts.md → "Create the admin accounts".

import { parseArgs } from "node:util";
import {
  BootstrapError,
  checkClerkInstance,
  clerkAdminPort,
  createAdmin,
  dbAdminPort,
  STAFF_ROLES,
  type StaffRole,
} from "../src/server/auth/admin-bootstrap.ts";

function isStaffRole(role: string | undefined): role is StaffRole {
  return (STAFF_ROLES as readonly (string | undefined)[]).includes(role);
}

async function promptHidden(question: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    // Piped input (e.g. CI): the first line is the password.
    let text = "";
    for await (const chunk of stdin) text += chunk;
    return text.split(/\r?\n/)[0] ?? "";
  }
  process.stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve) => {
    let typed = "";
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(typed);
          return;
        }
        if (char === "\u0003") process.exit(130); // Ctrl+C
        typed = char === "\u007f" || char === "\b" ? typed.slice(0, -1) : typed + char;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      // Slice P.2.0: a helpdesk member before the admin's invite exists (P.2.1).
      role: { type: "string", default: "admin" },
      production: { type: "boolean", default: false },
    },
  });
  if (!values.email || !values.name) {
    throw new BootstrapError('Usage: npm run admin:create -- --email <email> --name "<name>" [--role helpdesk] [--production]');
  }
  if (!isStaffRole(values.role)) {
    throw new BootstrapError(`--role must be one of: ${STAFF_ROLES.join(", ")}.`);
  }

  const instance = checkClerkInstance(process.env.CLERK_SECRET_KEY, values.production);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseSecret = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !supabaseSecret) {
    throw new BootstrapError("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY for the database to write to.");
  }
  console.log(`Clerk instance: ${instance}. Database: ${new URL(supabaseUrl).host}.`);

  const password = await promptHidden("Password (15+ characters, not shown): ");
  const again = await promptHidden("Type it again: ");
  if (password !== again) throw new BootstrapError("The two passwords don't match. Nothing was changed.");

  const result = await createAdmin(
    { email: values.email, name: values.name, password, role: values.role },
    { clerk: clerkAdminPort(process.env.CLERK_SECRET_KEY!), db: dbAdminPort(supabaseUrl, supabaseSecret) },
  );
  console.log(`${values.role === "admin" ? "Admin" : "Helpdesk member"} created (our user id ${result.userId}). On first sign-in they set up their authenticator app.`);
}

main().catch((error: unknown) => {
  // Our own messages only: library errors can echo request details.
  console.error(error instanceof BootstrapError ? error.message : "Failed: unexpected error (no details printed).");
  process.exit(1);
});
