#!/bin/sh
# Draws the PNG icons of the installed application (manifest.webmanifest) from their SVG sources
# in assets/icons/, with headless Chrome: no dependency. Run again after changing an SVG.
#   sh scripts/make-icons.sh
set -eu

CHROME=${CHROME:-google-chrome}
DIR=$(cd "$(dirname "$0")/../assets/icons" && pwd)

# draw <svg> <png> <size>
draw() {
  "$CHROME" --headless --disable-gpu --hide-scrollbars --default-background-color=00000000 \
    --window-size="$3,$3" --screenshot="$DIR/$2" "file://$DIR/$1" 2>/dev/null
}

draw icon.svg icon-192.png 192
draw icon.svg icon-512.png 512
draw icon-maskable.svg icon-maskable-512.png 512
