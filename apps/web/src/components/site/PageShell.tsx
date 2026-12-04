import Link from "next/link";
import type { ReactNode } from "react";
import AlgoForgeLogo from "@/components/Logo";
import { LandingStyles, ScrollProgress } from "@/components/LandingPage/shared";
import { PageFade, SiteNav } from "./SiteClient";

const FOOT = [
  { title: "Explore", links: [{ label: "Algorithms", href: "/algos" }, { label: "Open the visualizer", href: "/dashboard" }] },
  { title: "Legal", links: [{ label: "Terms of use", href: "/terms" }, { label: "Privacy policy", href: "/privacy" }] },
];

/** The frame for public pages: blurred sticky header, a faint grid that fades out, a reading-progress line and a quiet footer. */
export function PageShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="relative min-h-dvh bg-background text-foreground">
      <LandingStyles />
      <ScrollProgress />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[560px] overflow-hidden">
        <div className="absolute inset-0 text-foreground opacity-[0.06] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_70%_100%_at_50%_0%,#000_25%,transparent_75%)]" />
        <div className="absolute left-1/2 top-[-260px] h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-accent/[.07] blur-[130px]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-foreground/10 bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <Link href="/" className="flex items-center transition-opacity hover:opacity-80" aria-label="AlgoForge home">
            <AlgoForgeLogo size={19} />
            <span className="font-chango text-lg tracking-tight">
              lgo<span className="text-accent">Forge</span>
            </span>
          </Link>
          <SiteNav />
        </div>
      </header>

      <main id="main-content" className={`relative z-10 mx-auto px-5 py-12 sm:py-16 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>
        <PageFade>{children}</PageFade>
      </main>

      <footer className="relative z-10 border-t border-foreground/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-10 sm:flex-row sm:justify-between">
          <div className="max-w-xs">
            <p className="font-chango text-lg tracking-tight">
              lgo<span className="text-accent">Forge</span>
            </p>
            <p className="mt-2 text-sm text-foreground/50">Step through data structures one operation at a time.</p>
          </div>
          <div className="flex gap-14">
            {FOOT.map((g) => (
              <nav key={g.title} aria-label={g.title}>
                <h2 className="mb-3 text-xs font-medium text-foreground/45">{g.title}</h2>
                <ul className="space-y-2">
                  {g.links.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="text-sm text-foreground/65 transition-colors hover:text-accent">{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}