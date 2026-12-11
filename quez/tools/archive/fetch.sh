#!/bin/bash
# 横浜FINAL 過去ライブのアーカイブから、音声・自動字幕・低画質映像を取る（優さんのMacで実行）
# yt-dlp は決まりどおり ~/.ai-runtime/venvs/videofetch のものを使う。
# 使い方: ./fetch.sh <YouTubeのURL> <保存名（例 2025_d1）>
set -euo pipefail
URL="$1"; NAME="$2"
YTDLP="$HOME/.ai-runtime/venvs/videofetch/bin/yt-dlp"
OUT="${QUEZ_ARCHIVE_DIR:-$HOME/QUEZ_archive}/$NAME"
mkdir -p "$OUT"
# 1) 自動字幕（あれば。文字起こしの下書きとして使う）
"$YTDLP" --skip-download --write-auto-subs --sub-langs ja --sub-format vtt -o "$OUT/%(id)s.%(ext)s" "$URL" || true
# 2) 音声（文字起こし用）
"$YTDLP" -f bestaudio -x --audio-format m4a -o "$OUT/%(id)s.%(ext)s" "$URL"
# 3) 映像は 720p まで（ビジョン・照明のスクショ用。容量を抑える）
"$YTDLP" -f "bv*[height<=720]+ba/b[height<=720]" --merge-output-format mp4 -o "$OUT/%(id)s.%(ext)s" "$URL"
echo "保存先: $OUT"
