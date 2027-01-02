#!/usr/bin/env bash
# Draws the app pages of src/films/Pages.tsx into public/pages/0.webp … ; run again after a change to kit/screens.tsx.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)/pages; mkdir -p public/pages
npx remotion render WawasanPages "$work" --sequence --image-format png ${BROWSER:+--browser-executable="$BROWSER"}
i=0; for page in "$work"/*.png; do ffmpeg -nostdin -v error -y -i "$page" -c:v libwebp -quality 88 "public/pages/$i.webp"; i=$((i + 1)); done
