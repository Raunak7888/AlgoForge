"use client";
/* "On this page": follows the section in view and glides a marker along the rail. */
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { prefersReducedMotion } from "@/lib/reducedMotion";

export interface TocItem { id: string; label: string }

export function Toc({ items, title = "On this page" }: { items: readonly TocItem[]; title?: string }) {
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => e !== null);
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (seen[0]) setActive(seen[0].target.id);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);

  const go = (e: React.MouseEvent, id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
    setActive(id);
  };

  return (
    <nav aria-label={title}>
      <p className="mb-3 text-xs font-medium text-foreground/45">{title}</p>
      <ul className="border-l border-foreground/10">
        {items.map((i) => {
          const on = i.id === active;
          return (
            <li key={i.id} className="relative">
              {on && <motion.span layoutId="toc-bar" transition={{ type: "spring", stiffness: 400, damping: 36 }} className="absolute -left-px inset-y-1 w-0.5 rounded-full bg-accent" />}
              <a
                href={`#${i.id}`}
                onClick={(e) => go(e, i.id)}
                aria-current={on ? "location" : undefined}
                className={`block py-1.5 pl-4 text-sm transition-colors ${on ? "text-foreground" : "text-foreground/50 hover:text-foreground/80"}`}
              >
                {i.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}