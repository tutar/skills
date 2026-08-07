#!/usr/bin/env bash
# douyin-video-reference 启动器：可在任意目录运行，不要求先 cd 到项目。
# 用法：bash <skill路径>/scripts/run.sh "<视频地址|主题词>" [--top N] [--max-comments N] ...
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec npx --yes tsx@4 "$SCRIPT_DIR/fetch.ts" "$@"
