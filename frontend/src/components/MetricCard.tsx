"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { TiltSurface } from "@/components/TiltSurface";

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
    default: "text-[#141413]",
    teal: "text-[#166534]",
    amber: "text-[#E0441A]",
    sky: "text-[#141413]",
    rose: "text-[#B91C1C]",
  }[accent];

  return (
    <TiltSurface maxTilt={2.5} className="rounded-[6px]">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="mf-panel mf-panel-interactive h-full p-4"
      >
        <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#74716B]">
          {label}
        </div>
        <div
          className={`mt-2 font-mono text-[28px] leading-none font-semibold tabular-nums tracking-tight ${accentClass}`}
        >
          {value}
        </div>
        {subtext ? <div className="mt-2 text-xs text-[#4A4945]">{subtext}</div> : null}
      </motion.div>
    </TiltSurface>
  );
}
