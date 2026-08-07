#!/usr/bin/env bash
# 启动 Windows Chrome 专用实例（WSL2 镜像网络，127.0.0.1 可直接访问）。
# 幂等：调试端口已在监听时提示已就绪，不重复启动。
set -euo pipefail

PORT="${PORT:-9222}"
CHROME_EXE="/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
PROFILE_DIR='C:\Users\NINGMEI\AppData\Local\Google\Chrome\User Data\DouyinScraping'

if curl -sf "http://127.0.0.1:${PORT}/json/version" >/dev/null 2>&1; then
  echo "Chrome 调试端口 ${PORT} 已在监听，无需重复启动。"
  exit 0
fi

if [ ! -x "$CHROME_EXE" ]; then
  echo "未找到 Windows Chrome: $CHROME_EXE" >&2
  exit 1
fi

"$CHROME_EXE" \
  --remote-debugging-port="${PORT}" \
  --user-data-dir="$PROFILE_DIR" \
  --no-first-run \
  --no-default-browser-check \
  "https://www.douyin.com/" &

echo "Chrome 已启动（调试端口 ${PORT}），请在弹出的窗口中登录抖音。"
