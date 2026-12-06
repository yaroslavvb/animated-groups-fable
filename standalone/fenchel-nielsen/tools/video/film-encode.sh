#!/bin/bash
# On the mini: draw the film's frames, then make the video and sheets of stills.  usage: film-encode.sh <tag> [disc-film options]
set -u
TAG=$1; shift
cd "$(dirname "$0")" || exit 1
NODE=""
for n in "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" /opt/homebrew/bin/node; do if "$n" --version >/dev/null 2>&1; then NODE=$n; break; fi; done
[ -n "$NODE" ] || { echo "no node on this machine"; exit 1; }
OUT="out-$TAG"
mkdir -p "$OUT"
if [ -z "${KEEP:-}" ]; then rm -rf "${OUT:?}/frames"; "$NODE" disc-film.mjs page.html "$OUT" "$@" || exit 1; fi
FPS=$(python3 -c "import json;print(json.load(open('$OUT/capture.json'))['fps'])")
FF=/opt/homebrew/bin/ffmpeg
MP4="$OUT/fenchel-nielsen-jets-$TAG.mp4"
"$FF" -hide_banner -loglevel error -y -framerate "$FPS" -i "$OUT/frames/f_%05d.jpg" -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 \
  -vf "format=gbrp,scale=1080:1080:flags=lanczos+accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf "${CRF:-23}" -maxrate 9M -bufsize 18M -profile:v high -level 4.1 -r "$FPS" -g 60 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 96k -shortest -movflags +faststart "$MP4" || exit 1
"$FF" -hide_banner -loglevel error -y -i "$MP4" -vf "fps=4/3,scale=360:360,tile=6x3" -q:v 3 "$OUT/sheet-$TAG-%d.jpg"
"$FF" -v error -i "$MP4" -f null - && echo "decodes whole"
ls -la "$MP4" "$OUT"/sheet*.jpg
"$FF" -hide_banner -i "$MP4" 2>&1 | grep -E "Duration|Stream"
