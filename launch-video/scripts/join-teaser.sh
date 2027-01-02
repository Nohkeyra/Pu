#!/usr/bin/env bash
# Puts the 7 s teaser in front of the launch film: the teaser sinks to black and the film rises out of it.
# Usage: scripts/join-teaser.sh <teaser.mp4> <launch picture.mp4> <launch sound.mp4> <out.mp4>
set -euo pipefail
ffmpeg -nostdin -v error -y -i "$1" -i "$2" -i "$3" -filter_complex "
[0:v]trim=end_frame=207,setpts=PTS-STARTPTS,setsar=1,format=yuv420p[a];[1:v]scale=1080:1920:out_range=tv,setsar=1,format=yuv420p,fade=t=in:s=0:n=9[b];[a][b]concat=n=2:v=1:a=0[v];
[0:a]volume=-1dB,atrim=end=6.9,asetpts=PTS-STARTPTS[s];[2:a]afade=t=in:d=0.12,adelay=6900:all=1[t];[s][t]amix=2:normalize=0:duration=longest[m]" \
  -map "[v]" -map "[m]" -r 30 -c:v libx264 -preset medium -crf 18 -maxrate 12M -bufsize 24M -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -movflags +faststart "$4"
