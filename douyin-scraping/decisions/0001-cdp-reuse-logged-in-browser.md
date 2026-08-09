# 用 CDP 接管已登录的日常 Chrome 获取他人视频评论

抖音开放平台没有读取“他人视频”评论的公开 API（官方接口只覆盖授权用户自己的公开视频），而业务选题参考恰恰需要看别人的视频，因此决定：用 CDP 连接用户本机已登录抖音的日常 Chrome（`--remote-debugging-port`），抓取网页可见的评论与互动数据。备选方案已评估：官方 API 不覆盖他人视频；Playwright 持久化 profile 需单独登录且维护成本高；手动收集无法自动化。登录态是评论可见性的硬前提，脚本只能在用户本机、Chrome 以调试端口运行时工作，且需要用户手动启动 Chrome。

**落地修订（2026-08-06）**：实际环境为 WSL2，机器上只有 Windows 侧的 Chrome。由于日常 Chrome 常驻运行（单实例无法再挂调试端口），实际启动一个**专用 profile 实例**（`C:\Users\NINGMEI\AppData\Local\Google\Chrome\User Data\DouyinScraping`）并带 `--remote-debugging-port=9222`；WSL 为镜像网络，`127.0.0.1:9222` 可直接访问 Windows Chrome。登录态保存在该专用 profile 中，供后续复用；启动命令见 `scripts/launch-wsl-chrome.sh`。
