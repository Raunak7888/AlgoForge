"use client";
/* R10-MANAGED: the player (canvas, engine, sandbox code) is loaded only when it is about to scroll into view. */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { EmbeddedPlayerProps } from "./EmbeddedPlayer";

const Placeholder = () => <div aria-busy aria-label="Loading visualization" className="h-[420px] animate-pulse rounded-2xl bg-foreground/5" />;

const Player = dynamic(() => import("./EmbeddedPlayer").then((m) => m.EmbeddedPlayer), { ssr: false, loading: Placeholder });

export function LazyEmbeddedPlayer(props: EmbeddedPlayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      const id = setTimeout(() => setVisible(true), 0);
      return () => clearTimeout(id);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return <div ref={ref}>{visible ? <Player {...props} /> : <Placeholder />}</div>;
}
