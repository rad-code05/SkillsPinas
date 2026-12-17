#!/usr/bin/env bash
# usage: shot.sh <in.dc.html> <out.png> <width> <minHeight> [propsJSON] [stateJSON] [containerW]
# Renders with dcpreview.js, then shot.mjs (Playwright + Edge) screenshots the whole page at that width.
# (Edge's own --dump-dom returned nothing on Windows, so the height could not be measured that way; 2026-12-16.)
set -e
IN="$(realpath "$1")"; OUT="$(realpath -m "$2")"; W="$3"; MINH="$4"; P="${5:-{\}}"; S="${6:-{\}}"; FW="${7:-}"
HTML="${OUT%.png}.html"
node "$(dirname "$0")/dcpreview.js" "$IN" "$HTML" "$P" "$S" "$FW" >/dev/null
node "$(cygpath -m "$(dirname "$0")")/shot.mjs" "$(cygpath -m "$HTML")" "$(cygpath -m "$OUT")" "$W" "$MINH"
echo "$OUT"
