#!/usr/bin/env bash
# Builds the film and renders it, scene by scene: a scene whose file is there isn't rendered again.
# usage: video/render.sh DIR [SCENE...]     the DIR of setup.sh; scenes are 0 to 7, or none for the whole film
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
dir=$(cd "$1" && pwd)
shift
. "$dir/env.sh"
cd "$dir/bloodshot"
mkdir -p src/examples/studies/runes "$dir/scenes"
cp "$here"/*.blood src/examples/studies/runes/
./scripts/bloodshot build runes

# The first frame of each scene: its beat at 128 beats a minute and 60 frames a second, rounded up.
starts=(0 338 563 844 1125 1407 1688 1913 2307)
for i in ${*:-0 1 2 3 4 5 6 7}; do
	[ $# -gt 0 ] || [ ! -f "$dir/scenes/$i.mp4" ] || continue
	# The verifier counts type that lands on a beat as a defect ("pop-in"), so it can't be a gate here. Run `target/runes --lint` to read it.
	./target/runes --render "$dir/scenes/$i.part.mp4" --from "f${starts[i]}" --to "f${starts[i + 1]}" --crf 6 --no-audio --no-verify
	mv "$dir/scenes/$i.part.mp4" "$dir/scenes/$i.mp4"
done
[ $# -eq 0 ] || exit 0

# The scenes may be from an earlier run, the sound is always from this one.
./target/runes --no-verify --audio-out "$dir/scenes/sound.wav"
# Of the coders of AAC, "fast" keeps the peaks where they are; the default put them above 0 dB.
for i in 0 1 2 3 4 5 6 7; do echo "file '$dir/scenes/$i.mp4'"; done > "$dir/scenes/list.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$dir/scenes/list.txt" -i "$dir/scenes/sound.wav" -map 0:v -map 1:a \
	-c:v libx264 -preset slow -crf 17 -maxrate 24M -bufsize 48M -profile:v high -level 4.2 -refs 4 -pix_fmt yuv420p -g 120 \
	-colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -aac_coder fast -b:a 256k -movflags +faststart "$dir/blood-runes.mp4"
ffprobe -v error -show_entries stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_frames:format=duration,size -of default=nw=1 "$dir/blood-runes.mp4"
