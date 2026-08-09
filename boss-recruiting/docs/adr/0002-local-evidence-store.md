---
status: accepted
---

# 使用 SQLite 与内容寻址文件库保存本地证据

SQLite 是 Contact、Conversation、消息、Job、同步游标和处理状态的事实源；图片与附件作为按 SHA-256 寻址的 Blob 保存，OCR 和文档解析结果是可追溯的 Derived Content。相比按联系人散落 JSON，该结构更适合增量幂等、同名消歧、多岗位关系、附件去重和未来写操作审计；代价是需要维护 Schema 迁移和导出视图。整个 `.runtime/` 不进入 Git，JSONL 与 Markdown 仅作为按需导出物。
