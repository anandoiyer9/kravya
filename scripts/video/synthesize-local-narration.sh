#!/bin/sh
set -eu

script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repository_root=$(CDPATH= cd -- "$script_directory/../.." && pwd)
source_file=${1:-"$script_directory/kraya-dual-recourse-narration.txt"}
output_file=${2:-"$repository_root/outputs/videos/kraya-dual-recourse-2026-08-31/kraya-narration.mp3"}
voice=${VIDEO_VOICE:-Samantha}
rate=${VIDEO_VOICE_RATE:-176}
ffmpeg_bin=${KRAYA_FFMPEG_BIN:-/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg}
[ -x "$ffmpeg_bin" ] || ffmpeg_bin=ffmpeg
mkdir -p "$(dirname -- "$output_file")"
temporary_aiff="$output_file.aiff"
say -v "$voice" -r "$rate" -f "$source_file" -o "$temporary_aiff"
"$ffmpeg_bin" -y -v error -i "$temporary_aiff" -c:a libmp3lame -b:a 160k "$output_file"
rm -f "$temporary_aiff"
printf '%s\n' "$output_file"
