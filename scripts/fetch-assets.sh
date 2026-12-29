#!/usr/bin/env bash
# 重新生成解剖人体 GLB（可选，仓库里已提交转换结果）。
#
# 从 TalktoFit 3D Exercises（MIT）下载原始 rig + 肌肉纹理，再用 ttf-to-glb.mjs 转成标准 GLB。
# 用法: scripts/fetch-assets.sh [输出目录，默认 public/models]
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-public/models}"
TMP="${TMPDIR:-/tmp}/swim-teach-assets"
BASE="https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/main"
mkdir -p "$TMP" "$OUT"
for f in "data/rigs/body-palm-male.json" "data/rigs/body-palm-male.bin" "data/skins/male.jpg"; do
  echo "↓ $f"
  curl -fSL --max-time 120 -o "$TMP/$(basename "$f")" "$BASE/$f"
done
node scripts/ttf-to-glb.mjs "$TMP/body-palm-male.json" "$TMP/body-palm-male.bin" "$TMP/male.jpg" "$OUT/anatomy-male.glb" male
