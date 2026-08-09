---
status: accepted
---

# 通过用户已登录的本机 Chrome 访问 BOSS

项目在 WSL2 中通过 CDP 连接用户显式启动且已登录的 Windows Chrome，而不保存账号密码、导出 Cookie 或实现独立登录客户端。该选择复用真实页面协议和人工安全验证，代价是依赖 Chrome、页面结构与平台风控；遇到登录失效或验证码时必须暂停，不能绕过。多个 Skill 可共享 `C:\Users\NINGMEI\AppData\Local\cdp-data` 与 9222 端口，但本项目只接管 `zhipin.com` Target。

## Consequences

历史同步可能因打开 Conversation 而改变未读状态，因此系统先保存 Unread Snapshot，并明确不承诺维持网页未读状态。未来发送消息、搜索岗位或投递简历不能从当前读取权限推导授权，必须另行设计和确认。
