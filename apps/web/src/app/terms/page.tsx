import type { Metadata } from "next";
import { Alert02Icon, File01Icon, Shield01Icon, ZapIcon, Delete02Icon, UserIcon } from "@hugeicons/core-free-icons";
import { PageShell } from "@/components/site/PageShell";
import { LegalDocument } from "@/components/site/LegalDocument";

export const metadata: Metadata = { title: "Terms of Use · AlgoForge" };

export default function TermsPage() {
  return (
    <PageShell wide>
      <LegalDocument
        title="Terms of use"
        intro="The plain-language rules for using AlgoForge."
        updated="5 November 2026"
        note="This is a short plain-language draft. Have it reviewed before you rely on it."
        other={{ href: "/privacy", label: "Read the privacy policy" }}
        glance={[
          { title: "No account to visualize", text: "The editor and the visualizer work without signing in.", icon: ZapIcon },
          { title: "Your work stays yours", text: "You own the scripts and code you write.", icon: UserIcon },
          { title: "Delete any time", text: "Remove saved work, or your whole account.", icon: Delete02Icon },
        ]}
        sections={[
          { id: "using-algoforge", title: "Using AlgoForge", icon: ZapIcon, body: "AlgoForge lets you write short scripts and watch data structures change step by step. The editor and the visualizer work without an account. Analysis, the assistant, history, saved work and sharing need you to sign in with Google." },
          { id: "your-content", title: "Your content", icon: File01Icon, body: "You own the scripts and code you write. By saving or sharing something you allow AlgoForge to store it and, if you share it, to show it to people who have the link. You can delete saved work and delete your account at any time." },
          { id: "acceptable-use", title: "Acceptable use", icon: Shield01Icon, body: "Do not abuse the service, try to break or overload it, or use it to attack others. Limits on size and request rate exist to keep it fast for everyone." },
          { id: "no-guarantees", title: "No guarantees", icon: Alert02Icon, body: "The service is provided as it is. AI output can be wrong. Check results before you depend on them." },
        ]}
      />
    </PageShell>
  );
}