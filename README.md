# Personal Agent Skills

个人 Agent Skill 的开发仓库。每个一级子目录是一个可独立运行、测试和部署的 Skill 项目；知识库通过软链接加载其中的 `skill/<skill-name>/`。

## 项目

- `boss-recruiting/`：通过本机已登录的 BOSS 直聘 Chrome/CDP，同步和查询招聘联系人、会话、岗位证据及本人简历。
- `douyin-scraping/`：抓取指定抖音视频评论，或按主题返回综合排序靠前的参考视频。

## 数据边界

仓库只保存源码、测试和设计文档。账号数据、聊天记录、简历、评论原文、下载文件、数据库及其他运行产物必须保留在各项目的 `.runtime/` 或 `.scratch/` 中，不进入 Git。

各项目的运行条件、命令和安全边界以项目 README、`AGENTS.md` 与 Skill 的 `SKILL.md` 为准。
