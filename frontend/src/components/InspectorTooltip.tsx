"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type GuideCtx = {
  enabled: boolean;
  toggle: () => void;
};

const HoverGuideContext = createContext<GuideCtx>({
  enabled: true,
  toggle: () => {},
});

export function HoverGuideProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(true);
  const toggle = useCallback(() => setEnabled((v) => !v), []);
  return (
    <HoverGuideContext.Provider value={{ enabled, toggle }}>
      {children}
    </HoverGuideContext.Provider>
  );
}

export function useHoverGuide() {
  return useContext(HoverGuideContext);
}

export function InspectorTooltip({
  title,
  description,
  meta,
  children,
  className = "inline-flex",
  preferredSide = "top",
}: {
  title: string;
  description: string;
  meta?: string;
  children: ReactNode;
  className?: string;
  preferredSide?: "top" | "bottom";
}) {
  const { enabled } = useHoverGuide();
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ x: number; y: number; side: "top" | "bottom" }>({
    x: 0,
    y: 0,
    side: preferredSide,
  });

  const computePos = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const tooltipW = 264;
    const rawX = r.left + r.width / 2;
    const clampedX = Math.max(tooltipW / 2 + 12, Math.min(vw - tooltipW / 2 - 12, rawX));

    let side: "top" | "bottom" = preferredSide;
    if (preferredSide === "top" && r.top < 118) side = "bottom";
    if (preferredSide === "bottom" && vh - r.bottom < 118) side = "top";

    const y = side === "top" ? r.top - 10 : r.bottom + 10;
    setCoords({ x: clampedX, y, side });
  }, [preferredSide]);

  const show = () => {
    if (!enabled) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      computePos();
      setOpen(true);
    }, 140);
  };

  const hide = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const closeOnScroll = () => setOpen(false);
    window.addEventListener("scroll", closeOnScroll, { passive: true });
    return () => window.removeEventListener("scroll", closeOnScroll);
  }, [open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <span
      ref={anchorRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className={className}
    >
      {children}
      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {open && enabled ? (
                <motion.div
                  role="tooltip"
                  initial={{
                    opacity: 0,
                    y: coords.side === "top" ? 6 : -6,
                    scale: 0.96,
                  }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: coords.side === "top" ? 4 : -4,
                    scale: 0.97,
                  }}
                  transition={{ type: "spring", stiffness: 460, damping: 32 }}
                  style={{
                    position: "fixed",
                    left: coords.x,
                    top: coords.y,
                    transform:
                      coords.side === "top"
                        ? "translate(-50%, -100%)"
                        : "translate(-50%, 0%)",
                    zIndex: 9999,
                  }}
                  className="pointer-events-none w-[264px] rounded-[6px] border border-[#2B2B28] bg-[#141413]/96 px-3.5 py-2.5 text-left text-[#EBE8E1] shadow-[0_14px_34px_-12px_rgba(20,20,19,0.55)] backdrop-blur-md"
                >
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E0441A]" />
                    <span className="font-display text-xs font-bold tracking-tight text-[#F5F3EE]">
                      {title}
                    </span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-[1.45] text-[#CFCAC0]">
                    {description}
                  </p>
                  {meta ? (
                    <div className="mt-2 border-t border-white/10 pt-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#E0441A]">
                      {meta}
                    </div>
                  ) : null}
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}
    </span>
  );
}
