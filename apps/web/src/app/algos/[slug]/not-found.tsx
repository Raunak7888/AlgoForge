/* R10-MANAGED */
import Link from "next/link";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { PageShell } from "@/components/site/PageShell";
import { IconBubble } from "@/components/site/Section";

export default function AlgorithmNotFound() {
  return (
    <PageShell>
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <IconBubble icon={Search01Icon} />
        <h1 className="text-3xl font-bold tracking-tight">Algorithm not found</h1>
        <p className="max-w-sm text-foreground/60">It may have been removed, or it is not published yet.</p>
        <Link href="/algos" className="mt-2 inline-flex h-11 items-center rounded-full bg-foreground px-6 text-sm font-medium text-background transition-colors hover:bg-accent hover:text-black">
          Browse all algorithms
        </Link>
      </div>
    </PageShell>
  );
}