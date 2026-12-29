#!/usr/bin/env bash
# 把构建产物同步进 hancic-nginx 镜像的静态目录（发布流水线的第一步）。
#
# 用法: scripts/deploy-static.sh [目标目录]
#   默认目标: ../hancic-nginx/static/swim
# 之后: cd ../hancic-nginx && git add -A && git commit && git tag vX.Y.Z && git push origin main vX.Y.Z
#       （tag 触发 CI 构建镜像 → app-deploy 部署到 bj/usa）
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm build
DEST="${1:-../hancic-nginx/static/swim}"
rm -rf "$DEST"
mkdir -p "$DEST"
cp -r dist/. "$DEST/"
# 只发布 POC 用到的资产；Soldier / RobotExpressive 仅开发期对照，不进镜像
rm -f "$DEST/models/Soldier.glb" "$DEST/models/RobotExpressive.glb"
echo "synced -> $DEST"
du -sh "$DEST"
echo "next: cd ../hancic-nginx && git add -A && git commit -m '...' && git tag vX.Y.Z && git push origin main vX.Y.Z"
