#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
port="${BOSS_CDP_PORT:-9222}"
chrome="${BOSS_CHROME_PATH:-/mnt/c/Program Files/Google/Chrome/Application/chrome.exe}"
profile="${BOSS_CDP_PROFILE:-C:\Users\NINGMEI\AppData\Local\cdp-data}"

if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'process.versions.node.split(`.`)[0]')" -lt 24 ]]; then
  echo "需要 Node.js 24 或更高版本。" >&2
  exit 1
fi

needs_cdp=false
if [[ "${1:-}" == "sync" ]] || [[ "${1:-}" == "resume" && "${2:-}" == "sync" ]]; then
  needs_cdp=true
fi

if [[ "$needs_cdp" == true ]] && ! curl --noproxy '*' -fsS --max-time 2 "http://127.0.0.1:${port}/json/version" >/dev/null 2>&1; then
  [[ -x "$chrome" ]] || { echo "找不到 Windows Chrome：$chrome" >&2; exit 2; }
  "$chrome" --remote-debugging-port="$port" --remote-debugging-address=0.0.0.0 \
    --remote-allow-origins='*' --user-data-dir="$profile" \
    'https://www.zhipin.com/web/geek/chat' >/dev/null 2>&1 &
  for _ in {1..20}; do
    curl --noproxy '*' -fsS --max-time 2 "http://127.0.0.1:${port}/json/version" >/dev/null 2>&1 && break
    sleep 0.5
  done
fi

exec node "$script_dir/boss.mjs" "$@"
