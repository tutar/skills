---
name: boss-recruiting
description: 通过本机已登录的 BOSS 直聘 Chrome/CDP 同步并查询联系人、全部历史会话、未读快照、图片附件、岗位证据、我的在线简历和附件简历。用于用户要求同步 BOSS 数据、列出或查找联系人、读取一个或多个联系人的完整聊天记录、获取或分析自己的简历、分析招聘岗位或生成可追溯 JD；当前不发送消息、不修改或上传简历、不搜索岗位、不投递简历。
---

# BOSS Recruiting

在任意目录运行 `scripts/run.sh`。脚本把数据写入项目 `.runtime/`，stdout 只输出 JSON 结果或导出路径。

## 工作流

1. 运行 `scripts/run.sh status` 检查本地状态；只刷新联系人索引可运行 `scripts/run.sh sync --refresh-only`。
2. 若从未同步，运行 `scripts/run.sh sync --all`；否则先刷新并按目标同步：`scripts/run.sh sync --contact <contact_id>`。只有用户明确要求同步全部时才再次使用 `--all`。
3. 名称或公司可能重名。先运行 `scripts/run.sh contacts <查询词>`；多个候选时把候选交给用户选择，不自行合并。
4. 读取会话前运行目标增量同步，再执行：
   `scripts/run.sh conversation --contact <contact_id> [--contact <contact_id> ...] --format jsonl`。
5. 分块读取导出文件直到覆盖全部；报告联系人、消息数、时间范围、`dataAsOf` 和会话完整性，不把超长原文一次塞入上下文。
6. 分析岗位时运行：
   `scripts/run.sh jobs --contact <contact_id> [--contact <contact_id> ...]`。
   读取导出的证据，将结果严格分为 `platform_fields`、`conversation_claims` 与 `agent_inference`，并引用 contact ID、message ID 或岗位卡片。
7. 运行 `scripts/run.sh convert` 补做附件转换。PaddleOCR 未启动时保留 `conversion_pending`，提示用户启动服务后重试；不要自行启动 agent-infra。
8. 获取我的简历时运行 `scripts/run.sh resume sync`；它保存在线简历 JSON/Markdown 和附件简历原件，并调用现有转换链路生成派生文本。用 `resume list` 查看版本，用 `resume export --type online|attachment [--id <id>]` 返回最新或指定版本路径。

## 安全边界

- 只操作 `zhipin.com` 页面 Target；不读取、导航或关闭其他标签页。
- 登录、安全检查、验证码或风控出现时停止并要求人工处理；不绕过、不导出 Cookie、不保存密码。
- 同步开始时保存未读快照。历史读取可能改变网页未读状态，不承诺保持未读。
- 当前版本禁止发送消息、修改或上传简历、切换默认附件、搜索岗位和投递简历。不要把读取授权解释为这些写操作的授权。
- 原始聊天、SQLite、附件和派生文本只留在项目 `.runtime/`，不写入知识库或 Git，除非用户另行明确要求。

## 运行条件与失败

- 需要 WSL2、Node.js 24 和 Windows Chrome；默认 CDP 为 `127.0.0.1:9222`，profile 为 `C:\Users\NINGMEI\AppData\Local\cdp-data`。
- `run.sh` 在同步命令发现 9222 不可用时启动专用 Chrome；CDP 可用但没有 BOSS 聊天页时，连接层自行创建聊天页。若新页面要求登录或验证，让用户人工完成后重试。
- 完整性与退出规则见 [site-contract.md](references/site-contract.md)；数据字段见 [data-contract.md](references/data-contract.md)。
