import type { ReactNode } from "react";

export function MetricCard({
  label,
  value,
  subtext,
  accent = "default",
}: {
  label: string;
  value: ReactNode;
  subtext?: string;
  accent?: "default" | "teal" | "amber" | "sky" | "rose";
  simulatedBadge?: boolean;
}) {
  const accentClass = {
    default: "text-[#0B1120]",
    teal: "text-[#059669]",
    amber: "text-[#EA580C]",
    sky: "text-[#2563EB]",
    rose: "text-[#E11D48]",
  }[accent];

  return (
    <div className="mf-panel mf-panel-interactive p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
        {label}
      </div>
      <div className={`mt-2 font-mono text-[26px] leading-none font-semibold tabular-nums tracking-tight ${accentClass}`}>
        {value}
      </div>
      {subtext ? (
        <div className="mt-2 text-xs text-[#64748B]">{subtext}</div>
      ) : null}
    </div>
  );
}
