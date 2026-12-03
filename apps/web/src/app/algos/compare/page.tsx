/* R10-MANAGED: /algos/compare?a=<slug>&b=<slug>. Two independent embedded players and a table of the real values.
 * Not indexed (there would be endless combinations). The picker is a plain GET form, so it works without JavaScript. */
import type { Metadata } from "next";
import Link from "next/link";
import type { AlgorithmDetailResponse } from "@algoforge/contracts";
import { PageShell } from "@/components/site/PageShell";
import { LazyEmbeddedPlayer } from "@/components/algos/LazyEmbeddedPlayer";
import { btn, btnPrimary, inputCls } from "@/components/visualizers/shared/styles";
import { comparisonRows, parseCompareParams } from "@/lib/compare";
import { fetchAlgorithm, fetchAllPublished, type Fetched } from "@/lib/server/api";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Compare algorithms · AlgoForge",
  description: "Compare two algorithms side by side: complexity and a step-by-step visualization of each.",
  alternates: { canonical: "/algos/compare" },
  robots: { index: false, follow: true },
};

function unavailable(slug: string, r: Fetched<AlgorithmDetailResponse>): string | null {
  if (r.kind === "ok") return null;
  return r.kind === "notfound" ? `"${slug}" was not found, or it is not published.` : `"${slug}" could not be loaded right now. Try again in a moment.`;
}

export default async function ComparePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const parsed = parseCompareParams({ a: raw.a, b: raw.b });
  const published = await fetchAllPublished();

  let problem: string | null = parsed.ok || parsed.reason === "none" ? null : parsed.message;
  let pair: [AlgorithmDetailResponse, AlgorithmDetailResponse] | null = null;
  if (parsed.ok) {
    const [ra, rb] = await Promise.all([fetchAlgorithm(parsed.a), fetchAlgorithm(parsed.b)]);
    problem = unavailable(parsed.a, ra) ?? unavailable(parsed.b, rb);
    if (ra.kind === "ok" && rb.kind === "ok") pair = [ra.data, rb.data];
  }
  const selected = { a: parsed.a ?? "", b: parsed.b ?? "" };

  return (
    <PageShell wide>
      <Link href="/algos" className="mb-4 inline-block text-sm text-foreground/60 hover:text-foreground">← All algorithms</Link>
      <h1 className="mb-2 text-3xl font-bold tracking-tight">Compare algorithms</h1>

      <form method="get" action="/algos/compare" className="mb-6 flex flex-wrap items-end gap-3">
        {(["a", "b"] as const).map((name) => (
          <div key={name} className="flex flex-col gap-1">
            <label htmlFor={`cmp-${name}`} className="text-xs text-foreground/60">{name === "a" ? "First algorithm" : "Second algorithm"}</label>
            <select id={`cmp-${name}`} name={name} defaultValue={selected[name]} className={`${inputCls} w-56`}>
              <option value="">Choose…</option>
              {published.map((x) => (
                <option key={x.slug} value={x.slug}>{x.name}</option>
              ))}
            </select>
          </div>
        ))}
        <button type="submit" className={btnPrimary}>Compare</button>
      </form>

      {problem && (
        <p role="alert" className="mb-6 rounded-2xl border border-foreground/10 p-4 text-sm text-foreground/80">{problem}</p>
      )}

      {pair && (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            {pair.map((a) => (
              <section key={a.slug} aria-labelledby={`cmp-h-${a.slug}`} className="min-w-0">
                <h2 id={`cmp-h-${a.slug}`} className="mb-1 text-xl font-semibold">{a.name}</h2>
                <p className="mb-3 text-sm text-foreground/60">{a.description}</p>
                <LazyEmbeddedPlayer script={a.script} title={a.name} forge={null} />
                <Link href={`/algos/${encodeURIComponent(a.slug)}`} className={`${btn} mt-3 inline-flex`}>Open {a.name}</Link>
              </section>
            ))}
          </div>

          <section aria-labelledby="cmp-table" className="mt-10">
            <h2 id="cmp-table" className="mb-3 text-xl font-semibold tracking-tight">Side by side</h2>
            <div className="overflow-x-auto rounded-2xl border border-foreground/10">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <caption className="sr-only">Complexity and details of {pair[0].name} and {pair[1].name}</caption>
                <thead>
                  <tr className="border-b border-foreground/10">
                    <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Property</span></th>
                    <th scope="col" className="px-4 py-3 font-medium">{pair[0].name}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{pair[1].name}</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows(pair[0], pair[1]).map((row) => (
                    <tr key={row.label} className="border-b border-foreground/10 last:border-0">
                      <th scope="row" className="px-4 py-3 font-normal text-foreground/60">{row.label}</th>
                      <td className="px-4 py-3 font-mono">{row.a}</td>
                      <td className="px-4 py-3 font-mono">{row.b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </PageShell>
  );
}
