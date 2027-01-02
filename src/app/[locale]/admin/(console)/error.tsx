"use client";

import { StaffError } from "@/components/admin/StaffError";

// A console page threw: the canvas error card in the visitor's language.
export default function ConsoleError({ retry }: { error: unknown; retry: () => void }) {
  return <StaffError texts="AdminError" retry={retry} />;
}
