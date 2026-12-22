'use strict';

const fs = require('node:fs');

const { launchBrowser } = require('./browser');
const { parseNetscapeCookies } = require('./cookies');
const { AppError } = require('./util');

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';

function parseYoutubeUrl(raw) {
  let parsed;
  try {
    parsed = new URL(String(raw || ''));
  } catch {
    throw new AppError('USAGE', `Invalid URL: ${raw}`);
  }
  const host = parsed.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    if (id) return { kind: 'watch', videoId: id, url: `https://www.youtube.com/watch?v=${id}` };
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch' && parsed.searchParams.get('v')) {
      const id = parsed.searchParams.get('v');
      return { kind: 'watch', videoId: id, url: `https://www.youtube.com/watch?v=${id}` };
    }
    const shorts = parsed.pathname.match(/^\/shorts\/([A-Za-z0-9_-]+)/);
    if (shorts) {
      return { kind: 'shorts', videoId: shorts[1], url: `https://www.youtube.com/shorts/${shorts[1]}` };
    }
  }
  throw new AppError(
    'USAGE',
    `Not a supported YouTube URL: ${raw}`,
    'Use a youtube.com/watch?v=..., youtube.com/shorts/... or youtu.be/... URL.'
  );
}

async function dismissConsent(page) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const clicked = await page.evaluate(() => {
      const candidates = [...document.querySelectorAll('button, tp-yt-paper-button, yt-button-shape button, a[role="button"]')];
      for (const element of candidates) {
        const label = `${element.innerText || ''} ${element.getAttribute('aria-label') || ''}`.trim();
        if (/reject all/i.test(label) || /^decline/i.test(label) || /no thanks/i.test(label)) {
          element.click();
          return label.slice(0, 80);
        }
      }
      return null;
    }).catch(() => null);
    if (clicked) {
      await page.waitForTimeout(1200);
      return clicked;
    }
    await page.waitForTimeout(500);
  }
  return null;
}

async function detectBlocker(page) {
  return page.evaluate(() => {
    const text = document.body ? document.body.innerText : '';
    if (/confirm you(?:'|’)re not a bot/i.test(text) || /Sign in to confirm/i.test(text)) {
      return {
        code: 'BOT_CHECK',
        message: 'YouTube is showing "Sign in to confirm you\'re not a bot" instead of comments.'
      };
    }
    if (/This content isn(?:'|’)t available|Video unavailable|This video is unavailable/i.test(text)) {
      return { code: 'VIDEO_UNAVAILABLE', message: 'YouTube says this video is unavailable from here.' };
    }
    if (/Comments are turned off/i.test(text)) {
      return { code: 'COMMENTS_DISABLED', message: 'Comments are turned off for this video.' };
    }
    return null;
  }).catch(() => null);
}

function blockerToError(blocker) {
  const hint =
    'Export YouTube cookies to a Netscape cookies.txt and pass --cookies, try --proxy, or use --input comments.json for offline rendering.';
  if (blocker.code === 'BOT_CHECK') {
    return new AppError('BOT_CHECK', blocker.message, hint);
  }
  if (blocker.code === 'VIDEO_UNAVAILABLE') {
    return new AppError('VIDEO_UNAVAILABLE', blocker.message, 'Check the URL or try --cookies/--proxy.');
  }
  if (blocker.code === 'COMMENTS_DISABLED') {
    return new AppError('COMMENTS_DISABLED', blocker.message, 'Pick a video with comments enabled.');
  }
  return new AppError('YOUTUBE_ERROR', blocker.message, hint);
}

async function waitForComments(page, timeoutMs, { shorts }) {
  const start = Date.now();
  let triedShortsButton = false;
  while (Date.now() - start < timeoutMs) {
    const blocker = await detectBlocker(page);
    if (blocker) return { blocker };
    const state = await page.evaluate(() => ({
      threads: document.querySelectorAll('ytd-comment-thread-renderer').length,
      hasCommentsContainer: Boolean(document.querySelector('#comments, ytd-comments'))
    }));
    if (state.threads > 0) return { state };
    if (shorts && !triedShortsButton) {
      const clicked = await page.evaluate(() => {
        const button = document.querySelector('#comments-button button, #comments-button, button[aria-label*="comments" i]');
        if (!button) return false;
        button.click();
        return true;
      }).catch(() => false);
      if (clicked) triedShortsButton = true;
    }
    await page.waitForTimeout(700);
  }
  return { blocker: await detectBlocker(page) };
}

async function applySort(page, sort) {
  const wanted = sort === 'newest' ? 'newest' : 'top';
  try {
    const opened = await page.evaluate(() => {
      const button = document.querySelector(
        'ytd-comments-header-renderer #sort-menu button, ytd-comments-header-renderer #sort-menu yt-button-shape button, ytd-comments-header-renderer #sort-menu'
      );
      if (!button) return false;
      button.click();
      return true;
    });
    if (!opened) return null;
    await page.waitForTimeout(600);
    const label = await page.evaluate((wantedSort) => {
      const matcher = wantedSort === 'newest' ? /newest/i : /top/i;
      const items = [
        ...document.querySelectorAll('yt-sort-menu a, ytd-sort-menu a, yt-sort-menu tp-yt-paper-item, tp-yt-paper-item, yt-dropdown-menu a')
      ];
      for (const item of items) {
        const text = (item.innerText || item.textContent || '').trim();
        if (matcher.test(text)) {
          item.click();
          return text;
        }
      }
      return null;
    }, wanted);
    if (label) await page.waitForTimeout(1200);
    return label;
  } catch {
    return null;
  }
}

async function scrollComments(page, fraction = 0.85) {
  await page.evaluate((ratio) => {
    const thread = document.querySelector('ytd-comment-thread-renderer');
    let node = thread ? thread.parentElement : null;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 20) {
        node.scrollBy(0, Math.max(node.clientHeight * ratio, 500));
        return;
      }
      node = node.parentElement;
    }
    window.scrollBy(0, Math.max(window.innerHeight * ratio, 600));
  }, fraction).catch(() => {});
}

