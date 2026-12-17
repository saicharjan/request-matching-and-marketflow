export function SimulatedProxyBadge({
  label = "Simulated Proxy",
}: {
  label?: string;
}) {
  return (
    <span
      title="Generated demonstration estimate — not verified real-world performance or navigation ETA"
      className="inline-flex items-center gap-1.5 rounded border border-[#DFDCD2] bg-[#F6F5F0] px-2 py-0.5 font-mono text-[10px] font-medium text-[#5C6068]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#C2410C]" />
      {label}
    </span>
  );
}
