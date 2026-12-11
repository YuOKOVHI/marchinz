#!/bin/bash
# 場面が切り替わったところの静止画を抜き出し、一覧（コンタクトシート）にする
# ビジョンの見た目・照明の雰囲気の参考スクショ用（優さんのMacで実行。ffmpeg が必要）
# 使い方: ./frames.sh 映像.mp4 [しきい値 0.35]
set -euo pipefail
IN="$1"; TH="${2:-0.35}"
OUT="${IN%.*}_frames"; mkdir -p "$OUT"
ffmpeg -hide_banner -loglevel error -i "$IN" -vf "select='gt(scene,$TH)',scale=640:-1,showinfo" -vsync vfr "$OUT/f_%04d.jpg" 2> "$OUT/showinfo.log" || true
# 各画像の動画内の時刻を残す（台本の行と対応づけるため）
grep -o 'pts_time:[0-9.]*' "$OUT/showinfo.log" | cut -d: -f2 | nl -w4 -n rz -s$'\t' > "$OUT/times.tsv" || true
ffmpeg -hide_banner -loglevel error -pattern_type glob -i "$OUT/f_*.jpg" -vf "scale=320:-1,tile=6x5:padding=4" "$OUT/sheet_%02d.jpg"
echo "静止画: $OUT  一覧: $OUT/sheet_*.jpg"
