#!/bin/bash
# Renders a contact sheet of every model: front three-quarter views on top,
# the game's high rear view below. Needs Blender and ffmpeg.
# Usage: scripts/models-sheet.sh <out.png>
set -euo pipefail
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
FFMPEG=${FFMPEG:-ffmpeg}
OUT=${1:-models-sheet.png}
TMP=$(mktemp -d)
"$BLENDER" --background --factory-startup --python "$(dirname "$0")/../blender/build_models.py" -- --sheet "$TMP" > "$TMP/blender.log" 2>&1 || { tail -20 "$TMP/blender.log"; exit 1; }
NAMES=(pip ninja bat knight bear brute gus zaplynx frostmane echo coin brick tower cannon)
row() {
  local view=$1 from=$2 to=$3 args=() n=0
  for name in "${NAMES[@]:$from:$((to - from))}"; do args+=(-i "$TMP/$name-$view.png"); n=$((n + 1)); done
  "$FFMPEG" -y -loglevel error "${args[@]}" -filter_complex "hstack=inputs=$n" -frames:v 1 -update 1 "$TMP/row-$view-$from.png"
}
row front 0 7; row front 7 14; row game 0 7; row game 7 14
"$FFMPEG" -y -loglevel error -i "$TMP/row-front-0.png" -i "$TMP/row-front-7.png" -i "$TMP/row-game-0.png" -i "$TMP/row-game-7.png" \
  -filter_complex "vstack=inputs=4" -frames:v 1 -update 1 "$OUT"
rm -rf "$TMP"
echo "wrote $OUT"
