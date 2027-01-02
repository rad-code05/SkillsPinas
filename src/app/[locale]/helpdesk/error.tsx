"use client";

import { StaffError } from "@/components/admin/StaffError";

// A helpdesk page threw (e.g. requireRole() couldn't look the member up): the same
// error card as the console, with the helpdesk's texts.
export default function HelpdeskError({ retry }: { error: unknown; retry: () => void }) {
  return <StaffError texts="HelpdeskHome" retry={retry} />;
}
