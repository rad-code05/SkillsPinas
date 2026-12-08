#!/usr/bin/env bash
# usage: shot.sh <in.dc.html> <out.png> <width> <minHeight> [propsJSON] [stateJSON]
# Renders with dcpreview.js, measures full height, then screenshots at width x max(minHeight, height).
set -e
T="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
IN="$1"; OUT="$2"; W="$3"; MINH="$4"; P="${5:-{\}}"; S="${6:-{\}}"; FW="${7:-}"
HTML="${OUT%.png}.html"
node "$T/dcpreview.js" "$IN" "$HTML" "$P" "$S" "$FW" >/dev/null
URL="file:///$(cygpath -m "$HTML")"
H=$("$EDGE" --headless --disable-gpu --hide-scrollbars --virtual-time-budget=4000 --window-size=$W,$MINH --dump-dom "$URL" 2>/dev/null | grep -o 'name="h" content="[0-9]*"' | grep -o '[0-9]*' | head -1)
[ -z "$H" ] && H=$MINH
[ "$H" -lt "$MINH" ] && H=$MINH
"$EDGE" --headless --disable-gpu --hide-scrollbars --virtual-time-budget=4000 --window-size=$W,$H --screenshot="$(cygpath -w "$OUT")" "$URL" >/dev/null 2>&1
echo "$OUT ${W}x${H}"
