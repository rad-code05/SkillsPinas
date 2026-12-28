// Marks an invented place (`is_test`, slice 2.2.7) wherever the admin sees one, so
// test data is told apart at a glance. No hooks: used by server and client components.
export function TestChip({ label }: { label: string }) {
  return (
    <span className="inline-flex flex-none items-center rounded-full border border-[#E8A21A] bg-[#FFF1D6] px-2 py-px align-middle font-heading text-[10px] font-semibold uppercase leading-4 tracking-[.16em] text-ink">
      {label}
    </span>
  );
}
