# skill 开发目录与应用目录分离，通过软链接部署

skill 以 `10-projects/douyin-scraping/` 为开发目录（源码、ADR、CONTEXT、测试），根级 `.agents/skills/douyin-video-reference` 为应用目录（agent 会话中可用）。部署用软链接指向项目内 `skill/douyin-video-reference/`，避免两份内容漂移（符合根级“不得维护复制版本”的约定）；修改只在项目内进行，根级即时生效。应用目录对 agent 只读，创建软链接需要用户授权一次。
