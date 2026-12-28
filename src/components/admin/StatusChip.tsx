import type { BarangayStatus } from "@/lib/barangay-status";

// The barangay status chips of the canvas AdminBarangays artboard (slice 2.3.0):
// 24 px pills, 11 px text. "Invited" isn't drawn on the canvas (it shows such rows as
// "Not activated" with "Invite sent" beside them): mist, to stand apart from both
// "Not activated" and "Awaiting check". Semibold, not the canvas's 700: Inter is
// loaded at 400/500/600 only. No hooks: used by server components.
const STYLE: Record<BarangayStatus, string> = {
  not_invited: "border-field bg-field text-muted",
  invited: "border-mist bg-mist text-night",
  awaiting_check: "border-[#FFF1D6] bg-[#FFF1D6] text-night",
  returned: "border-error bg-surface text-error",
  activated: "border-night bg-surface text-night",
};

export function StatusChip({ status, label }: { status: BarangayStatus; label: string }) {
  return (
    <span
      className={`inline-flex h-6 flex-none items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] font-semibold ${STYLE[status]}`}
    >
      {label}
    </span>
  );
}
