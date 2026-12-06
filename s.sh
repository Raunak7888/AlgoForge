python - <<'PY'
import pathlib, sys

path = pathlib.Path("apps/web/src/app/algos/[slug]/page.tsx")
s = path.read_text(encoding="utf-8", newline="")

old = "<OpenInVisualizer slug={a.slug} script={a.script} forge={forge} />"
new = "<OpenInVisualizer slug={a.slug} script={a.script} codes={a.displayCodes} forge={forge} />"

if s.count(old) != 1:
    sys.exit("anchor not found exactly once")

path.write_text(s.replace(old, new), encoding="utf-8", newline="")
print("patched", path)
PY