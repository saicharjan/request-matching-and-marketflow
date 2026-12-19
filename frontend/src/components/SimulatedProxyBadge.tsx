export function SimulatedProxyBadge({
  label = "Simulated Proxy",
}: {
  label?: string;
}) {
  return (
    <span
      title="Synthetic demonstration proxy, not live commercial telemetry."
      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#94A3B8]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
      {label}
    </span>
  );
}
