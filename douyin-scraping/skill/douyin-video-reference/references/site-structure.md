# 抖音网页结构与抓取边界说明

## 页面结构（基于网页版常规 DOM，选择器见 scripts/selectors.ts）

- **视频详情页**（`www.douyin.com/video/<id>`）：互动按钮为 `data-e2e="video-player-digg"`（点赞）、`feed-comment-icon`（评论）、`video-player-collect`（收藏）、`video-player-share`（分享），数字取按钮内 `innerText`，如 `1.0万`、`373`。
- **发布时间**：`data-e2e="detail-video-publish-time"`，文本形如 `发布时间：2026-07-20 17:39`；主题模式逐条访问视频页时一并采集，用于区分“热点新视频”与“长尾老视频”（同点赞量时间语境不同）。
- **评论区**：条目为 `data-e2e="comment-item"`（嵌套回复也是同一 data-e2e，父条目的 `innerText` 会包含回复文本，正文按“昵称行之后、第一条元信息行之前”截断）；列表容器 `data-e2e="comment-list"` 本身不可滚动，真正可滚动的是它的祖先容器；加载更多入口为 `data-e2e="video-comment-more"`，需点击触发。
- **子回复（--with-replies）**：高赞评论的“展开N条回复 / 展开更多”按钮**不能用 JS click 触发**（页面校验 `isTrusted`），必须用 CDP `Input.dispatchMouseEvent`（可信输入）按按钮坐标点击；展开后回复渲染为父条目内部的嵌套 `comment-item`，JSON 按 `comments[].replies[]` 分层。展开为尽力而为：个别评论可能只抓到部分回复（虚拟列表/加载限制），`replyTotal` 与 `replies` 数量可能不一致，昵称偶现 `##` 占位。
- **搜索页**（`www.douyin.com/search/<词>?type=video`）：结果以“综合排序”加载，链接为指向 `/video/<id>` 的锚点；滚动触发分页加载。

## 已知不稳定点

- 抖音前端改版频繁，`data-e2e` 属性可能改名或移除；抓取失败且退出码为 4 时，先用 Chrome 打开页面、F12 检查元素，再更新 `scripts/selectors.ts`。
- 播放量对“他人视频”不可见；本工具只采集页面可见的点赞/评论/收藏/分享，作为参考信号，不等于平台真实热度。
- 评论为滚动加载，脚本最多累计 500 条或达到 `--max-comments` 上限；热门视频评论可能远多于抓取量。
- 抖音风控组件（`rc-verifycenter/rmc-nocaptcha`）会预埋在页面 DOM 中但不一定弹出；验证码检测要求 iframe 实际可见或正文出现验证文案，避免把预埋组件误判为风控。
- 2026-08-06 已用真实视频（`7664542630635146746`）验证：互动数、评论滚动加载（配合 `video-comment-more`）、按行解析正文均正常；选择器按上述实测结构维护。
- 2026-08-06 已验证 `--with-replies`：高赞评论子回复可通过可信点击展开并按层级写入 JSON（148 顶层评论 / 57 子回复的实测样例）；展开循环最多 3 次点击。
- 2026-08-06 已加入发布时间字段与评论 `index`（列表索引，用于分析报告回源：`[视频 URL · 第 N 条评论]`）。

## 风控与合规边界

- 只在本机、以用户已登录的日常 Chrome 运行；不做无头浏览器、多账号、代理池、验证码绕过；
- 检测到验证码/风控立即停止（退出码 3），请人工完成验证后重试；
- 评论原文属他人个人信息，只写入 `.scratch/`（gitignore），agent 只输出摘要与聚类，不写入知识库或 Git；
- 单次会话访问视频页上限为 15；请求间有随机延时（评论加载 1~2.5s，其余 2~5s）。
- 拟人化策略（2026-08-06 加入）：延时用偏态分布（`humanDelay`，多数偏短、偶发长尾，更接近真人反应）；展开点击前先发送带抖动的 `mouseMoved` 轨迹再按下/抬起；子回复展开有单次上限 `--max-expand`（默认 10）。这些是“更像人”的优化，不做任何绕过。
- 子回复阈值 `--reply-min-like` 默认 3 赞（2026-08-06 调整），配合展开上限控制单次任务规模。

## 决策依据

- 为什么用 CDP 接管日常 Chrome：见 `decisions/0001-cdp-reuse-logged-in-browser.md`；
- 为什么主题排序只用平台综合排序：见 `decisions/0004-platform-ranking-only.md`；
- 数据边界：见 `decisions/0003-comment-data-boundary.md`。

## 环境：WSL2 + Windows Chrome

- 本机是 WSL2（镜像网络），Windows Chrome 位于 `/mnt/c/Program Files/Google/Chrome/Application/chrome.exe`；
- 日常 Chrome 常驻时无法再挂调试端口（单实例），因此使用专用 profile（`C:\Users\NINGMEI\AppData\Local\Google\Chrome\User Data\DouyinScraping`）启动；
- 一键启动：`bash scripts/launch-wsl-chrome.sh`（幂等：端口已在监听时直接提示已就绪）；
- WSL 内 `127.0.0.1:9222` 即 Windows Chrome 的调试端口；`/json/version` 返回的 `webSocketDebuggerUrl` 可直接连接，无需改写 host。
