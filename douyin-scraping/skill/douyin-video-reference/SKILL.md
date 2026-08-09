---
name: douyin-video-reference
description: 抓取指定抖音视频的评论，或按主题返回抖音综合排序靠前的参考视频列表，用于业务视频选题参考。当用户提供抖音视频地址或主题词，并要求获取评论、参考视频或选题效果数据时使用。
compatibility: Requires Node.js >= 18（脚本经 npx tsx 运行），以及本机（WSL2 下为 Windows 侧）以 --remote-debugging-port=9222 启动并已登录抖音的 Chrome。
---

# Douyin Video Reference（抖音视频参考调研）

## 触发与范围

- 用户给出抖音视频地址（短链或完整页）→ 抓取该视频的评论；
- 用户给出主题词 → 返回该主题下抖音综合排序前 n 个参考视频及其可见互动数；
- **选题孵化评估**：视频选题处于待孵化评估时，可用本 skill 从网络采集同话题视频的互动数据与评论区证据，补充（而非替代）本地知识库评估；采集结果按 `reports/` 分析报告与素材挖掘文件组织，可作为孵化提案的次级证据；
- 只做这两件事。不做批量抓取、多账号、代理池、验证码绕过；检测到验证码立即停止。

## 使用前提

1. 本机 Chrome 已以 `--remote-debugging-port=9222` 启动，且已登录抖音（评论对未登录访客不可见）。
2. 本机 Node.js ≥ 18（首次运行 `npx` 需要联网下载 tsx，之后走缓存）。

WSL2 下可先运行 `bash scripts/launch-wsl-chrome.sh` 一键启动 Windows Chrome 专用实例（幂等）。

## 使用

脚本可在**任意目录**运行（推荐在仓库根），无需先 cd 到项目；评论原文仍写入项目 `.scratch/`：

```bash
# 视频模式：抓取评论（默认前 100 条）
bash .agents/skills/douyin-video-reference/scripts/run.sh "https://v.douyin.com/xxx/" [--max-comments 100]

# 视频模式：同时展开并抓取高赞评论的子回复（默认阈值 3 赞、单次最多展开 10 条，JSON 分层显示）
bash .agents/skills/douyin-video-reference/scripts/run.sh "https://v.douyin.com/xxx/" --with-replies [--reply-min-like 3] [--max-expand 10]

# 主题模式：综合排序前 5 个参考视频（可调 3~10）
bash .agents/skills/douyin-video-reference/scripts/run.sh "AI 用不好" [--top 5]

# 帮助
bash .agents/skills/douyin-video-reference/scripts/run.sh --help
```

等价命令（直接 npx）：`npx --yes tsx@4 .agents/skills/douyin-video-reference/scripts/fetch.ts ...`。若从项目内开发，也可在 skill 目录内直接 `npx --yes tsx@4 scripts/fetch.ts ...`。

## 输出与数据边界

- **stdout** 是结构化 JSON（结果）；**stderr** 是诊断信息（进度、警告），两者分离；
- 视频模式的评论原文写入 `.scratch/<会话>.json`（gitignore，不进 Git）；
- 输出包含视频**发布时间**（主题搜索的每个参考视频、视频模式的详情页）与每条评论的**列表索引**，用于时间语境分析与回源核对；
- agent 只向用户输出**摘要、主题聚类与脱敏的关键引用**，不把评论原文写入知识库或 Git；
- 主题模式直接输出视频 URL 列表 + 各自可见互动数（点赞/评论/收藏），原文无个人信息，可完整展示。

## 失败与退出码

脚本通过退出码表达失败类型（详见 `--help`）：

- `0` 成功；`1` 参数错误；`2` Chrome/CDP 不可达；`3` 验证码/风控（停止，提示人工处理）；`4` 页面结构或选择器失败；`5` 其他页面错误。

## 维护

- 抖音改版后优先更新 `scripts/selectors.ts`（选择器集中在此）；
- 页面结构与抓取边界说明见 `references/site-structure.md`；
- 修改后运行纯逻辑测试（不联网）：`node --test tests/util.test.ts`（node --test 目录发现暂不认 .ts，需显式指定文件）；
- 决策依据见项目 `decisions/` 与 `CONTEXT.md`。
