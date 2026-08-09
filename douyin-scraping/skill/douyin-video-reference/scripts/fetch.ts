// 主入口：抓评论（视频地址）或搜参考视频（主题）。
// 运行：npx --yes tsx@4 scripts/fetch.ts <地址|主题> [--top N] [--max-comments N]

import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import {
  CDPConnection,
  CDPError,
  createPage,
  evaluate,
  getBrowserWsUrl,
  navigate,
  waitForReady,
} from "./cdp.ts";
import { CAPTCHA_URL_PATTERN, SELECTORS, VIDEO_ID_PATTERN } from "./selectors.ts";
import {
  clamp,
  humanDelay,
  MAX_VIDEO_VISITS,
  parseArgs,
  parseLikeCount,
  randInt,
  sleep,
  slugify,
  timestamp,
  usage,
} from "./util.ts";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..", "..", "..");
const DEFAULT_SCRATCH = path.join(PROJECT_ROOT, ".scratch");

function diag(msg: string): void {
  process.stderr.write(`[fetch] ${msg}\n`);
}

function out(obj: unknown): void {
  process.stdout.write(`${JSON.stringify(obj, null, 2)}\n`);
}

function fail(e: unknown): never {
  if (e instanceof CDPError) {
    diag(e.message);
    process.exit(e.exitCode);
  }
  if (e instanceof Error) {
    diag(e.message);
    process.exit(5);
  }
  diag(String(e));
  process.exit(5);
}

const CAPTCHA_CHECK = `(() => {
  const sels = ${JSON.stringify(SELECTORS.captcha)};
  const hitSel = sels.some(s => {
    const el = document.querySelector(s);
    if (!el) return false;
    if (el.tagName === "IFRAME") {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }
    return true;
  });
  const text = document.body?.innerText ?? "";
  const textHit = /验证码|安全验证|拖动滑块|滑动验证/i.test(text);
  const urlHit = ${"/" + CAPTCHA_URL_PATTERN.source + "/i"}.test(location.href);
  return { hit: Boolean(hitSel || textHit || urlHit), url: location.href };
})()`;

async function checkCaptcha(conn: CDPConnection, sessionId: string): Promise<void> {
  const r = (await evaluate(conn, sessionId, CAPTCHA_CHECK)) as { hit: boolean; url: string };
  if (r.hit) {
    // 页面加载期可能瞬态出现验证组件：间隔后复检，持续命中才算风控
    await sleep(1500);
    const r2 = (await evaluate(conn, sessionId, CAPTCHA_CHECK)) as { hit: boolean; url: string };
    if (!r2.hit) return;
    throw new CDPError(`检测到验证码/风控（当前页面: ${r.url}），已停止。请人工处理，本工具不做绕过。`, 3);
  }
}

const METRICS_EXPR = `(() => {
  const pick = sel => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const direct = (el.innerText ?? "").trim();
    if (direct) return direct;
    const num = [...el.querySelectorAll("span")]
      .map(s => (s.textContent ?? "").trim())
      .find(t => /^[0-9]/.test(t));
    return num ?? null;
  };
  return {
    metrics: {
      like: pick(${JSON.stringify(SELECTORS.videoLike)}),
      comment: pick(${JSON.stringify(SELECTORS.videoComment)}),
      collect: pick(${JSON.stringify(SELECTORS.videoCollect)}),
      share: pick(${JSON.stringify(SELECTORS.videoShare)}),
    },
    publishTime: pick(${JSON.stringify(SELECTORS.videoPublishTime)}),
  };
})()`;

async function extractMetrics(
  conn: CDPConnection,
  sessionId: string,
): Promise<{ metrics: Record<string, string | null>; publishTime: string | null }> {
  return (await evaluate(conn, sessionId, METRICS_EXPR)) as unknown as {
    metrics: Record<string, string | null>;
    publishTime: string | null;
  };
}

const META_RE = /^(?:[0-9]+(?:\.[0-9]+)?万?|[0-9]+|分享|回复|展开\s*\d+\s*条回复|作者赞过|[\d.]+(?:分钟|小时|天|周|月|年)前(?:·.*)?)$/;

