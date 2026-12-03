/* R10-MANAGED: published learning paths. */
import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/site/PageShell";
import { fetchPaths } from "@/lib/server/api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Learning paths · AlgoForge",
  description: "Follow an ordered path of algorithms, each with an interactive step-by-step visualization.",
  alternates: { canonical: "/learn" },
};

export default async function LearnPage() {
  const result = await fetchPaths();
  if (result.kind === "error") throw new Error(`Could not load the learning paths: ${result.message}`);
  const paths = result.kind === "ok" ? result.data.data : [];
  return (
    <PageShell wide>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Learning paths</h1>
      <p className="mb-6 text-foreground/60">An order to learn things in, one algorithm at a time.</p>
      {paths.length === 0 ? (
        <p className="py-10 text-center text-foreground/60">No learning paths yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {paths.map((p) => (
            <li key={p.id}>
              <Link href={`/learn/${encodeURIComponent(p.slug)}`} className="flex h-full flex-col gap-2 rounded-2xl border border-foreground/10 bg-foreground/[.03] p-5 transition hover:border-accent/40">
                <h2 className="text-lg font-semibold">{p.title}</h2>
                <p className="text-sm text-foreground/60">{p.description}</p>
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs text-foreground/50">
                  <span>{p.algorithmCount} {p.algorithmCount === 1 ? "algorithm" : "algorithms"}</span>
                  {p.categories.map((c) => (
                    <span key={c.id}>· {c.label}</span>
                  ))}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
