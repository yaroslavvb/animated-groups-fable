#!/bin/bash
# Draw the film's frames, then make the video, sheets of stills, and a list of the frames that differ most from the
# one before (a jump would stand out there).  usage: encode.sh <tag> [capture options, e.g. --film 2, --every 6]
# Beside it: index.html (the page) and capture.mjs. It is a long headless capture: run it on the mini, not on the Intel.
set -u
TAG=$1; shift
cd "$(dirname "$0")" || exit 1
NODE=""
for n in "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" /opt/homebrew/bin/node /usr/local/bin/node; do if "$n" --version >/dev/null 2>&1; then NODE=$n; break; fi; done
[ -n "$NODE" ] || { echo "no node on this machine"; exit 1; }
FF=""
for f in /opt/homebrew/bin/ffmpeg /usr/local/bin/ffmpeg; do if "$f" -version >/dev/null 2>&1; then FF=$f; break; fi; done
[ -n "$FF" ] || { echo "no ffmpeg on this machine"; exit 1; }
PAGE=index.html
[ -f "$PAGE" ] || PAGE=../../index.html
OUT="out-$TAG"
rm -rf "${OUT:?}/frames"
mkdir -p "$OUT"
"$NODE" capture.mjs "$PAGE" "$OUT" "$@" || { echo "the capture failed"; exit 1; }
FPS=$(python3 -c "import json;print(json.load(open('$OUT/capture.json'))['fps'])")
EXT=$(python3 -c "import json;print('png' if json.load(open('$OUT/capture.json'))['type']=='png' else 'jpg')")
MP4="$OUT/the-twist-of-o-$TAG.mp4"
# H.264 High, 4:2:0, BT.709, 1080 px square, a silent sound track (some players want one), the index at the front
"$FF" -hide_banner -loglevel error -y -framerate "$FPS" -i "$OUT/frames/f_%05d.$EXT" -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 \
  -vf "format=gbrp,scale=1080:1080:flags=lanczos+accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 16 -profile:v high -level 4.1 -r "$FPS" -g 60 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 96k -shortest -movflags +faststart "$MP4" || exit 1
"$FF" -hide_banner -loglevel error -y -i "$MP4" -vf "fps=2,scale=400:400,tile=5x4" -q:v 3 "$OUT/sheet-$TAG-%d.jpg"
"$FF" -hide_banner -loglevel error -y -i "$MP4" -frames:v 1 -update 1 "$OUT/first-$TAG.png"
# how much each frame differs from the one before: the mean of the difference, per frame
"$FF" -hide_banner -loglevel error -y -i "$MP4" -vf "tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=$OUT/diff-$TAG.txt" -an -f null -
python3 - "$OUT/diff-$TAG.txt" "$FPS" <<'EOF'
import re, sys
vals = [float(x) for x in re.findall(r'YAVG=([0-9.eE+-]+)', open(sys.argv[1]).read())]
fps = float(sys.argv[2])
if vals:
    worst = sorted(range(len(vals)), key=lambda i: -vals[i])[:6]
    med = sorted(vals)[len(vals) // 2]
    print('frame to frame difference: median %.3f, largest:' % med, ', '.join('%.2f s %.2f' % ((i + 1) / fps, vals[i]) for i in worst))
    # a frame that differs from the one before far more than its neighbours do: a jump (a caption changing shows here too)
    spikes = [i for i in range(1, len(vals) - 1) if vals[i] > 0.15 and vals[i] > 2.2 * max(vals[i - 1], vals[i + 1])]
    print('stand out from their neighbours:', ', '.join('%.2f s %.2f (%.2f, %.2f)' % ((i + 1) / fps, vals[i], vals[i - 1], vals[i + 1]) for i in spikes) or 'none')
EOF
ls -la "$MP4" "$OUT"/sheet*.jpg
"$FF" -hide_banner -i "$MP4" 2>&1 | grep -E "Duration|Stream"
