// 纯逻辑工具：不依赖 CDP/网络，可被测试直接覆盖。

export type Mode = "video" | "topic";

export interface ParsedArgs {
  help: boolean;
  mode: Mode;
  input: string;
  top: number;
  maxComments: number;
  withReplies: boolean;
  replyMinLike: number;
  maxExpand: number;
  port: number;
  outDir: string;
}

export const DEFAULT_TOP = 5;
export const MIN_TOP = 3;
export const MAX_TOP = 10;
export const DEFAULT_MAX_COMMENTS = 100;
export const DEFAULT_REPLY_MIN_LIKE = 3;
export const DEFAULT_MAX_EXPAND = 10;
export const DEFAULT_PORT = 9222;
export const MAX_VIDEO_VISITS = 15;

export function classifyInput(input: string): Mode {
  return /^https?:\/\//i.test(input) ? "video" : "topic";
}

export function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function slugify(s: string): string {
  return (
    s
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "untitled"
  );
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 返回 [min, max] 之间的随机整数（含端点）。 */
export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** 拟人化随机延时：偏态分布，多数落在偏小值、偶发长尾，更接近真人反应。 */
export function humanDelay(min: number, max: number): number {
  const span = max - min;
  return Math.round(min + span * Math.random() * Math.random());
}

export function timestamp(): string {
  const d = new Date();
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-` +
    `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  );
}

/** 解析“32”“1.0万”这类点赞数文本为数字。 */
export function parseLikeCount(s: string): number {
  if (!s) return 0;
  const m = s.trim().match(/^([\d.]+)\s*(万)?$/);
  if (!m) return 0;
  const n = Number.parseFloat(m[1]);
  if (!Number.isFinite(n)) return 0;
  return m[2] === "万" ? n * 10000 : n;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    return {
      help: true,
      mode: "topic",
      input: "",
      top: DEFAULT_TOP,
      maxComments: DEFAULT_MAX_COMMENTS,
      withReplies: false,
      replyMinLike: DEFAULT_REPLY_MIN_LIKE,
      maxExpand: DEFAULT_MAX_EXPAND,
      port: DEFAULT_PORT,
      outDir: "",
    };
  }

  const positional: string[] = [];
  let top = DEFAULT_TOP;
  let maxComments = DEFAULT_MAX_COMMENTS;
  let withReplies = false;
  let replyMinLike = DEFAULT_REPLY_MIN_LIKE;
  let maxExpand = DEFAULT_MAX_EXPAND;
  let port = DEFAULT_PORT;
  let outDir = "";

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const next = (): string => {
      const v = args[i + 1];
      if (v === undefined) throw new Error(`--${a} 需要参数`);
      i++;
      return v;
    };
    if (a === "--top") top = Number(next());
    else if (a === "--max-comments") maxComments = Number(next());
    else if (a === "--with-replies") withReplies = true;
    else if (a === "--reply-min-like") replyMinLike = Number(next());
    else if (a === "--max-expand") maxExpand = Number(next());
    else if (a === "--port") port = Number(next());
    else if (a === "--out") outDir = next();
    else if (a.startsWith("-")) throw new Error(`未知参数: ${a}`);
    else positional.push(a);
  }

  const input = positional.join(" ").trim();
  if (!input) throw new Error("缺少输入：请提供视频地址或主题词");
  if (!Number.isInteger(top)) throw new Error("--top 必须是整数");
  if (!Number.isInteger(maxComments)) throw new Error("--max-comments 必须是整数");
  if (!Number.isInteger(replyMinLike) || replyMinLike < 0) throw new Error("--reply-min-like 必须是非负整数");
  if (!Number.isInteger(maxExpand) || maxExpand < 1) throw new Error("--max-expand 必须是正整数");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("--port 必须是有效端口");

  return {
    help: false,
    mode: classifyInput(input),
    input,
    top: clamp(top, MIN_TOP, MAX_TOP),
    maxComments: Math.max(1, Math.trunc(maxComments)),
    withReplies,
    replyMinLike,
    maxExpand,
    port,
    outDir,
  };
}

export function usage(): string {
  return `usage: fetch.ts <视频地址|主题词> [options]

抓取指定抖音视频的评论，或按主题返回综合排序靠前的参考视频列表。

positional:
  <视频地址|主题词>        视频短链/完整页地址，或主题搜索词

options:
  --top N                 主题模式返回前 N 个（默认 ${DEFAULT_TOP}，范围 ${MIN_TOP}~${MAX_TOP}）
  --max-comments N        视频模式评论上限（默认 ${DEFAULT_MAX_COMMENTS}）
  --with-replies          视频模式：展开并抓取高赞评论的子回复（默认关闭）
  --reply-min-like N      高赞阈值：点赞数 >= N 的评论才展开子回复（默认 ${DEFAULT_REPLY_MIN_LIKE}，需与 --with-replies 同用）
  --max-expand N          单次任务最多展开的评论数（默认 ${DEFAULT_MAX_EXPAND}，防反爬限流）
  --port N                Chrome 调试端口（默认 ${DEFAULT_PORT}）
  --out DIR               输出目录（默认项目 .scratch/）
  --help                  显示本帮助

exit codes:
  0 成功
  1 参数错误
  2 Chrome/CDP 不可达（检查 --remote-debugging-port 与登录态）
  3 验证码/风控，已停止（请人工处理，不做绕过）
  4 页面结构/选择器失败（更新 scripts/selectors.ts）
  5 其他页面错误

examples:
  npx --yes tsx@4 scripts/fetch.ts "https://v.douyin.com/xxx/" --max-comments 80
  npx --yes tsx@4 scripts/fetch.ts "https://v.douyin.com/xxx/" --with-replies --reply-min-like 10
  npx --yes tsx@4 scripts/fetch.ts "AI 用不好" --top 5`;
}
