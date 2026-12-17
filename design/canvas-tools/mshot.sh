#!/usr/bin/env bash
# usage: mshot.sh <m-X.dc.html> <out.png> <device 0..7> [propsJSON] [childStateJSON]
# Screenshots an m-* phone frame with the whole screen unrolled (no inner scroll).
# Device 0 = 360 x 780 ... 7 = 440 x 956 (the list in the frame). Child state: {"Join":{"i":4}}.
set -e
D="$(cd "$(dirname "$0")" && pwd)"
IN="$(realpath "$1")"; OUT="$(realpath -m "$2")"; DEV="$3"; P="${4:-{\}}"; CS="${5:-{\}}"
TMP="$(dirname "$IN")/_prev_$(basename "$OUT" .png | tr -c "A-Za-z0-9\n" "_").dc.html"
trap 'rm -f "$TMP"' EXIT
# The frame must have the inline CSS these patterns unroll; fail loudly if it changed.
for pat in 'height: {{h}}px; border-radius' 'container-type:size' 'flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden'; do
  grep -qF "$pat" "$IN" || { echo "mshot.sh: frame CSS changed, missing: $pat" >&2; exit 1; }
done
sed -e 's#height: {{h}}px; border-radius#min-height: {{h}}px; border-radius#' -e 's#container-type:size#container-type:inline-size#' -e 's#flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden#flex: 1; overflow-x: hidden#' "$IN" > "$TMP"
S=$(node -e 'const c=JSON.parse(process.argv[2]);console.log(JSON.stringify(Object.assign({dev:+process.argv[1]},{__child:c})))' "$DEV" "$CS")
bash "$D/shot.sh" "$TMP" "$OUT" 1000 900 "$P" "$S"
