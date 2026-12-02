#!/usr/bin/env bash
# collect-r8b.sh: read-only supplement for R8. Writes only r8-code-dump-2.txt.
set -Eeuo pipefail
OUT="r8-code-dump-2.txt"
for m in package.json pnpm-workspace.yaml apps/api/package.json packages/db/prisma/schema.prisma; do
  [ -e "$m" ] || { echo "run from the AlgoForge repo root (missing $m)" >&2; exit 1; }
done
[ -e "$OUT" ] && mv -- "$OUT" "$OUT.bak-$(date +%Y%m%d-%H%M%S)"
ALL="$(git ls-files -co --exclude-standard | sort -u)"
MISSING=()
{
  echo "# R8 supplement $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "===== SECTION: @google/genai types ====="
  D=""
  for c in apps/api/node_modules/@google/genai; do [ -d "$c" ] && D="$c"; done
  T="$D/dist/genai.d.ts"
  if [ -f "$T" ]; then
    grep -E '"version"' "$D/package.json"
    echo "--- generateContentStream ---"
    grep -n -B6 -A3 'generateContentStream' "$T" | head -n 80 || true
    echo "--- countTokens docs ---"
    grep -n -B14 -A2 'countTokens(params' "$T" | head -n 60 || true
    echo "--- CountTokensConfig ---"
    grep -n -A30 -E '(interface|class) CountTokensConfig' "$T" | head -n 50 || true
    echo "--- CountTokensResponse ---"
    grep -n -A14 -E 'class CountTokensResponse' "$T" | head -n 24 || true
    echo "--- GenerateContentResponseUsageMetadata ---"
    grep -n -A45 -E '(interface|class) GenerateContentResponseUsageMetadata' "$T" | head -n 60 || true
    echo "--- GenerateContentResponse (text, usageMetadata, candidates) ---"
    grep -n -E 'get text\(\)|usageMetadata\?:|class GenerateContentResponse ' "$T" | head -n 20 || true
    echo "--- abortSignal docs ---"
    grep -n -B10 'abortSignal?: AbortSignal;' "$T" | head -n 60 || true
  else
    echo "(genai.d.ts not found at $T)"
  fi
  echo; echo "===== SECTION: FILES ====="
  for f in packages/contracts/src/visualizations.ts packages/contracts/src/smoke.test.ts \
           apps/web/src/lib/workspace/analysis-actions.ts apps/web/src/lib/query/index.ts \
           apps/api/src/services/share.service.ts apps/api/src/services/public-share.service.ts \
           apps/api/src/services/forge-generate.service.ts apps/api/src/services/forge-generate.service.test.ts \
           apps/api/src/services/visualization-generate.service.ts apps/api/src/services/visualization-generate.service.test.ts \
           apps/api/src/routes/openapi.ts; do
    if printf '%s\n' "$ALL" | grep -qxF "$f"; then
      echo; echo "===== FILE: $f ($(wc -l < "$f" | tr -d ' ') lines) ====="
      head -c 200000 "$f"; echo; echo "===== END FILE: $f ====="
    else
      MISSING+=("$f")
    fi
  done
  # any test that checks routes.ts against the Express routers
  for f in $(printf '%s\n' "$ALL" | grep -E '\.test\.ts$' | grep -E '^(apps/api|packages/contracts)/' ); do
    if grep -qE "toExpressPath|from \"\./routes\"|routes\b.*express" "$f" 2>/dev/null; then
      echo; echo "===== FILE: $f ====="; head -c 100000 "$f"; echo; echo "===== END FILE: $f ====="
    fi
  done
  echo; echo "===== SECTION: MISSING (${#MISSING[@]}) ====="
  [ "${#MISSING[@]}" -eq 0 ] && echo "(none)" || printf '%s\n' "${MISSING[@]}"
} > "$OUT"
echo "wrote $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes); missing: ${#MISSING[@]}"