import { SimulatedProxyBadge } from "@/components/SimulatedProxyBadge";

export function MetricCard({
  label,
  value,
  subtext,
  accent = "default",
  simulatedBadge = false,
}: {
  label: string;
  value: string;
  subtext?: string;
  accent?: "default" | "teal" | "amber" | "sky" | "rose";
  simulatedBadge?: boolean;
}) {
  const accentClass = {
    default: "text-[#121316]",
    teal: "text-[#0D7A5F]",
    amber: "text-[#C2410C]",
    sky: "text-[#1D4ED8]",
    rose: "text-[#BE123C]",
  }[accent];

  return (
    <div className="mf-panel mf-panel-interactive p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-medium uppercase tracking-wider text-[#5C6068]">
          {label}
        </div>
        {simulatedBadge ? <SimulatedProxyBadge /> : null}
      </div>
      <div className={`mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight ${accentClass}`}>
        {value}
      </div>
      {subtext ? (
        <div className="mt-1 text-xs text-[#5C6068]">{subtext}</div>
      ) : null}
    </div>
  );
}
