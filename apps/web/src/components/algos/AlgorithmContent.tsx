/* R10-MANAGED: the lesson content of an algorithm, as small server-safe sections. Optional content that is empty renders nothing.
 * Markdown goes through the existing Markdown component: React elements only, safe links, no raw HTML. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { AlgorithmContent } from "@algoforge/contracts";
import { Markdown } from "@/components/DashBoard/Markdown";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="mb-3 text-xl font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function AlgorithmOverview({ text }: { text: string }) {
  return (
    <Section id="overview" title="Overview">
      <p className="max-w-prose leading-relaxed text-foreground/80">{text}</p>
    </Section>
  );
}

export function AlgorithmExplanation({ markdown }: { markdown: string }) {
  return (
    <Section id="how-it-works" title="How it works">
      <div className="max-w-prose text-[15px] leading-relaxed text-foreground/80">
        <Markdown source={markdown} />
      </div>
    </Section>
  );
}

export function AlgorithmPseudocode({ text }: { text: string }) {
  return (
    <Section id="pseudocode" title="Pseudocode">
      <pre tabIndex={0} aria-label="Pseudocode" className="overflow-x-auto whitespace-pre rounded-2xl border border-foreground/10 p-4 font-mono text-[12.5px] leading-6">
        <code>{text}</code>
      </pre>
    </Section>
  );
}

function BulletSection({ id, title, items }: { id: string; title: string; items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <Section id={id} title={title}>
      <ul className="max-w-prose list-disc space-y-1.5 pl-5 text-foreground/80">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </Section>
  );
}

export const AlgorithmUseCases = ({ items }: { items: readonly string[] }) => <BulletSection id="use-cases" title="Use cases" items={items} />;
export const AlgorithmPitfalls = ({ items }: { items: readonly string[] }) => <BulletSection id="pitfalls" title="Common pitfalls" items={items} />;

export function AlgorithmVariants({ variants }: { variants: AlgorithmContent["variants"] }) {
  if (variants.length === 0) return null;
  return (
    <Section id="variants" title="Variants">
      <dl className="max-w-prose space-y-3">
        {variants.map((v) => (
          <div key={v.name}>
            <dt className="font-medium">{v.name}</dt>
            <dd className="text-foreground/70">{v.note}</dd>
          </div>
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
    <Section id={id} title={title}>
      <ul className="flex flex-wrap gap-2">
        {visible.map((slug) => (
          <li key={slug}>
            <Link href={`/algos/${encodeURIComponent(slug)}`} className="inline-block rounded-full border border-foreground/15 px-3 py-1 text-sm hover:border-accent/50 hover:text-foreground">
              {known.get(slug)}
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
