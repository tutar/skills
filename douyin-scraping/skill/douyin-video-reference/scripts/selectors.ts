// 抖音网页选择器集中管理。抖音改版后优先更新这里。
// 维护说明见 references/site-structure.md。

export const SELECTORS = {
  // 视频详情页互动指标
  videoLike: '[data-e2e="video-player-digg"]',
  videoComment: '[data-e2e="feed-comment-icon"]',
  videoCollect: '[data-e2e="video-player-collect"]',
  videoShare: '[data-e2e="video-player-share"]',
  videoPublishTime: '[data-e2e="detail-video-publish-time"]',

  // 评论区
  commentItem: '[data-e2e="comment-item"]',
  commentList: '[data-e2e="comment-list"]',
  commentMore: '[data-e2e="video-comment-more"]',

  // 搜索页结果（视频链接）
  searchVideoLink: 'a[href*="/video/"]',

  // 验证码/风控指示
  captcha: [
    '#captcha_container',
    '.captcha_verify_container',
    '[data-e2e="captcha"]',
    'iframe[src*="captcha"]',
  ],
} as const;

export const CAPTCHA_URL_PATTERN = /captcha|verify/i;

export const VIDEO_ID_PATTERN = /\/video\/([^/?]+)/;