const PARSE_ITEM_FN = `const parseItem = el => {
  const all = (el.innerText ?? "").split("\\n").map(s => s.trim()).filter(Boolean).filter(l => l !== "..." && l !== "…");
  if (!all.length) return null;
  const nickname = all[0];
  const contentLines = [];
  const metaRe = ${"/" + META_RE.source + "/"};
  for (const l of all.slice(1)) { if (metaRe.test(l)) break; contentLines.push(l); }
  const content = contentLines.join(" ");
  if (!content) return null;
  const likeLine = all.slice(1).find(l => /^[0-9]+(?:\\.[0-9]+)?万?$/.test(l)) ?? "";
  const replyLine = all.find(l => /^展开\\s*\\d+\\s*条回复$/.test(l)) ?? "";
  const replyTotal = replyLine ? Number(replyLine.match(/\\d+/)?.[0] ?? 0) : 0;
  return { nickname, content, like: likeLine, replyTotal };
};`;

const TOP_COMMENTS_EXPR = `(() => {
  const itemSel = ${JSON.stringify(SELECTORS.commentItem)};
  ${PARSE_ITEM_FN}
  const items = [...document.querySelectorAll(itemSel)].filter(el => !el.parentElement?.closest(itemSel));
  const seen = new Set();
  const out = [];
  items.forEach((el, idx) => {
    const c = parseItem(el);
    if (!c || seen.has(c.content)) return;
    seen.add(c.content);
    out.push({ ...c, index: idx });
  });
  return out;
})()`;

const REPLIES_EXPR = `(() => {
  const itemSel = ${JSON.stringify(SELECTORS.commentItem)};
  ${PARSE_ITEM_FN}
  const items = [...document.querySelectorAll(itemSel)].filter(el => !el.parentElement?.closest(itemSel));
  const seen = new Set();
  const out = [];
  items.forEach((el, idx) => {
    const c = parseItem(el);
    if (!c || seen.has(c.content)) return;
    seen.add(c.content);
    const replies = [...el.querySelectorAll(itemSel)]
      .filter(r => r.parentElement?.closest(itemSel) === el)
      .map(parseItem)
      .filter(r => Boolean(r))
      .map((r, i) => ({ ...r, index: i }));
    out.push({ ...c, index: idx, replies });
  });
  return out;
})()`;

function expandExpr(contentPrefix: string): string {
  return `(async () => {
    const itemSel = ${JSON.stringify(SELECTORS.commentItem)};
    const target = [...document.querySelectorAll(itemSel)]
      .filter(el => !el.parentElement?.closest(itemSel))
      .find(e => (e.innerText ?? "").includes(${JSON.stringify(contentPrefix)}));
    if (!target) return null;
    target.scrollIntoView({ block: "center" });
    await new Promise(r => setTimeout(r, 800));
    const btn = [...target.querySelectorAll("button,div[role=\\"button\\"],span[role=\\"button\\"]")]
      .find(b => /^展开\\s*\\d+\\s*条回复$|^展开更多$/.test((b.innerText ?? "").trim()));
    if (!btn) return null;
    const r = btn.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`;
}

function hasExpandBtnExpr(contentPrefix: string): string {
  return `(() => {
    const itemSel = ${JSON.stringify(SELECTORS.commentItem)};
    const target = [...document.querySelectorAll(itemSel)]
      .filter(el => !el.parentElement?.closest(itemSel))
      .find(e => (e.innerText ?? "").includes(${JSON.stringify(contentPrefix)}));
    if (!target) return false;
    return [...target.querySelectorAll("button,div[role=\\"button\\"],span[role=\\"button\\"]")]
      .some(b => /^展开\\s*\\d+\\s*条回复$|^展开更多$/.test((b.innerText ?? "").trim()));
  })()`;
}

async function humanClick(conn: CDPConnection, sessionId: string, x: number, y: number): Promise<void> {
  // 模拟真人鼠标：从目标附近随机起点，经带抖动中间点移动到目标，再按下/抬起
  const steps = 3 + Math.floor(Math.random() * 3);
  const startX = x + Math.round((Math.random() - 0.5) * 40);
  const startY = y + Math.round((Math.random() - 0.5) * 40);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = Math.round(startX + (x - startX) * t + (Math.random() - 0.5) * 8);
    const py = Math.round(startY + (y - startY) * t + (Math.random() - 0.5) * 8);
    await conn.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py }, sessionId);
    await sleep(randInt(20, 80));
  }
  await conn.send(
    "Input.dispatchMouseEvent",
    { type: "mousePressed", x, y, button: "left", clickCount: 1 },
    sessionId,
  );
  await sleep(randInt(40, 120));
  await conn.send(
    "Input.dispatchMouseEvent",
    { type: "mouseReleased", x, y, button: "left", clickCount: 1 },
    sessionId,
  );
}

