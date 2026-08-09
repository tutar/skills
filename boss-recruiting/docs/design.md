# BOSS Recruiting 首版设计

## 目标与边界

首版建立 BOSS 直聘个人账号的本地、可恢复数据基础，使 Agent 能同步联系人和历史会话，读取一个或多个指定联系人的全部可用会话，并生成可追溯的岗位 JD。

当前只维护一个 `boss-recruiting` Skill。未来可在同一个 Skill 中增加职位搜索、简历投递和自动回复；是否拆分，等这些能力形成稳定且不同的输入输出与风险边界后再评估。首版不实现这些写操作，也不做常驻轮询。

## 运行边界

- 运行于 WSL2，要求 Node.js 24。
- 通过 `127.0.0.1:9222` 连接用户显式启动并已登录的 Windows Chrome。
- 默认 Chrome profile 为 `C:\Users\NINGMEI\AppData\Local\cdp-data`。
- 多个 CDP Skill 可以复用同一 Chrome；本项目只选择和操作 `zhipin.com` 页面，不导航、读取或关闭其他站点标签页。
- 9222 不可用时可启动专用 Chrome 并打开 BOSS 聊天页；登录、安全检查和验证码必须由用户人工完成。
- 不导出 Cookie，不保存账号密码，不绕过验证码、风控或访问频率限制。

## 已验证的页面事实

2026-08-08 通过真实账号页面验证：

- 联系人列表由 `/wapi/zprelation/friend/getGeekFriendList.json` 分页返回；单次观察到 100 条记录。
- 另一个联系人过滤接口返回 223 条联系人，完整同步需要遍历分页、列表状态并去重。
- 联系人记录包含稳定标识、岗位标识、名称、公司、岗位、最后消息时间与 `unreadMsgCount`。
- 获取联系人列表本身不需要打开会话，可以先保存 Unread Snapshot。
- 历史消息由页面聊天 SDK/WebSocket 加载，不是已观察到的普通历史消息 REST 接口。
- 验证时当前加载会话的 `unreadMsgCount` 均为 0，尚未用真实未读样本证明打开历史是否会清零。
- 联系人主列表使用虚拟滚动和异步分页；仅刷新页面会漏掉后续批次。2026-08-09 修复为持续滚动、触底等待并按稳定 ID 去重后，历史访问凭据覆盖从 104 人提升到 217 人；剩余 6 人只存在于过滤索引。

## 同步语义

### 自动选择范围

- 第一次触发 Skill：同步全部当前可访问联系人和全部可加载历史。
- 后续查询指定 Contact：先刷新联系人列表和 Unread Snapshot，再只增量同步目标 Contact。
- 用户明确要求同步全部：遍历所有 Contact 做全局增量。
- CDP 不可用时可显式读取已有数据，但必须报告 `data_as_of` 和数据可能过期。

“全部”指账号当前经页面接口可访问的数据，包括普通、置顶、未读、过滤或折叠联系人，以及仍可访问的失效岗位关系；不承诺恢复已删除、撤回或平台不再提供的数据。

### 完整性与幂等

- 每个 Conversation 持续向前加载，直到服务端明确无更多历史，或因登录、风控、页面结构、附件等原因终止。
- 记录最早与最晚消息时间、消息数、附件数、终止原因，并标记 `complete`、`partial` 或 `failed`。
- 使用平台消息标识去重；缺少稳定消息标识时使用可解释的复合身份并记录风险。
- 每次写入使用事务；重复运行不得重复消息或重复下载相同 Blob。
- 同步开始时保存 `unread_before_sync`。逐个加载历史可能让 BOSS 将消息标为已读，首版不承诺保持页面未读状态。

## 本地数据

SQLite 是同步事实源，保存 Contact、Conversation、消息、Job、Sync Run、Sync Cursor、Unread Snapshot、Blob 索引、转换状态和完整性结果。

`.runtime/` 整体不进入 Git：

