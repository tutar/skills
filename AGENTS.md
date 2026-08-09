# Skills Monorepo 协作协议

本仓库集中维护个人 Agent Skill 项目。每个一级子目录是独立项目；进入子项目后必须遵守其 `AGENTS.md`、领域上下文和 ADR。

## 边界

- 不跨项目共享账号数据、运行数据库、抓取结果或下载文件。
- `.runtime/`、`.scratch/`、`node_modules/`、日志和环境变量文件不得进入 Git。
- Skill 源码只在对应项目的 `skill/<skill-name>/` 中维护；知识库 `.agents/skills/` 只保留软链接。
- 新增或改变项目安全边界、数据生命周期、浏览器访问方式时，在对应项目记录 ADR。
- Git 提交、远端创建和推送仍需用户明确确认。
