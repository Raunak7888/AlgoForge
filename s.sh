OUT=ui-dump.txt; : > "$OUT"

dump() {
  for f in "$@"; do
    if [ -f "$f" ]; then
      printf '\n\n=============== FILE: %s ===============\n' "$f" >> "$OUT"
      cat "$f" >> "$OUT"
    else
      echo "MISSING: $f" >&2
    fi
  done
}

W=apps/web/src

# 1. The three pages
dump $W/app/algos/page.tsx \
     "$W/app/algos/[slug]/page.tsx" \
     "$W/app/algos/[slug]/not-found.tsx" \
     $W/app/terms/page.tsx \
     $W/app/privacy/page.tsx

# 2. Shared shell / layout / global styles
dump $W/components/site/PageShell.tsx \
     $W/app/layout.tsx \
     $W/app/globals.css \
     apps/web/tailwind.config.ts \
     apps/web/components.json \
     apps/web/postcss.config.mjs \
     apps/web/package.json

# 3. Algos components
dump $W/components/algos/AlgorithmActions.tsx \
     $W/components/algos/AlgorithmCatalog.tsx \
     $W/components/algos/AlgorithmContent.tsx \
     $W/components/algos/ComplexityCharts.tsx \
     $W/components/algos/ComplexityChartsInner.tsx \
     $W/components/algos/EmbeddedPlayer.tsx \
     $W/components/algos/LazyEmbeddedPlayer.tsx

# 4. Design-language references (so the new UI matches the landing page)
dump $W/components/LandingPage/Navbar.tsx \
     $W/components/LandingPage/Footer.tsx \
     $W/components/LandingPage/shared.tsx \
     $W/components/LandingPage/Hero.tsx \
     $W/components/LandingPage/FinalCTA.tsx \
     $W/components/Logo.tsx \
     $W/components/MotionProvider.tsx \
     $W/components/SmoothScroll.tsx

# 5. UI primitives
dump $W/components/ui/button.tsx \
     $W/components/ui/ButtonAnimated.tsx \
     $W/components/ui/comet-card.tsx \
     $W/components/ui/interactive-hover-button.tsx \
     $W/components/ui/resizable-navbar.tsx \
     $W/components/ui/StatusChip.tsx \
     $W/components/ui/tooltip.tsx \
     $W/components/ui/scroll-area.tsx

# 6. Lib / data helpers used by these pages
dump $W/lib/site.ts \
     $W/lib/siteUrl.ts \
     $W/lib/seo.ts \
     $W/lib/fonts.ts \
     $W/lib/utils.ts \
     $W/lib/server/api.ts \
     $W/lib/algos/complexity.ts \
     $W/lib/types.ts \
     $W/lib/reducedMotion.ts \
     $W/hooks/useIsMobile.ts

# 7. Data shape for algorithm content
dump packages/contracts/src/algorithms.ts

echo "Done -> $OUT ($(wc -l < "$OUT") lines, $(du -h "$OUT" | cut -f1))"