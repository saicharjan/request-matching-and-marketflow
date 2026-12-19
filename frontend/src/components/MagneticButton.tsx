"use client";

import Link from "next/link";
import { useRef, type PointerEvent, type ReactNode } from "react";

function ArrowUpRight({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.5 11.5 11.5 4.5M6 4.5h5.5V10"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MagneticButton({
  href,
  children,
  variant = "primary",
  className = "",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost" | "light";
  className?: string;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);

  const place = (e: PointerEvent<HTMLAnchorElement>) => {
    const el = ref.current;
    const fill = fillRef.current;
    if (!el || !fill) return;
    const r = el.getBoundingClientRect();
    fill.style.left = `${e.clientX - r.left}px`;
    fill.style.top = `${e.clientY - r.top}px`;
  };

  const onMove = (e: PointerEvent<HTMLAnchorElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = ((e.clientX - (r.left + r.width / 2)) * 0.18).toFixed(1);
    const dy = ((e.clientY - (r.top + r.height / 2)) * 0.28).toFixed(1);
    el.style.setProperty("--tx", `${dx}px`);
    el.style.setProperty("--ty", `${dy}px`);
  };

  const baseStyles =
    variant === "primary"
      ? "bg-[#141413] text-[#F5F3EE] border border-[#141413] hover:text-white hover:border-[#E0441A]"
      : variant === "light"
      ? "bg-[#EBE8E1] text-[#141413] border border-[#EBE8E1] hover:text-white hover:border-[#E0441A]"
      : "bg-transparent text-[#141413] border border-[#141413]/40 hover:text-white hover:border-[#E0441A]";

  return (
    <Link
      ref={ref}
      href={href}
      onPointerEnter={(e) => {
        place(e);
        if (ref.current) ref.current.dataset.hover = "";
      }}
      onPointerMove={onMove}
      onPointerLeave={(e) => {
        place(e);
        if (ref.current) {
          delete ref.current.dataset.hover;
          ref.current.style.setProperty("--tx", "0px");
          ref.current.style.setProperty("--ty", "0px");
        }
      }}
      className={`mf-mag group relative isolate inline-flex items-center gap-3 overflow-hidden rounded-full px-6 py-3 text-sm font-semibold tracking-[-0.01em] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-[#E0441A] ${baseStyles} ${className}`}
    >
      <span
        ref={fillRef}
        aria-hidden="true"
        className="mf-mag-fill pointer-events-none absolute -z-10 aspect-square w-[280%] rounded-full bg-[#E0441A]"
      />
      <span>{children}</span>
      <span
        aria-hidden="true"
        className="relative grid size-[16px] place-items-center overflow-hidden"
      >
        <ArrowUpRight className="mf-arrow-a absolute size-[15px]" />
        <ArrowUpRight className="mf-arrow-b absolute size-[15px]" />
      </span>
    </Link>
  );
}
