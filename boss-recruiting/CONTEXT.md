# BOSS Recruiting

本上下文描述个人通过 BOSS 直聘进行招聘沟通、岗位分析和后续求职操作时使用的统一语言。

## 参与者与关系

**Contact**:
BOSS 当前账号可访问的沟通对象。Contact 以平台稳定标识区分，显示名称不能作为唯一身份。
_Avoid_: Friend, Boss, Recruiter

**Conversation**:
当前账号与一个 Contact 围绕一次平台关系所形成的消息序列；同一 Contact 可以存在多个 Conversation。
_Avoid_: Chat, Contact history

**Contact Candidate**:
名称、公司或其他查询条件产生的一个联系人匹配结果；存在多个候选时必须由用户消歧。
_Avoid_: Fuzzy match

## 招聘信息

**Job**:
BOSS 平台中具有稳定岗位标识的招聘机会；同一 Contact 可以关联多个 Job。
_Avoid_: Position, JD

**Job Description**:
针对一个 Job 汇总的平台字段、招聘者聊天补充和 Agent 推断，并为每项内容保留证据来源的分析视图。
_Avoid_: Job, Combined role

**Platform Field**:
BOSS 接口或岗位卡片直接提供的结构化岗位事实。
_Avoid_: Agent fact

**Conversation Claim**:
Contact 在 Conversation 中明确表达的岗位要求、条件或安排。
_Avoid_: Platform field, Agent inference

**Agent Inference**:
Agent 根据上下文推导、但未被平台或 Contact 明确表达的判断。
_Avoid_: Fact, Recruiter claim

## 同步与证据

**Sync Run**:
一次有明确开始、范围和结果的同步尝试，保存运行开始时的未读状态和每个 Conversation 的完整性结果。
_Avoid_: Crawl, Background sync

**Unread Snapshot**:
Sync Run 开始时从联系人列表取得的未读状态；它记录同步前事实，不承诺同步后网页仍保持未读。
_Avoid_: Current unread state

**Sync Cursor**:
用于确定后续增量边界的平台消息或分页位置。
_Avoid_: Completeness marker

**Conversation Completeness**:
Conversation 在一次 Sync Run 后的可获取程度，取值为 `complete`、`partial` 或 `failed`。
_Avoid_: Absolute completeness

**Evidence Message**:
可通过 Contact、Conversation、消息标识与时间重新定位的原始消息记录。
_Avoid_: Quote without source

## 附件

**Blob**:
按内容哈希保存的原始图片或附件；相同内容只保存一次。
_Avoid_: Attachment copy

**Derived Content**:
由 Blob 经 OCR 或文档解析生成、可供 Agent 分析且可追溯到原件和转换器版本的文本。
_Avoid_: Original file

**Conversion Pending**:
Blob 已保存但本地转换服务暂不可用，等待后续续跑的状态。
_Avoid_: Sync failure

## 我的简历

**Online Resume**:
BOSS 账号中由平台结构化字段组成、可在线编辑的个人简历。
_Avoid_: Attachment Resume, Profile page

**Attachment Resume**:
BOSS 账号中上传保存的独立简历文件；同一账号可以有多个 Attachment Resume。
_Avoid_: Online Resume, Conversation attachment

**Resume Version**:
Online Resume 或 Attachment Resume 在某一内容哈希下的不可变本地快照；仅平台时间变化而内容不变时不创建新版本。
_Avoid_: Latest resume, File copy
