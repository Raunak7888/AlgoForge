/* R10-MANAGED */
import Link from "next/link";
import { PageShell } from "@/components/site/PageShell";
import { btn } from "@/components/visualizers/shared/styles";

export default function AlgorithmNotFound() {
  return (
    <PageShell>
      <h1 className="mb-2 text-2xl font-bold">Algorithm not found</h1>
      <p className="mb-4 text-foreground/60">It may have been removed, or it is not published.</p>
      <Link href="/algos" className={btn}>Back to the catalog</Link>
    </PageShell>
  );
}