async function loadThreads(page, maxComments, deadline) {
  let previous = -1;
  let stagnant = 0;
  for (let round = 0; round < 100 && Date.now() < deadline; round++) {
    const count = await page.evaluate(() => document.querySelectorAll('ytd-comment-thread-renderer').length);
    if (count >= maxComments) return count;
    if (count === previous) stagnant += 1;
    else stagnant = 0;
    previous = count;
    if (stagnant >= 10) return count;
    await scrollComments(page);
    await page.waitForTimeout(650);
  }
  return Math.max(previous, 0);
}

async function expandReadMore(page) {
  await page.evaluate(() => {
    for (const thread of document.querySelectorAll('ytd-comment-thread-renderer')) {
      for (const button of thread.querySelectorAll('ytd-expander #more, #more:not([hidden])')) {
        const label = (button.innerText || '').trim();
        if (/read more/i.test(label)) {
          try {
            button.click();
          } catch {
            // ignore
          }
        }
      }
    }
  }).catch(() => {});
  await page.waitForTimeout(400);
}

async function expandReplies(page, maxComments) {
  for (let round = 0; round < 8; round++) {
    const clicked = await page.evaluate((limit) => {
      let total = 0;
      const threads = [...document.querySelectorAll('ytd-comment-thread-renderer')].slice(0, limit);
      for (const thread of threads) {
        const buttons = thread.querySelectorAll(
          'ytd-comment-replies-renderer #more-replies button, ytd-comment-replies-renderer #more-replies, #more-replies-sub-threads button, ytd-button-renderer#more-replies button'
        );
        for (const button of buttons) {
          if (button.offsetParent !== null) {
            try {
              button.click();
              total += 1;
            } catch {
              // ignore
            }
          }
        }
      }
      return total;
    }, maxComments).catch(() => 0);
    if (!clicked) return;
    await page.waitForTimeout(1200);
  }
}

async function extractThreads(page, { maxComments, includeReplies }) {
  return page.evaluate(({ limit, withReplies }) => {
    const readComment = (element) => {
      const query = (selector) => element.querySelector(selector);
      const textElement = query('#content-text');
      return {
        author: (query('#author-text')?.textContent || query('#header-author a')?.textContent || 'Unknown').trim(),
        avatarUrl: query('#author-thumbnail img')?.src || query('yt-img-shadow img')?.src || '',
        timestamp: (query('#published-time-text')?.textContent || query('.published-time-text')?.textContent || '').trim(),
        text: textElement ? (textElement.innerText || textElement.textContent || '').trim() : '',
        likes: (query('#vote-count-middle')?.textContent || '').trim()
      };
    };
    const threads = [...document.querySelectorAll('ytd-comment-thread-renderer')].slice(0, limit);
    return threads.map((thread) => {
      const main =
        thread.querySelector('#comment-container > ytd-comment-renderer') ||
        thread.querySelector('ytd-comment-renderer#comment') ||
        thread.querySelector('ytd-comment-renderer');
      const base = main ? readComment(main) : { author: 'Unknown', avatarUrl: '', timestamp: '', text: '', likes: '' };
      const replies = withReplies
        ? [...thread.querySelectorAll('ytd-comment-replies-renderer ytd-comment-renderer')].map(readComment)
        : [];
      return { ...base, replies };
    }).filter((comment) => comment.text);
  }, { limit: maxComments, withReplies: includeReplies });
}

