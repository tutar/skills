import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clamp,
  classifyInput,
  DEFAULT_MAX_COMMENTS,
  DEFAULT_TOP,
  MAX_TOP,
  MIN_TOP,
  parseArgs,
  parseLikeCount,
  randInt,
  slugify,
} from "../skill/douyin-video-reference/scripts/util.ts";

test("classifyInput: URL 判定为 video，其余为 topic", () => {
  assert.equal(classifyInput("https://v.douyin.com/abc/"), "video");
  assert.equal(classifyInput("http://www.douyin.com/video/123"), "video");
  assert.equal(classifyInput("AI 用不好"), "topic");
  assert.equal(classifyInput("四象限 人机协作"), "topic");
});

test("clamp: 越界与非法值", () => {
  assert.equal(clamp(1, MIN_TOP, MAX_TOP), MIN_TOP);
  assert.equal(clamp(99, MIN_TOP, MAX_TOP), MAX_TOP);
  assert.equal(clamp(5, MIN_TOP, MAX_TOP), 5);
  assert.equal(clamp(Number.NaN, MIN_TOP, MAX_TOP), MIN_TOP);
  assert.equal(clamp(4.9, MIN_TOP, MAX_TOP), 4);
});

test("slugify: 去符号、转小写、限长", () => {
  assert.equal(slugify("  AI 用不好  "), "ai-用不好");
  assert.equal(slugify("https://v.douyin.com/abc/"), "https-v-douyin-com-abc");
  assert.ok(slugify("a".repeat(100)).length <= 48);
  assert.equal(slugify("!!!"), "untitled");
});

test("parseArgs: 默认值与边界", () => {
  const args = parseArgs(["node", "fetch.ts", "AI 用不好"]);
  assert.equal(args.mode, "topic");
  assert.equal(args.input, "AI 用不好");
  assert.equal(args.top, DEFAULT_TOP);
  assert.equal(args.maxComments, DEFAULT_MAX_COMMENTS);

  const clamped = parseArgs(["node", "fetch.ts", "主题", "--top", "99"]);
  assert.equal(clamped.top, MAX_TOP);

  const video = parseArgs([
    "node",
    "fetch.ts",
    "https://v.douyin.com/abc/",
    "--max-comments",
    "80",
    "--top",
    "3",
  ]);
  assert.equal(video.mode, "video");
  assert.equal(video.maxComments, 80);

  const help = parseArgs(["node", "fetch.ts", "--help"]);
  assert.equal(help.help, true);
});

test("parseArgs: 空参数返回帮助，非法参数报错", () => {
  assert.equal(parseArgs(["node", "fetch.ts"]).help, true);
  assert.throws(() => parseArgs(["node", "fetch.ts", "--top", "abc"]));
  assert.throws(() => parseArgs(["node", "fetch.ts", "--unknown"]));
});

test("parseArgs: 子回复参数", () => {
  const a = parseArgs(["node", "fetch.ts", "url", "--with-replies", "--reply-min-like", "10"]);
  assert.equal(a.withReplies, true);
  assert.equal(a.replyMinLike, 10);
  const b = parseArgs(["node", "fetch.ts", "url"]);
  assert.equal(b.withReplies, false);
  assert.equal(b.replyMinLike, 3);
  assert.throws(() => parseArgs(["node", "fetch.ts", "url", "--reply-min-like", "-1"]));

  const c = parseArgs(["node", "fetch.ts", "url", "--max-expand", "5"]);
  assert.equal(c.maxExpand, 5);
  assert.equal(parseArgs(["node", "fetch.ts", "url"]).maxExpand, 10);
  assert.throws(() => parseArgs(["node", "fetch.ts", "url", "--max-expand", "0"]));
});

test("parseLikeCount: 数字与万", () => {
  assert.equal(parseLikeCount("32"), 32);
  assert.equal(parseLikeCount("1.0万"), 10000);
  assert.equal(parseLikeCount("2735"), 2735);
  assert.equal(parseLikeCount(""), 0);
  assert.equal(parseLikeCount("abc"), 0);
});

test("randInt: 结果在闭区间内", () => {
  for (let i = 0; i < 100; i++) {
    const v = randInt(1000, 2500);
    assert.ok(v >= 1000 && v <= 2500);
  }
});
