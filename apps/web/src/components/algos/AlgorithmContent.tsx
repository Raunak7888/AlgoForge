/* R10-MANAGED: the lesson content of an algorithm, as small server-safe sections. Optional content that is empty renders nothing.
 * Markdown goes through the existing Markdown component: React elements only, safe links, no raw HTML. */
import Link from "next/link";
import { Alert02Icon, BookOpen01Icon, CodeIcon, Idea01Icon, Layers01Icon, Link01Icon, ZapIcon } from "@hugeicons/core-free-icons";
import type { AlgorithmContent } from "@algoforge/contracts";
import { Markdown } from "@/components/DashBoard/Markdown";
import { SpotCard } from "@/components/LandingPage/shared";
import { IconList, Section } from "@/components/site/Section";
import { CodeBlock } from "./AlgorithmActions";

export function AlgorithmOverview({ text }: { text: string }) {
  return (
    <Section id="overview" title="Overview" icon={BookOpen01Icon}>
      <p className="max-w-prose text-lg leading-relaxed text-foreground/75">{text}</p>
    </Section>
  );
}

export function AlgorithmExplanation({ markdown }: { markdown: string }) {
  return (
    <Section id="how-it-works" title="How it works" icon={Idea01Icon}>
      <div className="max-w-prose text-[15px] leading-relaxed text-foreground/80">
        <Markdown source={markdown} />
      </div>
    </Section>
  );
}

export function AlgorithmPseudocode({ text }: { text: string }) {
  return (
    <Section id="pseudocode" title="Pseudocode" icon={CodeIcon}>
      <CodeBlock code={text} label="Pseudocode" title="pseudocode" />
    </Section>
  );
}

export function AlgorithmUseCases({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <Section id="use-cases" title="Use cases" icon={ZapIcon}>
      <IconList items={items} />
    </Section>
  );
}

export function AlgorithmPitfalls({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <Section id="pitfalls" title="Common pitfalls" icon={Alert02Icon}>
      <IconList items={items} icon={Alert02Icon} tone="text-amber-300" />
    </Section>
  );
}

export function AlgorithmVariants({ variants }: { variants: AlgorithmContent["variants"] }) {
  if (variants.length === 0) return null;
  return (
    <Section id="variants" title="Variants" icon={Layers01Icon}>
      <dl className="grid gap-4 sm:grid-cols-2">
        {variants.map((v) => (
          <SpotCard key={v.name} className="h-full">
            <div className="p-5">
              <dt className="font-semibold tracking-tight">{v.name}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-foreground/65">{v.note}</dd>
            </div>
          </SpotCard>
        ))}
      </dl>
    </Section>
  );
}

/** Links to other algorithms. Only slugs that are really published (present in `known`) become links: no broken links. */
export function AlgorithmLinks({ id, title, slugs, known }: { id: string; title: string; slugs: readonly string[]; known: ReadonlyMap<string, string> }) {
  const visible = slugs.filter((s) => known.has(s));
  if (visible.length === 0) return null;
  return (
    <Section id={id} title={title} icon={Link01Icon}>
      <ul className="flex flex-wrap gap-2.5">
        {visible.map((slug) => (
          <li key={slug}>
            <Link href={`/algos/${encodeURIComponent(slug)}`} className="group inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-foreground/[.03] px-4 py-2 text-sm transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:text-foreground">
              {known.get(slug)}
              <span aria-hidden className="text-foreground/40 transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-accent">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}