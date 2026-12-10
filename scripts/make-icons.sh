#!/usr/bin/env bash
# Regenerates every icon from build/icon.svg.
# Needs rsvg-convert (librsvg) and ImageMagick.
set -euo pipefail
cd "$(dirname "$0")/.."

svg=build/icon.svg
mkdir -p build/icons src/assets

for size in 16 24 32 48 64 128 256 512; do
  rsvg-convert -w "$size" -h "$size" "$svg" -o "build/icons/${size}x${size}.png"
done

cp build/icons/512x512.png build/icon.png
cp build/icons/256x256.png src/assets/icon.png

if command -v magick >/dev/null 2>&1; then IM=magick; else IM=convert; fi
"$IM" build/icons/16x16.png build/icons/24x24.png build/icons/32x32.png \
      build/icons/48x48.png build/icons/64x64.png build/icons/128x128.png \
      build/icons/256x256.png build/icon.ico

echo "Icons written to build/ and src/assets/"
