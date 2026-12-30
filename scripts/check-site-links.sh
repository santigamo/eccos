#!/usr/bin/env bash
# Eccos site link checker — verify every internal href/src/anchor in the generated
# pages under apps/site/dist resolves, and that no page links a route that does
# not exist. Run from the repo root after building the site:
#
#   ./scripts/check-site-links.sh
#
# Pure shell + grep + python3; no dependencies. Exits non-zero on the first
# problem found (safe to gate a deploy on its exit code).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SITE_ROOT="${SITE_ROOT:-$ROOT/apps/site/dist}"
if [[ ! -d "$SITE_ROOT" ]]; then
  echo "site output directory not found: $SITE_ROOT (run bun run check:site first)" >&2
  exit 1
fi
cd "$SITE_ROOT"

fail=0

# Every generated HTML file in dist/ (index, subdirectories, and 404.html).
PAGES=$(find . -type f -name '*.html' | sed 's|^\./||' | sort)
if [[ -z "$PAGES" ]]; then
  echo "no pages found under $SITE_ROOT" >&2
  exit 1
fi

echo "==> checking pages in $SITE_ROOT"
echo "$PAGES"

for page in $PAGES; do
  file="${page#./}"

  # Internal hrefs/srcs that point at the site itself (/, /privacy, assets…).
  # Skip: external http(s), mailto, fragment-only, and query-only hrefs.
  refs="$(
    grep -oE '(href|src)="[^"]+"' "$file" \
      | sed -E 's/^(href|src)="//; s/"$//' \
      | grep '^/' || true
  )"

  for ref in $refs; do
    path="${ref%%#*}"
    path="${path%%\?*}"
    if [[ -z "$path" || "$path" == "/" ]]; then
      continue
    fi

    # /privacy and /privacy/ both resolve to privacy/index.html
    rel="${path#/}"
    rel="${rel%/}"
    if [[ -n "$rel" && ! -e "$rel/index.html" && ! -e "$rel" ]]; then
      echo "  MISSING: $file -> $ref (no $rel or $rel/index.html)" >&2
      fail=1
    fi
  done

  # Same-page anchors: every href="#x" must have a matching id in the page.
  if ! python3 - "$file" <<'PY'
import re, sys
src = open(sys.argv[1], encoding="utf-8").read()
ids = set(re.findall(r'id="([^"]+)"', src))
anchors = [a for a in re.findall(r'href="#([^"]*)"', src) if a]
missing = [a for a in anchors if a not in ids]
if missing:
    print(f"  MISSING ANCHOR: {sys.argv[1]} -> {missing}", file=sys.stderr)
    sys.exit(1)
PY
  then
    fail=1
  fi
done

# Language wiring: every page that has alternates declares the full set
# (es, en, it, pt, x-default; the legal texts, en, es and x-default), each pointing at a page that exists; the page
# itself is one of them, its canonical is its own alternate, <html lang> is its
# language, and every JSON-LD block parses. Every page but the 404 has a sharing
# image and a description a search result shows whole.
if ! python3 - <<'PY'
import glob, html, json, os, re, sys
LANGS = ["es", "en", "it", "pt"]
bad = []
sets = {}

def route(url):
    path = re.sub(r"^https://eccos\.chat", "", url).rstrip("/")
    return path or "/"

def lang_of(path):
    m = re.match(r"^/(en|it|pt)(/|$)", path)
    if re.match(r"^/(terms|privacy)(/|$)", path):
        return "es" if path.endswith("/es") else "en"
    return m.group(1) if m else "es"

for file in glob.glob("**/*.html", recursive=True):
    src = open(file, encoding="utf-8").read()
    for block in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', src, re.S):
        try:
            json.loads(block)
        except ValueError as err:
            bad.append(f"{file}: invalid JSON-LD ({err})")
    if file != "404.html":
        m = re.search(r'<meta name="description" content="([^"]*)"', src)
        length = len(html.unescape(m.group(1))) if m else 0
        if not 50 <= length <= 160:
            bad.append(f"{file}: description has {length} characters, not 50 to 160")
        if not re.search(r'<meta property="og:image" content="https://[^"]+"', src):
            bad.append(f"{file}: no og:image with an absolute URL")
    alts = re.findall(r'<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"', src)
    if not alts:
        continue
    found = dict(alts)
    legal = file.startswith(("terms/", "privacy/"))
    if sorted(found) != sorted((["en", "es"] if legal else LANGS) + ["x-default"]):
        bad.append(f"{file}: hreflang set is {sorted(found)}")
        continue
    if found["x-default"] != found["en" if legal else "es"]:
        bad.append(f"{file}: x-default is not the {'English' if legal else 'Spanish'} page")
    sets[("/" + os.path.dirname(file)).rstrip("/") or "/"] = found
    for lang, url in found.items():
        target = route(url)
        rel = target.lstrip("/")
        if not (os.path.exists(os.path.join(rel, "index.html")) if rel else os.path.exists("index.html")):
            bad.append(f"{file}: hreflang {lang} -> {url} does not exist")
        if lang in LANGS and lang_of(target) != lang:
            bad.append(f"{file}: hreflang {lang} -> {url} is not a {lang} URL")
    path = "/" + os.path.dirname(file) if os.path.dirname(file) else "/"
    page_lang = lang_of(path)
    m = re.search(r'<link rel="canonical" href="([^"]+)"', src)
    if not m or m.group(1) != found[page_lang]:
        bad.append(f"{file}: canonical {m.group(1) if m else None} is not the {page_lang} alternate")
    if not re.search(rf'<html[^>]* lang="{page_lang}"', src):
        bad.append(f"{file}: <html lang> is not {page_lang}")

# Reciprocity: every page an alternate points at declares the same set back.
for page, found in sets.items():
    for lang, url in found.items():
        if sets.get(route(url)) != found:
            bad.append(f"{page}: hreflang {lang} -> {url} does not declare the same set back")

if bad:
    print("\n".join("  " + b for b in bad), file=sys.stderr)
    sys.exit(1)
PY
then
  fail=1
fi

if [[ $fail -ne 0 ]]; then
  echo "" >&2
  echo "Site link check FAILED" >&2
  exit 1
fi

echo "All internal links and anchors resolve."
