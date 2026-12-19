export function SimulatedProxyBadge({
  label = "Simulated Proxy",
}: {
  label?: string;
}) {
  return (
    <span
      title="Synthetic demonstration proxy, not live commercial telemetry."
      className="inline-flex items-center gap-1.5 rounded-full border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#4A4945]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#E0441A]" />
      {label}
    </span>
  );
}
