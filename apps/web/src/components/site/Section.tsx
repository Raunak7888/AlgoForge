"use client";
/* Shared building blocks for long public pages: a headed section that eases in once, an icon list and a small chip. */
import { motion } from "motion/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";
import { Reveal } from "@/components/LandingPage/shared";
import type { IconSvgObject } from "@/lib/types";

export function IconBubble({ icon, tone = "text-accent", size = 18 }: { icon: IconSvgObject; tone?: string; size?: number }) {
  return (
    <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-foreground/10 bg-foreground/[.04] ${tone}`}>
      <HugeiconsIcon icon={icon} size={size} color="currentColor" strokeWidth={1.6} />
    </span>
  );
}

export function Section({ id, title, icon, first = false, children }: { id: string; title: string; icon: IconSvgObject; first?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`scroll-mt-24 ${first ? "" : "mt-14"}`}>
      <Reveal y={14}>
        <div className="mb-5 flex items-center gap-3">
          <IconBubble icon={icon} />
          <h2 id={id} className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
        </div>
        {children}
      </Reveal>
    </section>
  );
}

export function IconList({ items, icon = Tick02Icon, tone = "text-accent" }: { items: readonly string[]; icon?: IconSvgObject; tone?: string }) {
  return (
    <ul className="max-w-prose space-y-2.5">
      {items.map((item, i) => (
        <motion.li
          key={i}
          initial={{ opacity: 0, x: -8 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: 0.5, delay: Math.min(i, 6) * 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="flex gap-3 rounded-xl border border-foreground/10 bg-foreground/[.02] px-4 py-3 text-[15px] leading-relaxed text-foreground/80"
        >
          <span className={`mt-1 shrink-0 ${tone}`}>
            <HugeiconsIcon icon={icon} size={16} color="currentColor" strokeWidth={2} />
          </span>
          {item}
        </motion.li>
      ))}
    </ul>
  );
}

export function Chip({ children, dot, className = "" }: { children: ReactNode; dot?: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border border-foreground/10 bg-foreground/[.04] px-2.5 py-1 text-xs text-foreground/70 ${className}`}>
      {dot && <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      {children}
    </span>
  );
}

export const DIFFICULTY_DOT = { beginner: "bg-emerald-400", intermediate: "bg-amber-400", advanced: "bg-rose-400" } as const;