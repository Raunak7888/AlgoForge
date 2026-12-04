import type { Metadata } from "next";
import { Database01Icon, Delete02Icon, Settings01Icon, Shield01Icon, UserIcon, ZapIcon } from "@hugeicons/core-free-icons";
import { PageShell } from "@/components/site/PageShell";
import { LegalDocument } from "@/components/site/LegalDocument";

export const metadata: Metadata = { title: "Privacy Policy · AlgoForge" };

export default function PrivacyPage() {
  return (
    <PageShell wide>
      <LegalDocument
        title="Privacy policy"
        intro="What AlgoForge keeps, why, and how you can remove it."
        updated="5 November 2026"
        note="This is a short plain-language draft. Have it reviewed before you rely on it."
        other={{ href: "/terms", label: "Read the terms of use" }}
        glance={[
          { title: "Local by default", text: "Without an account, nothing leaves your browser.", icon: ZapIcon },
          { title: "No ad cookies", text: "Cookies only keep you signed in and protect requests.", icon: Shield01Icon },
          { title: "You are in control", text: "Delete items, end sessions or delete your account in Settings.", icon: Delete02Icon },
        ]}
        sections={[
          { id: "without-an-account", title: "Without an account", icon: Database01Icon, body: "Your script and settings stay in your browser (local storage). Nothing is sent to our servers when you only use the editor and the visualizer." },
          { id: "with-an-account", title: "With an account", icon: UserIcon, body: "When you sign in with Google we receive your name, email address and profile picture. We store what you create: saved visualizations, analyses and chats. We store basic details about your sign-in sessions (time, IP address and browser) so you can see and end them in Settings." },
          { id: "cookies", title: "Cookies", icon: Settings01Icon, body: "We use cookies only to keep you signed in and to protect requests from forgery. We do not use advertising cookies." },
          { id: "your-choices", title: "Your choices", icon: Delete02Icon, body: "You can delete any saved item, sign out of any device, and delete your account in Settings. Deleting your account removes what you created, and shared links stop working." },
        ]}
      />
    </PageShell>
  );
}