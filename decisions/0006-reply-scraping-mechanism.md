# 子回复抓取：可信点击 + 阈值/上限 + 分层 JSON

高赞评论的子回复对分析有价值（回复里常藏真实问题），但抖音的“展开回复”按钮校验 `isTrusted`，JS 的 `.click()` 无效，必须用 CDP `Input.dispatchMouseEvent` 可信输入点击；展开后回复渲染为父条目内部的嵌套 `comment-item`，JSON 按 `comments[].replies[]` 分层。展开为尽力而为：默认只展开点赞 ≥ 3 的评论（`--reply-min-like`），单次最多展开 10 条（`--max-expand`），每条最多点 3 次“展开更多”；虚拟列表会在滚动时回收已展开的回复，`replyTotal` 与实际抓取数可能不一致。备选“全量展开所有回复”被否：反爬风险与时间成本高、增量价值低。
