#!/usr/bin/env bash
# Files to share, from the renders in out/: same loudness for every film (about -16 LUFS, peaks under -4 dB) and a size a phone can send.
# Usage: scripts/deliver.sh launch walkthrough showcase
set -euo pipefail
cd "$(dirname "$0")/../out"
for film in "$@"; do
  loud=$(ffmpeg -hide_banner -i "wawasan-$film.mp4" -af ebur128 -vn -f null - 2>&1 | awk '/^ +I:/ {print $2}' | tail -1)
  ffmpeg -v error -y -i "wawasan-$film.mp4" -vf "scale=in_range=pc:out_range=tv,format=yuv420p" -c:v libx264 -preset medium -crf 23 -maxrate 9M -bufsize 18M \
    -af "volume=$(awk "BEGIN {print -16 - ($loud)}")dB,alimiter=limit=0.58:level=false" -c:a aac -b:a 192k -movflags +faststart "wawasan-$film-share.mp4"
done
