"use client";

import { useCallback, useEffect, useRef } from "react";

/** How long a dropdown that applies at once waits after the last change (slice 2.3.0). */
export const APPLY_DELAY_MS = 400;

/**
 * Runs the latest scheduled action once the changes stop for APPLY_DELAY_MS. Arrowing
 * through a closed `<select>` (Windows Chrome) fires one change per key press; this
 * makes that one navigation, not one per key. Cancelled on unmount.
 */
export function useApplyLater() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const schedule = useCallback(
    (run: () => void) => {
      cancel();
      timer.current = setTimeout(() => {
        timer.current = null;
        run();
      }, APPLY_DELAY_MS);
    },
    [cancel],
  );

  useEffect(() => cancel, [cancel]);

  return { schedule, cancel };
}
