# 迁入 Skills Monorepo

2026-08-09 起，`douyin-scraping` 从独立仓库迁入 `~/work/projects/skills/douyin-scraping/`，与 `boss-recruiting` 共同由 `~/work/projects/skills/` 根仓库管理。迁移保留原有 Git 历史，项目仍维持独立的 `AGENTS.md`、CONTEXT、ADR、测试与 Skill 目录；知识库根级 `.agents/skills/douyin-video-reference` 继续使用软链接部署。

该选择统一个人 Skill 项目的版本管理和 GitHub 入口，代价是两个项目共享仓库级提交历史与远端权限。项目数据边界不变：评论原文继续只保存在本项目 `.scratch/`，并由 monorepo 根级 `.gitignore` 排除；不跨项目共享运行数据。

本决策仅取代 ADR 0003 与 0005 中关于物理开发目录的旧路径，其他安全边界和部署原则继续有效。回滚时可从迁移前提交切出独立仓库，并恢复知识库软链接。
