# BOSS 页面契约

## 已验证接口（2026-08-08）

- 联系人：`/wapi/zprelation/friend/getGeekFriendList.json`
- 联系人过滤索引：`/wapi/zprelation/friend/geekFilterByLabel`
- 联系人详情：`/wapi/zpchat/geek/getBossData`
- 历史消息：`/wapi/zpchat/geek/historyMsg`
- 进入会话：`/wapi/zpchat/session/geekEnter`（可能影响未读，当前同步不调用）
- 在线简历：`/wapi/zpgeek/resume/geek/preview/data.json`
- 附件简历清单：`/wapi/zpgeek/resume/sidebar.json`
- 附件简历下载：`https://docdownload.zhipin.com/wflow/zpgeek/download/download4geek?resumeId=<id>`

历史分页参数为 `bossId`、`maxMsgId`、`c`、`page`、`src` 与 `securityId`；响应使用 `hasMore` 和 `minMsgId` 继续向前翻页。

联系人列表依赖页面真实请求上下文，因此脚本刷新聊天页、持续滚动 `.user-list-content` 虚拟列表并从 CDP Network 响应捕获，而不是在 Node 中伪造登录请求。触底后仍需等待异步批次扩展滚动高度；以连续多轮无新增或带凭据联系人达到过滤索引总数为停止条件。历史消息在页面上下文中发起只读 fetch。

简历同步在临时后台 Target 打开 `/web/geek/resume`，捕获在线简历与附件清单的真实响应，再读取页面提供的附件下载链接；完成后关闭 Target。不得调用上传、编辑、删除、重命名、导出在线简历为附件或切换默认附件的操作。

## 页面变化

页面改版后优先更新 `scripts/lib/cdp.mjs` 的接口识别和 `scripts/lib/sync.mjs` 的字段适配。不要退回无边界的全页文本抓取。检测到非 JSON、登录跳转、空页却声明 `hasMore` 或分页超过安全上限时，将会话标记为 `partial` 并停止。

## 退出码

- `0`：成功；同步结果仍可能含 `partial` 会话，以 JSON 状态为准。
- `1`：参数、查询或本地处理错误。
- `2`：Chrome/CDP 不可达或缺少聊天页。
- `3`：登录、安全检查、验证码或风控。
- `4`：页面接口或 Schema 变化。
- `5`：CDP 页面执行错误。
