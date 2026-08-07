# 脚本用 TypeScript，通过 npx tsx 运行，skill 内零捆绑依赖

仓库现有脚本以 Python 为主，但本 skill 决定用 TypeScript，并按官方推荐的 npx 模式运行：不捆绑 node_modules、不写 package.json、无构建步骤，`npx --yes tsx@4 scripts/fetch.ts` 按需下载并缓存 tsx；CDP 客户端只用 Node 内置的 fetch 与 WebSocket，零第三方依赖。备选：Python + vendored websocket-client（引入捆绑包）、Python 纯标准库手写 WebSocket（脆弱且需自行维护协议细节）。运行时要求 Node.js ≥ 18（本机为 24），将在 SKILL.md 的 compatibility 字段声明。
