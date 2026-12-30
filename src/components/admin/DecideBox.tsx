"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ActivateForm } from "./ActivateForm";
import { ReturnForm } from "./ReturnForm";

// Canvas AdminBarangays, the decide box (slices 2.3.2–2.3.3): the DILG tick with
// "Activate barangay" and "Return with reasons"; the second opens the reason panel in
// its place, and Cancel brings Activate back. The page keeps this box in the same place
// (keyed by the application) after a decision, so the chosen form's answer stays on
// screen once the page has refreshed to the new state.
export function DecideBox({
  applicationId,
  canDecide,
  min,
  max,
}: {
  applicationId: string;
  /** Awaiting check. */
  canDecide: boolean;
  /** The DILG date field's range, YYYY-MM-DD. */
  min: string;
  max: string;
}) {
  const t = useTranslations("AdminApplication.returnForm");
  const [mode, setMode] = useState<"activate" | "return">("activate");
  const [cancelled, setCancelled] = useState(false);

  if (mode === "return") {
    return (
      <ReturnForm
        applicationId={applicationId}
        canReturn={canDecide}
        onCancel={() => {
          setMode("activate");
          setCancelled(true);
        }}
      />
    );
  }
  return (
    <ActivateForm
      applicationId={applicationId}
      canActivate={canDecide}
      min={min}
      max={max}
      onReturn={() => setMode("return")}
      returnLabel={t("open")}
      focusReturn={cancelled}
    />
  );
}
