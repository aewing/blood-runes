#!/bin/bash
# render.sh KIND SECONDS PARTS
cd $(dirname $0); k=$1; N=$(python3 -c "print(round($2*60))"); P=$3; rm -f p-$k-?.mp4; for i in $(seq 0 $((P-1))); do node shot.cjs $k render $((N*i/P)) $((N*(i+1)/P)) 60 p-$k-$i.mp4 & done; wait
for i in $(seq 0 $((P-1))); do echo "file p-$k-$i.mp4"; done > l-$k.txt
ffmpeg -y -loglevel error -f concat -safe 0 -i l-$k.txt -i $k.wav -c:v libx264 -preset slow -crf 17 -profile:v high -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart -shortest blood-runes-$k.mp4 && ffprobe -v error -show_entries format=duration,size:stream=width,height,r_frame_rate -of csv=p=0 blood-runes-$k.mp4
