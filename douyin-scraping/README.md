# douyin-scraping

业务视频选题参考的抖音数据获取项目：给一个视频地址返回该视频的评论，给一个主题返回综合排序靠前的参考视频列表。

## 目录结构

- `CONTEXT.md` — 项目词汇表（唯一术语事实源）
- `decisions/` — ADR（设计决策记录）
- `skill/douyin-video-reference/` — skill 源码（SKILL.md + scripts/），部署为根级 `.agents/skills/douyin-video-reference` 的软链接
- `.scratch/` — 评论原文等临时输出，不进入 Git

## 使用前提

- 本机（WSL2 下为 Windows 侧）Chrome 以 `--remote-debugging-port=9222` 启动并已登录抖音；可运行 `scripts/launch-wsl-chrome.sh` 一键启动专用实例；
- 本机 Node.js ≥ 18（脚本通过 `npx --yes tsx@4` 运行，首次需联网下载 tsx）；
- skill 在根级会话中以 `douyin-video-reference` 名称触发。

## 合规边界

- 只做“抓评论 + 搜视频”两件事；不做批量抓取、多账号、代理池、验证码绕过；
- 评论原文只落 `.scratch/`，不进知识库与 Git；agent 只输出摘要。

## 开发

```bash
npx --yes tsx@4 skill/douyin-video-reference/scripts/fetch.ts --help
```

测试见 `tests/`（纯逻辑单元测试，不联网）。

## 发布状态

- **v1.0（2026-08-06）**：功能链路已真实验证——视频评论抓取（含高赞子回复分层）、主题搜索（综合排序前 N + 互动数 + 发布时间）、验证码即停、拟人化反爬策略、任意目录调用（`bash .agents/skills/douyin-video-reference/scripts/run.sh ...`）。
- 已知限制：抖音前端改版可能导致选择器失效（维护指引见 `skill/douyin-video-reference/references/site-structure.md`）；子回复展开为尽力而为；首次运行 `npx` 需联网下载 tsx；依赖本机 Chrome 调试端口与登录态。