const SEARCH_LINKS_EXPR = `(() => {
  const links = [...document.querySelectorAll(${JSON.stringify(SELECTORS.searchVideoLink)})];
  const seen = new Set();
  const out = [];
  for (const a of links) {
    const href = a.href;
    const m = href.match(${JSON.stringify(VIDEO_ID_PATTERN.source)});
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const title = a.getAttribute("title") ?? a.textContent?.trim() ?? "";
    out.push({ href, videoId: m[1], title: title.slice(0, 120) });
  }
  return out;
})()`;

async function scrollToBottom(
  conn: CDPConnection,
  sessionId: string,
  delayMs: number,
  commentMode: boolean,
): Promise<void> {
  if (commentMode) {
    await evaluate(
      conn,
      sessionId,
      `(() => {
        const list = document.querySelector(${JSON.stringify(SELECTORS.commentList)});
        const targets = [];
        let el = list;
        while (el && el !== document.body) {
          const s = getComputedStyle(el);
          if ((s.overflowY === "auto" || s.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 40) {
            targets.push(el);
          }
          el = el.parentElement;
        }
        for (const t of targets) t.scrollTop = t.scrollHeight;
        window.scrollTo(0, document.body.scrollHeight);
        const more = document.querySelector(${JSON.stringify(SELECTORS.commentMore)});
        let clickedMore = false;
        if (more) { more.click(); clickedMore = true; }
        return { scrolled: targets.length, clickedMore };
      })()`,
    );
  } else {
    await evaluate(conn, sessionId, "window.scrollTo(0, document.body.scrollHeight)");
  }
  await sleep(delayMs);
}

async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    diag(`${label} 失败，重试一次: ${e instanceof Error ? e.message : String(e)}`);
    await sleep(randInt(2000, 4000));
    return await fn();
  }
}

interface Comment {
  nickname: string;
  content: string;
  like: string;
  replyTotal: number;
  replies: Comment[];
}

async function scrapeVideo(
  conn: CDPConnection,
  sessionId: string,
  url: string,
  maxComments: number,
  withReplies: boolean,
  replyMinLike: number,
  maxExpand: number,
  outDir: string,
): Promise<void> {
  diag(`打开视频: ${url}`);
  await navigate(conn, sessionId, url);
  await waitForReady(conn, sessionId);
  await sleep(randInt(2000, 5000));
  await checkCaptcha(conn, sessionId);

  const finalUrl = (await evaluate(conn, sessionId, "location.href")) as string;
  const { metrics, publishTime } = await extractMetrics(conn, sessionId);
  diag(`页面: ${finalUrl}`);
  diag(`互动指标: ${JSON.stringify(metrics)}`);
  diag(`发布时间: ${publishTime}`);

  const comments: Comment[] = [];
  let noGrowth = 0;
  const target = Math.min(maxComments, 500);
  while (comments.length < target && noGrowth < 3) {
    const before = comments.length;
    await scrollToBottom(conn, sessionId, humanDelay(1000, 2500), true);
    await checkCaptcha(conn, sessionId);
    const batch = (await evaluate(conn, sessionId, TOP_COMMENTS_EXPR)) as Comment[];
    comments.length = 0;
    comments.push(...batch);
    diag(`评论累计: ${comments.length}`);
    noGrowth = comments.length <= before ? noGrowth + 1 : 0;
  }

  let finalComments: Comment[] = [];
  if (withReplies) {
    let expanded = 0;
    for (let i = 0; i < comments.length; i++) {
      const c = comments[i];
      if (c.replyTotal > 0 && parseLikeCount(c.like) >= replyMinLike) {
        if (expanded >= maxExpand) {
          diag(`已达单次展开上限 ${maxExpand}，停止展开子回复`);
          break;
        }
        expanded++;
        diag(`展开评论 ${i + 1}/${comments.length} 的子回复（赞 ${c.like}，${c.replyTotal} 条）`);
        const prefix = c.content.slice(0, 20);
        for (let attempt = 0; attempt < 3; attempt++) {
          const coords = (await evaluate(conn, sessionId, expandExpr(prefix))) as {
            x: number;
            y: number;
          } | null;
          if (!coords) break;
          await humanClick(conn, sessionId, coords.x, coords.y);
          await sleep(humanDelay(1000, 2500));
          await checkCaptcha(conn, sessionId);
          const still = (await evaluate(conn, sessionId, hasExpandBtnExpr(prefix))) as boolean;
          if (!still) break;
        }
      }
    }
    finalComments = (await evaluate(conn, sessionId, REPLIES_EXPR)) as Comment[];
  } else {
    finalComments = comments.map((c) => ({ ...c, replies: [] }));
  }

  const file = path.join(
    outDir,
    `${timestamp()}-video-${slugify(finalUrl.match(VIDEO_ID_PATTERN)?.[1] ?? "video")}.json`,
  );
  fs.writeFileSync(
    file,
    JSON.stringify({ capturedAt: new Date().toISOString(), finalUrl, publishTime, metrics, comments: finalComments }, null, 2),
    "utf8",
  );
  diag(`评论原文已写入: ${file}`);

  out({
    mode: "video",
    input: url,
    finalUrl,
    publishTime,
    metrics,
    commentCount: finalComments.length,
    replyCount: finalComments.reduce((n, c) => n + c.replies.length, 0),
    outputFile: file,
  });
}