```text
.runtime/
├── boss.sqlite
├── blobs/       # SHA-256 内容寻址的原件
├── derived/     # OCR 和文档解析结果
├── exports/     # 按需生成的 JSONL / Markdown 视图
└── logs/        # 不复制消息正文的诊断日志
```

原件不被派生内容覆盖。Derived Content 必须记录原 Blob 哈希、转换器和版本。数据不自动写入个人知识库或 Git。

## 图片与附件

- 下载当前账号可访问的图片和附件，按 SHA-256 去重。
- 图片使用本地 PaddleOCR：`GET http://localhost:8829/health` 检查，`POST http://localhost:8829/ocr` 以 `file` 与 `language=zh` 识别。
- PDF、DOCX、XLSX、PPTX 等文档优先通过 LiteParse 生成结构化文本；扫描型 PDF 使用 PaddleOCR。
- OCR 服务未启动时，原件下载仍成功，附件标记为 `conversion_pending`。
- 服务恢复后只补跑待转换项，不重新下载或重新同步聊天。
- 单项解析失败标记 `conversion_failed`，不使整个 Sync Run 失败；不支持的格式保留原件并明确标记。

## 查询与分析

### 我的简历

简历同步与聊天同步分开触发。`resume sync` 在临时后台 BOSS 简历页读取 Online Resume 的结构化接口和 Attachment Resume 清单，下载附件原件，按内容哈希创建不可变 Resume Version，并复用 LiteParse/PaddleOCR 生成派生文本。Online Resume 保存 JSON 事实源与 Markdown 分析视图；Attachment Resume 保存原件与解析文本。当前能力只读，不在 BOSS 平台上传、编辑、删除、重命名或切换默认简历；`resume export` 仅返回已同步本地版本的分析路径。

### Contact 消歧

Skill 接受平台稳定 ID、名称或公司等条件。稳定 ID 优先；多个 Contact Candidate 命中时返回候选列表，由用户选择，不自动合并同名联系人。

### 全部会话

查询一个或多个 Contact 时生成按时间排序的 JSONL 或 Markdown 视图。stdout 只返回覆盖范围、消息与附件统计、分块信息和导出路径；Agent 分块读取直到覆盖全部内容，并在完整分析中报告已读取范围。

### 岗位 JD

同步阶段只保存 Job 的 Platform Field、岗位卡片和 Evidence Message，不批量调用模型解释。查询时按 Job 分别生成 Job Description：

- `platform_fields`：平台直接提供；
- `conversation_claims`：Contact 在聊天中明确补充；
- `agent_inference`：Agent 推断，必须显式标记。

每项内容引用消息 ID 或岗位卡片 ID。同一 Contact 涉及多个 Job 时不合并为综合岗位。

## 失败与恢复

- 登录页、安全检查、验证码、限流或异常风控响应出现时立即停止，不尝试绕过。
- 已成功落盘的数据保留，当前 Conversation 标记为 `partial`，下次从 checkpoint 继续。
- 采用保守限速与抖动，不使用代理池、多账号或高并发。
- OCR 不可用与单附件转换失败不阻塞聊天同步。

## 首版验收

1. 首次运行发现全部当前可访问 Contact 并完成历史抓取。
2. 抽查至少三个 Conversation：短会话、长会话、包含图片或附件的会话。
3. 第二次运行不重复写消息或下载 Blob。
4. 产生一条新消息后，指定 Contact 增量同步成功。
5. 同名 Contact 返回候选而不误合并。
6. 一个或多个 Contact 的完整会话可以分块读取并核对覆盖范围。
7. Job Description 区分三类信息并能回源。
8. OCR 关闭时进入 `conversion_pending`，服务恢复后续跑成功。
9. 登录失效或验证码出现时安全停止。
10. 完整性报告准确给出 `complete`、`partial` 或 `failed`。
11. 全程不发送消息、不搜索岗位、不投递简历。
