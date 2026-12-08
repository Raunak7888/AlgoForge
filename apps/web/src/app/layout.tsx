import type { Metadata } from "next";
import "./globals.css";
import {
    JetBrains_Mono,
    Playfair_Display,
    Chango,
    Inter,
} from "next/font/google";
import { Toaster } from "sonner";
import { cn } from "@/lib/utils";
import MotionProvider from "@/components/MotionProvider";
import { QueryProvider } from "@/lib/query/QueryProvider";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { SITE_URL } from "@/lib/siteUrl";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });


const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

const playfair = Playfair_Display({
    subsets: ["latin"],
    variable: "--font-playfair",
});

const chango = Chango({
    subsets: ["latin"],
    weight: "400", // Chango only has one weight
    variable: "--font-chango",
});

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: "AlgoForge — Visualize Data Structures Step by Step",
    description:
        "Write a short script and watch arrays, stacks, queues, linked lists, trees, hash maps and graphs change one operation at a time.",
    keywords: ["algorithms", "DSA", "data structures", "visualization"],
    openGraph: {
        title: "AlgoForge",
        description: "See your data structures run, one step at a time.",
        type: "website",
    },
    icons: {
        icon: "/Algoforgelogo.png",
    },
};

// All font variables live on <html>, so :root can reference them.
const fontVars = [inter, mono, playfair, chango].map((f) => f.variable).join(" ");

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" className={cn("dark", "font-sans", fontVars)}>
            <head>
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link
                    rel="preconnect"
                    href="https://fonts.gstatic.com"
                    crossOrigin="anonymous"
                />
            </head>
            <body className="bg-background text-white antialiased">
                <MotionProvider>
                    <QueryProvider>
                        <AuthProvider>{children}</AuthProvider>
                    </QueryProvider>
                </MotionProvider>
                <Toaster
                    position="bottom-right"
                    theme="dark"
                    richColors
                    closeButton
                />
            </body>
        </html>
    );
}

// R10-MANAGED: metadataBase for canonical URLs.