# 数据契约

SQLite `boss.sqlite` 是事实源：

- `contacts`：稳定联系人标识、显示信息、岗位、最后消息与当前列表未读数；
- `conversations`：覆盖范围、消息数、分页游标与 `complete | partial | failed`；
- `messages`：平台消息 ID、方向、时间、类型、正文与原始结构；
- `jobs`：消息岗位卡片的结构化原始字段；
- `unread_snapshots`：每次 Sync Run 开始时的联系人未读数；
- `blobs` / `message_blobs`：内容寻址附件及其消息关系；
- `sync_runs`：同步范围、状态、统计和错误。
- `resume_versions`：在线简历和附件简历的内容版本、平台更新时间、原件/Markdown/派生文本路径及内容哈希。

`.runtime/blobs/` 保存原件，`.runtime/derived/` 保存 OCR 或文档解析结果，`.runtime/exports/` 保存按需 JSONL/Markdown 视图。导出物不是事实源。

岗位分析必须保留三层：平台字段、招聘者聊天主张、Agent 推断。不得把 Agent 推断写成招聘者已确认的要求。

在线简历以结构化 JSON 为原始证据并生成 Markdown；附件简历原件进入内容寻址文件库并复用 `blobs` 转换状态。同一来源只有内容哈希变化时才创建新 Resume Version。