interface SearchItem {
  href: string;
  videoId: string;
  title: string;
  metrics?: Record<string, string | null>;
  publishTime?: string | null;
}

async function searchTopic(
  conn: CDPConnection,
  sessionId: string,
  topic: string,
  top: number,
): Promise<void> {
  const searchUrl = `https://www.douyin.com/search/${encodeURIComponent(topic)}?type=video`;
  diag(`搜索: ${searchUrl}`);
  await navigate(conn, sessionId, searchUrl);
  await waitForReady(conn, sessionId);
  await sleep(randInt(2000, 5000));

  const candidates: SearchItem[] = [];
  let noGrowth = 0;
  while (candidates.length < top && noGrowth < 4) {
    await checkCaptcha(conn, sessionId);
    const before = candidates.length;
    const items = (await evaluate(conn, sessionId, SEARCH_LINKS_EXPR)) as SearchItem[];
    candidates.length = 0;
    candidates.push(...items);
    diag(`搜索候选累计: ${candidates.length}`);
    noGrowth = candidates.length <= before ? noGrowth + 1 : 0;
    if (candidates.length < top) {
      await scrollToBottom(conn, sessionId, randInt(2000, 5000), false);
    }
  }

  if (candidates.length === 0) {
    throw new CDPError("未找到搜索结果：页面结构可能已变化，请更新 scripts/selectors.ts 后重试", 4);
  }

  const selected = candidates.slice(0, top);
  const results: SearchItem[] = [];
  const failures: Array<{ href: string; reason: string }> = [];
  const visits = Math.min(selected.length, MAX_VIDEO_VISITS);

  for (let i = 0; i < visits; i++) {
    const item = selected[i];
    diag(`(${i + 1}/${visits}) 获取互动数: ${item.href}`);
    try {
      const metrics = await withRetry(
        async () => {
          await navigate(conn, sessionId, item.href);
          await waitForReady(conn, sessionId);
          await sleep(randInt(2000, 5000));
          await checkCaptcha(conn, sessionId);
          return await extractMetrics(conn, sessionId);
        },
        `视频 ${item.videoId}`,
      );
      results.push({ ...item, metrics: metrics.metrics, publishTime: metrics.publishTime });
    } catch (e) {
      failures.push({ href: item.href, reason: e instanceof Error ? e.message : String(e) });
      diag(`跳过 ${item.videoId}: ${failures[failures.length - 1].reason}`);
    }
  }

  out({
    mode: "topic",
    topic,
    count: results.length,
    top: results,
    failures,
  });
}

async function main(): Promise<void> {
  let args;
  try {
    args = parseArgs(process.argv);
  } catch (e) {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n\n`);
    process.stderr.write(`${usage()}\n`);
    process.exit(1);
  }

  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const outDir = args.outDir || DEFAULT_SCRATCH;
  fs.mkdirSync(outDir, { recursive: true });

  diag("连接 Chrome 调试端口…");
  const wsUrl = await getBrowserWsUrl(args.port);
  const conn = await CDPConnection.connect(wsUrl);
  try {
    const page = await createPage(conn);
    await conn.send("Page.enable", {}, page.sessionId);
    await conn.send("Runtime.enable", {}, page.sessionId);

    if (args.mode === "video") {
      await scrapeVideo(
        conn,
        page.sessionId,
        args.input,
        args.maxComments,
        args.withReplies,
        args.replyMinLike,
        args.maxExpand,
        outDir,
      );
    } else {
      await searchTopic(conn, page.sessionId, args.input, clamp(args.top, 3, 10));
    }
  } finally {
    conn.close();
  }
}

main().catch(fail);