async function readVideoTitle(page) {
  return page.evaluate(() => {
    const element = document.querySelector(
      'ytd-watch-metadata #title h1, h1.ytd-watch-metadata, ytd-reel-metadata-layout-renderer h2, #title h1'
    );
    const text = element ? element.textContent.trim() : '';
    if (text) return text;
    return (document.title || '').replace(/\s*-\s*YouTube$/, '').trim();
  }).catch(() => '');
}

async function captureYoutubeComments(options) {
  const {
    url,
    maxComments = 50,
    includeReplies = false,
    sort = 'top',
    proxy,
    cookiesPath,
    timeoutMs = 60000
  } = options;

  if (!['top', 'newest'].includes(sort)) {
    throw new AppError('USAGE', `Unsupported sort: ${sort}`, 'Use "top" or "newest".');
  }
  const target = parseYoutubeUrl(url);

  let cookies = null;
  if (cookiesPath) {
    let content;
    try {
      content = fs.readFileSync(cookiesPath, 'utf8');
    } catch (error) {
      throw new AppError('COOKIES_INVALID', `Cannot read cookies file: ${cookiesPath}`, error.message);
    }
    cookies = parseNetscapeCookies(content);
  }

  const { browser } = await launchBrowser({ proxy });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: 'en-US',
      timezoneId: 'UTC',
      userAgent: USER_AGENT
    });
    if (cookies) await context.addCookies(cookies);
    const page = await context.newPage();
    page.setDefaultTimeout(Math.min(timeoutMs, 30000));

    const deadline = Date.now() + timeoutMs;
    try {
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    } catch (error) {
      throw new AppError('NAVIGATION_FAILED', `Could not open ${target.url}: ${error.message}`, 'Check the URL and network/proxy settings.');
    }

    await dismissConsent(page);
    await page.waitForTimeout(1200);

    const initial = await detectBlocker(page);
    if (initial) throw blockerToError(initial);

    const waited = await waitForComments(page, Math.min(Math.max(deadline - Date.now(), 5000), 25000), {
      shorts: target.kind === 'shorts'
    });
    if (waited.blocker) throw blockerToError(waited.blocker);

    await page.evaluate(() => {
      const comments = document.querySelector('#comments');
      if (comments) comments.scrollIntoView();
    }).catch(() => {});
    await page.waitForTimeout(500);

    const sortLabel = await applySort(page, sort);

    const loaded = await loadThreads(page, maxComments, deadline);
    if (loaded === 0) {
      const blocker = await detectBlocker(page);
      if (blocker) throw blockerToError(blocker);
    }

    await expandReadMore(page);
    if (includeReplies) await expandReplies(page, maxComments);

    const videoTitle = await readVideoTitle(page);
    const comments = (await extractThreads(page, { maxComments, includeReplies })).slice(0, maxComments);

    const blocker = comments.length === 0 ? await detectBlocker(page) : null;
    if (blocker) throw blockerToError(blocker);
    if (comments.length === 0) {
      throw new AppError(
        'NO_COMMENTS',
        'No comments could be extracted from the page.',
        'The video may have comments disabled, the page may not have loaded them, or YouTube is blocking this IP. Try --cookies, --proxy, or --input comments.json.'
      );
    }

    const warnings = [];
    if (sortLabel == null) warnings.push('The comment sort menu could not be changed; comments keep the page default order.');

    return {
      videoTitle,
      videoUrl: page.url(),
      comments,
      sortApplied: sortLabel,
      warnings
    };
  } finally {
    await browser.close();
  }
}

module.exports = {
  captureYoutubeComments,
  parseYoutubeUrl
};
