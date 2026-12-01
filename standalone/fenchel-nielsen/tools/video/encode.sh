#!/bin/bash
# On the mini: draw the demo's frames, then make the video and sheets of stills.  usage: encode.sh <tag> [capture options]
set -u
TAG=$1; shift
cd "$(dirname "$0")" || exit 1
NODE=""
for n in "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" /opt/homebrew/bin/node; do if "$n" --version >/dev/null 2>&1; then NODE=$n; break; fi; done
[ -n "$NODE" ] || { echo "no node on this machine"; exit 1; }
OUT="out-$TAG"
rm -rf "${OUT:?}/frames"
mkdir -p "$OUT"
"$NODE" capture.mjs simple.html "$OUT" "$@" || exit 1
FPS=$(python3 -c "import json;print(json.load(open('$OUT/capture.json'))['fps'])")
FF=/opt/homebrew/bin/ffmpeg
"$FF" -hide_banner -loglevel error -y -framerate "$FPS" -i "$OUT/frames/f_%05d.jpg" -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 \
  -vf "format=gbrp,scale=1080:1080:flags=lanczos+accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 17 -profile:v high -level 4.1 -r "$FPS" -g 60 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 96k -shortest -movflags +faststart "$OUT/fenchel-nielsen-demo-$TAG.mp4" || exit 1
"$FF" -hide_banner -loglevel error -y -i "$OUT/fenchel-nielsen-demo-$TAG.mp4" -vf "fps=4/3,scale=400:400,tile=4x3" -q:v 3 "$OUT/sheet-$TAG-%d.jpg"
ls -la "$OUT"/*.mp4 "$OUT"/sheet*.jpg
"$FF" -hide_banner -i "$OUT/fenchel-nielsen-demo-$TAG.mp4" 2>&1 | grep -E "Duration|Stream"
