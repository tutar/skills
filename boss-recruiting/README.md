# boss-recruiting

面向个人求职场景的 BOSS 直聘本地 Agent 项目。项目通过用户已登录的 Chrome/CDP 获取当前账号可访问的数据，为联系人会话检索、岗位 JD 分析以及未来的职位搜索、简历投递和消息回复提供可审计的本地基础。

## 当前范围

首版只实现：

- 首次全量、后续增量同步联系人与历史会话；
- 在同步开始时保存未读快照；历史抓取可能改变网页未读状态；
- 下载图片和附件，并生成可供 Agent 分析的本地派生文本；
- 查询一个或多个指定联系人的全部可用会话；
- 从平台字段、岗位卡片和聊天证据生成可追溯的岗位 JD。
- 独立同步我的 BOSS 在线简历和附件简历，保留内容版本并生成可供 Agent 分析的本地文本；支持列出及读取指定版本。

首版不发送消息、不搜索职位、不投递简历，也不常驻轮询。未来能力是否拆分为多个 Skill，等真实功能落地后再评估。

## 设计入口

- [领域语言](./CONTEXT.md)
- [首版设计](./docs/design.md)
- [架构决策](./docs/adr/)

## 预定结构

```text
boss-recruiting/
├── skill/boss-recruiting/   # 唯一 Skill；首版实现后由知识库根级 Skill 链接
├── docs/                    # 设计与 ADR
├── CONTEXT.md               # 领域词汇表
└── .runtime/                # Git 忽略的本机数据
    ├── boss.sqlite
    ├── blobs/
    ├── derived/
    ├── exports/
    └── logs/
```

实现前提为 WSL2、Node.js 24，以及监听 `127.0.0.1:9222` 的专用 Windows Chrome。Chrome profile 使用 `C:\Users\NINGMEI\AppData\Local\cdp-data`。执行聊天或简历同步时，`run.sh` 会在 CDP 不可用时启动该 Chrome；CDP 已可用但没有 BOSS 聊天页时，脚本会自行创建聊天页。只有登录、安全验证或验证码仍需人工处理。

## 我的简历

在 BOSS 已登录且 CDP 可连接时运行：

```bash
skill/boss-recruiting/scripts/run.sh resume sync
skill/boss-recruiting/scripts/run.sh resume list
skill/boss-recruiting/scripts/run.sh resume export --type online
skill/boss-recruiting/scripts/run.sh resume export --type attachment --id <版本ID或resumeId>
```

`resume sync` 与聊天同步相互独立。同一内容不会重复创建版本或重复转换；在线简历保存 JSON 与 Markdown，附件简历保存原始 PDF 与派生文本。当前只读取和本地导出，不会修改、上传、删除或切换 BOSS 中的简历。
