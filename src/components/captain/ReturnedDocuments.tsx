"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { JoinDocuments } from "@/components/auth/JoinDocuments";
import type { ProofKind } from "@/lib/proof-files";
import type { DocumentState } from "@/server/join/application";
import { finishDocumentUpload, sendApplication, startDocumentUpload } from "@/app/[locale]/join/actions";

// A returned application's documents on My application (slice 2.3.3, canvas
// CaptainStatus "Upload the named documents again"): the join's own rows and
// "Send again for checking", with the same server actions. Once sent, the page is
// read again and shows "Sent for checking".

export function ReturnedDocuments({
  barangay,
  documents,
  named,
  signInHref,
}: {
  barangay: string;
  documents: readonly DocumentState[];
  named: readonly ProofKind[];
  signInHref: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Leaving mid-upload loses the file: the browser asks first (as on the join).
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  return (
    <JoinDocuments
      barangay={barangay}
      initial={documents}
      named={named}
      startUpload={startDocumentUpload}
      finishUpload={finishDocumentUpload}
      sendApplication={sendApplication}
      onSent={() => router.refresh()}
      signInHref={signInHref}
      onBusyChange={setBusy}
    />
  );
}
