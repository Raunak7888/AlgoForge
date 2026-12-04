"use client";
/* Client bits of the public shell: the nav (active pill glides between links) and a one-time page fade. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import type { ReactNode } from "react";

export function SiteNav() {
  const path = usePathname();
  const onAlgos = path.startsWith("/algos");
  return (
    <nav aria-label="Primary" className="flex items-center gap-1 text-sm">
      <Link
        href="/algos"
        aria-current={onAlgos ? "page" : undefined}
        className={`relative isolate rounded-full px-3.5 py-1.5 transition-colors ${onAlgos ? "text-foreground" : "text-foreground/60 hover:text-foreground"}`}
      >
        {onAlgos && <motion.span layoutId="nav-pill" transition={{ type: "spring", stiffness: 380, damping: 34 }} className="absolute inset-0 -z-10 rounded-full bg-foreground/10" />}
        Algorithms
      </Link>
      <Link
        href="/dashboard"
        className="group ml-2 inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-accent hover:text-black"
      >
        Open app
        <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-0.5">→</span>
      </Link>
    </nav>
  );
}

export function PageFade({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </motion.div>
  );
}