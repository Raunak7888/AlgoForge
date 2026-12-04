"use client";
/* One layout for Terms and Privacy: summary cards, the sections, and a sticky contents rail. */
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Time01Icon, Alert02Icon } from "@hugeicons/core-free-icons";
import { Reveal, SpotCard } from "@/components/LandingPage/shared";
import { IconBubble } from "./Section";
import { Toc } from "./Toc";
import type { IconSvgObject } from "@/lib/types";

export interface LegalSection { id: string; title: string; icon: IconSvgObject; body: string }
export interface LegalGlance { title: string; text: string; icon: IconSvgObject }

export function LegalDocument(props: {
  title: string;
  intro: string;
  updated: string;
  note: string;
  glance: LegalGlance[];
  sections: LegalSection[];
  other: { href: string; label: string };
}) {
  const { title, intro, updated, note, glance, sections, other } = props;
  return (
    <>
      <header className="mb-10 max-w-2xl">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-4 text-lg leading-relaxed text-foreground/60">{intro}</p>
        <p className="mt-5 inline-flex items-center gap-2 text-sm text-foreground/50">
          <HugeiconsIcon icon={Time01Icon} size={16} color="currentColor" strokeWidth={1.6} />
          Last updated {updated}
        </p>
      </header>

      <ul className="mb-14 grid gap-4 sm:grid-cols-3">
        {glance.map((g, i) => (
          <li key={g.title}>
            <Reveal delay={i * 0.08} y={14} className="h-full">
              <SpotCard className="h-full">
                <div className="flex h-full flex-col gap-3 p-5">
                  <IconBubble icon={g.icon} />
                  <h2 className="font-semibold tracking-tight">{g.title}</h2>
                  <p className="text-sm leading-relaxed text-foreground/60">{g.text}</p>
                </div>
              </SpotCard>
            </Reveal>
          </li>
        ))}
      </ul>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_200px]">
        <div className="min-w-0 max-w-3xl space-y-5">
          {sections.map((s) => (
            <Reveal key={s.id} y={14}>
              <section id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24 rounded-3xl border border-foreground/10 bg-foreground/[.02] p-6 transition-colors duration-300 hover:border-foreground/20 sm:p-8">
                <div className="mb-3 flex items-center gap-3">
                  <IconBubble icon={s.icon} />
                  <h2 id={`${s.id}-h`} className="text-lg font-semibold tracking-tight sm:text-xl">{s.title}</h2>
                </div>
                <p className="max-w-prose text-[15px] leading-relaxed text-foreground/75">{s.body}</p>
              </section>
            </Reveal>
          ))}

          <Reveal y={10}>
            <p role="note" className="flex items-start gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/[.05] px-4 py-3 text-sm text-foreground/65">
              <span className="mt-0.5 text-amber-300">
                <HugeiconsIcon icon={Alert02Icon} size={16} color="currentColor" strokeWidth={1.8} />
              </span>
              {note}
            </p>
          </Reveal>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 text-sm">
            <Link href={other.href} className="group inline-flex items-center gap-1.5 text-foreground/70 transition-colors hover:text-accent">
              {other.label}
              <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-0.5">→</span>
            </Link>
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="rounded-full border border-foreground/15 px-4 py-1.5 text-foreground/70 transition-colors hover:border-accent/50 hover:text-accent">
              Back to top ↑
            </button>
          </div>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <Toc items={sections.map((s) => ({ id: s.id, label: s.title }))} />
          </div>
        </aside>
      </div>
    </>
  );
}