'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { launchBrowser } = require('./browser');
const { pngDimensions, imageDimensions } = require('./png');
const { AppError, escapeHtml, hashString } = require('./util');

const THEMES = {
  dark: {
    background: '#0f0f0f',
    text: '#f1f1f1',
    muted: '#aaaaaa',
    border: '#303030',
    separator: '#272727',
    avatarBackground: '#272727'
  },
  light: {
    background: '#ffffff',
    text: '#0f0f0f',
    muted: '#606060',
    border: '#e5e5e5',
    separator: '#efefef',
    avatarBackground: '#eeeeee'
  }
};

const THUMBS_UP_ICON =
  '<svg class="icon" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">' +
  '<path fill="currentColor" d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/>' +
  '</svg>';

function initialsAvatar(name, size) {
  const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
  const initials = words.slice(0, 2).map((word) => word[0].toUpperCase()).join('') || '?';
  const hue = parseInt(hashString(name || '?').slice(0, 6), 16) % 360;
  const background = `hsl(${hue} 52% 42%)`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${size / 2}" fill="${background}"/>` +
    `<text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" ` +
    `font-size="${Math.round(size * 0.42)}" fill="#ffffff">${escapeHtml(initials)}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function mimeFromExtension(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

async function fetchAsDataUri(url, timeoutMs = 5000) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; yt-comment-shot/0.1)' }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim();
  if (!contentType.startsWith('image/')) throw new Error(`Unexpected content-type: ${contentType || 'unknown'}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 4 * 1024 * 1024) throw new Error('Avatar image is larger than 4 MiB');
  return `data:${contentType};base64,${buffer.toString('base64')}`;
}

async function resolveAvatar(source, { author, baseDir, cache }) {
  const key = `${source || ''}|${author || ''}`;
  if (cache.has(key)) return cache.get(key);
  let resolved = null;
  if (source && source.startsWith('data:image/')) {
    resolved = source;
  } else if (source && /^https?:\/\//i.test(source)) {
    try {
      resolved = await fetchAsDataUri(source);
    } catch {
      resolved = null;
    }
  } else if (source) {
    const candidates = path.isAbsolute(source)
      ? [source]
      : [path.resolve(baseDir || process.cwd(), source), path.resolve(source)];
    for (const candidate of candidates) {
      try {
        if (fs.statSync(candidate).isFile()) {
          resolved = `data:${mimeFromExtension(candidate)};base64,${fs.readFileSync(candidate).toString('base64')}`;
          break;
        }
      } catch {
        // try next candidate
      }
    }
  }
  const value = resolved || initialsAvatar(author || '?', 40);
  cache.set(key, value);
  return value;
}

const CODE_KEYWORDS = new Set([
  'function', 'return', 'const', 'let', 'var', 'if', 'else', 'for', 'while', 'switch', 'case',
  'break', 'continue', 'import', 'from', 'export', 'default', 'class', 'extends', 'new', 'this',
  'async', 'await', 'try', 'catch', 'finally', 'throw', 'typeof', 'instanceof', 'in', 'of',
  'def', 'lambda', 'None', 'True', 'False', 'pass', 'elif', 'with', 'as', 'yield', 'print',
  'public', 'private', 'static', 'void', 'int', 'float', 'double', 'string', 'bool', 'struct',
  'impl', 'fn', 'pub', 'use', 'mod', 'match', 'true', 'false', 'null', 'undefined', 'nil',
  'package', 'func', 'type', 'interface', 'select', 'insert', 'update', 'delete', 'where'
]);

function highlightCode(code) {
  const source = String(code == null ? '' : code);
  const tokenizer = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|(?:^|\n)[ \t]*#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)\b/g;
  let out = '';
  let last = 0;
  let match;
  while ((match = tokenizer.exec(source)) !== null) {
    out += escapeHtml(source.slice(last, match.index));
    if (match[1]) out += `<span class="c">${escapeHtml(match[1])}</span>`;
    else if (match[2]) out += `<span class="s">${escapeHtml(match[2])}</span>`;
    else if (match[3]) out += `<span class="n">${escapeHtml(match[3])}</span>`;
    else if (match[4]) {
      const word = match[4];
      out += CODE_KEYWORDS.has(word) ? `<span class="k">${escapeHtml(word)}</span>` : escapeHtml(word);
    }
    last = match.index + match[0].length;
  }
  out += escapeHtml(source.slice(last));
  return out;
}

function renderInline(text) {
  const parts = String(text).split(/(`[^`\n]+`)/g);
  return parts.map((part) => {
    if (/^`[^`\n]+`$/.test(part)) return `<code class="inline-code">${escapeHtml(part.slice(1, -1))}</code>`;
    return escapeHtml(part).replace(/\r?\n/g, '<br>');
  }).join('');
}

function renderText(text) {
  const raw = String(text == null ? '' : text).replace(/\r\n/g, '\n');
  const fence = /```([^\n`]*)\n?([\s\S]*?)```/g;
  let out = '';
  let last = 0;
  let match;
  while ((match = fence.exec(raw)) !== null) {
    out += renderInline(raw.slice(last, match.index));
    const lang = String(match[1] || '').trim().split(/\s+/)[0].replace(/[^A-Za-z0-9_+#.-]/g, '');
    const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
    out += `<pre class="code"${langAttr}><code>${highlightCode(match[2].replace(/\n$/, ''))}</code></pre>`;
    last = match.index + match[0].length;
  }
  out += renderInline(raw.slice(last));
  return out;
}

const UI_LABELS = {
  en: {
    comments: 'Comments',
    totalLikes: 'Total likes',
    topComments: 'Top comments',
    addComment: 'Add a comment...',
    reply: 'Reply',
    viewReplies: (n) => `View ${n} ${n === 1 ? 'reply' : 'replies'}`,
    commentsCount: (n) => `${n} ${n === 1 ? 'comment' : 'comments'}`,
    repliesCount: (n) => `${n} ${n === 1 ? 'reply' : 'replies'}`
  },
  id: {
    comments: 'Komentar',
    totalLikes: 'Total suka',
    topComments: 'Teratas',
    addComment: 'Tambahkan komentar...',
    reply: 'Balas',
    viewReplies: (n) => `Lihat ${n} balasan`,
    commentsCount: (n) => `${n} komentar`,
    repliesCount: (n) => `${n} balasan`
  }
};

function toNumber(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim().replace(/,/g, '');
  if (/^\d+$/.test(text)) return Number(text);
  const match = text.match(/^([\d.]+)\s*([KMB])$/i);
  if (match) {
    const mult = { k: 1e3, m: 1e6, b: 1e9 }[match[2].toLowerCase()];
    return Math.round(parseFloat(match[1]) * mult);
  }
  return null;
}

function formatCount(value) {
  const num = toNumber(value);
  return num == null ? (value == null ? '' : String(value)) : num.toLocaleString('en-US');
}

function labelsFor(lang) {
  return UI_LABELS[lang] || UI_LABELS.en;
}

function renderReplies(replies, avatars) {
  if (!Array.isArray(replies) || replies.length === 0) return '';
  const items = replies.map((reply) => `
      <article class="comment reply">
        <img class="avatar" src="${escapeHtml(avatars.get(reply))}" alt="">
        <div class="body">
          <div class="head">
            <span class="author">${escapeHtml(reply.author || 'Unknown')}</span>
            ${reply.timestamp ? `<span class="time">${escapeHtml(reply.timestamp)}</span>` : ''}
          </div>
          <div class="text">${renderText(reply.text || '')}</div>
          ${reply.likes != null && reply.likes !== '' ? `<div class="actions"><span class="likes">${THUMBS_UP_ICON}${escapeHtml(String(reply.likes))}</span></div>` : ''}
        </div>
      </article>`).join('');
  return `<div class="replies">${items}</div>`;
}

const THUMB_DOWN_ICON =
  '<svg class="icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
  '<path fill="currentColor" d="M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z"/>' +
  '</svg>';
const THUMBS_UP_OUTLINE =
  '<svg class="icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
  '<path fill="currentColor" d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/>' +
  '</svg>';

function formatRelativeTime(value, now) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime()) || !/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw;
  const seconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));
  const units = [
    ['year', 31536000], ['month', 2592000], ['week', 604800],
    ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]
  ];
  for (const [unit, size] of units) {
    if (seconds >= size || unit === 'second') {
      const amount = Math.floor(seconds / size);
      return `${amount} ${unit}${amount === 1 ? '' : 's'} ago`;
    }
  }
  return raw;
}

function renderYoutubeHtml({ videoTitle, videoUrl, comments, theme = 'dark', width = 720, generatedAt = new Date(), avatars, meta = {}, lang = 'en' }) {
  const palette = THEMES[theme] || THEMES.dark;
  const L = labelsFor(lang);
  const isDark = theme === 'dark';
  const replyTotal = comments.reduce((sum, comment) => sum + (Array.isArray(comment.replies) ? comment.replies.length : 0), 0);
  const commentLikeSum = comments.reduce((sum, comment) => {
    const own = toNumber(comment.likes) || 0;
    const rep = (comment.replies || []).reduce((a, r) => a + (toNumber(r.likes) || 0), 0);
    return sum + own + rep;
  }, 0);
  const totalCommentLikes = meta.totalCommentLikes != null && meta.totalCommentLikes !== '' ? toNumber(meta.totalCommentLikes) : commentLikeSum;
  const commentCountLabel = L.commentsCount(comments.length);
  const chipBg = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)';
  const pillBg = isDark ? 'rgba(62,166,255,0.16)' : '#def1ff';
  const pillFg = isDark ? '#3ea6ff' : '#065fd4';
  const inputLine = isDark ? '#3f3f3f' : '#d9d9d9';

  const replyCards = (replies) => {
    if (!Array.isArray(replies) || replies.length === 0) return '';
    const items = replies.map((reply) => `
        <article class="comment reply">
          <img class="avatar" src="${escapeHtml(avatars.get(reply))}" alt="">
          <div class="body">
            <div class="head">
              <span class="author">${escapeHtml(reply.author || 'Unknown')}</span>
              ${reply.timestamp ? `<span class="time">${escapeHtml(formatRelativeTime(reply.timestamp, generatedAt))}</span>` : ''}
            </div>
            <div class="text">${renderText(reply.text || '')}</div>
            <div class="actions">
              <span class="like-pill">${THUMBS_UP_ICON}<span>${escapeHtml(formatCount(reply.likes) || '0')}</span></span>
              <span class="action-icon">${THUMB_DOWN_ICON}</span>
              <span class="replybtn">${L.reply}</span>
            </div>
          </div>
        </article>`).join('');
    return `<div class="replies-wrap"><button class="replies-toggle">${THUMBS_UP_ICON}${L.viewReplies(replies.length)}</button><div class="replies">${items}</div></div>`;
  };

  const cards = comments.map((comment) => `
    <article class="comment">
      <img class="avatar" src="${escapeHtml(avatars.get(comment))}" alt="">
      <div class="body">
        <div class="head">
          <span class="author">${escapeHtml(comment.author || 'Unknown')}</span>
          ${comment.timestamp ? `<span class="time">${escapeHtml(formatRelativeTime(comment.timestamp, generatedAt))}</span>` : ''}
        </div>
        <div class="text">${renderText(comment.text || '')}</div>
        <div class="actions">
          <span class="like-pill">${THUMBS_UP_ICON}<span>${escapeHtml(formatCount(comment.likes) || '0')}</span></span>
          <span class="action-icon">${THUMB_DOWN_ICON}</span>
          <span class="replybtn">${L.reply}</span>
        </div>
        ${replyCards(comment.replies)}
      </div>
    </article>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width}">
<title>${escapeHtml(videoTitle || 'YouTube comments')}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { background: ${palette.background}; color: ${palette.text}; font-family: "Roboto", "Arial", "DejaVu Sans", "Noto Sans", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif; -webkit-font-smoothing: antialiased; }
  .sheet { width: ${width}px; padding: 14px 24px 28px; }
  .comments-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 4px 0 14px; }
  .comments-title { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.2px; }
  .total-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border-radius: 999px; background: ${pillBg}; color: ${pillFg}; font-size: 13px; font-weight: 500; }
  .total-pill .icon { width: 15px; height: 15px; }
  .sort-row { display: flex; align-items: center; gap: 8px; padding: 0 0 16px; font-size: 12px; color: ${palette.muted}; }
  .sort-chip { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; color: ${palette.text}; padding: 6px 12px; border-radius: 18px; background: ${chipBg}; }
  .sort-chip .bar { display: inline-block; width: 15px; height: 2px; background: ${palette.text}; box-shadow: 0 4px 0 ${palette.text}, 0 -4px 0 ${palette.text}; opacity: .9; }
  .add-comment { display: flex; align-items: center; gap: 12px; padding: 0 0 18px; }
  .add-comment .placeholder-avatar { width: 40px; height: 40px; border-radius: 50%; flex: 0 0 40px; background: ${isDark ? '#303030' : '#e0e0e0'}; display: flex; align-items: center; justify-content: center; color: ${palette.muted}; font-size: 17px; font-weight: 500; }
  .add-comment .line { flex: 1 1 auto; font-size: 14px; color: ${palette.muted}; padding: 6px 0 8px; border-bottom: 1px solid ${inputLine}; }
  .comment { display: flex; gap: 14px; padding: 16px 0 12px; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; flex: 0 0 40px; object-fit: cover; background: ${palette.avatarBackground}; }
  .body { min-width: 0; flex: 1 1 auto; }
  .head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 3px; }
  .author { font-weight: 500; font-size: 13px; }
  .time { font-size: 12px; color: ${palette.muted}; font-weight: 400; }
  .text code.inline-code { font-family: "DejaVu Sans Mono", "Liberation Mono", Consolas, monospace; font-size: 12.5px; background: ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)'}; padding: 1px 5px; border-radius: 4px; }
  .code { margin: 6px 0 2px; padding: 10px 12px; border-radius: 8px; background: ${isDark ? '#1f1f1f' : '#f2f2f2'}; border: 1px solid ${isDark ? '#303030' : '#e0e0e0'}; font-family: "DejaVu Sans Mono", "Liberation Mono", Consolas, monospace; font-size: 12.5px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
  .code .k { color: ${isDark ? '#c792ea' : '#7c3aed'}; }
  .code .s { color: ${isDark ? '#c3e88d' : '#15803d'}; }
  .code .c { color: ${isDark ? '#7f8c7a' : '#6b7280'}; font-style: italic; }
  .code .n { color: ${isDark ? '#f78c6c' : '#c2410c'}; }
  pre.code[data-lang]::before { content: attr(data-lang); display: block; font-family: "Roboto", Arial, sans-serif; font-size: 10px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; opacity: .55; margin-bottom: 6px; }
  .text { font-size: 14px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; padding-bottom: 2px; }
  .actions { display: flex; align-items: center; gap: 10px; margin-top: 4px; color: ${palette.muted}; font-size: 12px; font-weight: 500; }
  .like-pill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px 5px 7px; border-radius: 18px; color: ${palette.text}; }
  .like-pill .icon { width: 16px; height: 16px; }
  .action-icon { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; color: ${palette.text}; }
  .action-icon .icon { width: 16px; height: 16px; }
  .replybtn { font-weight: 500; padding: 5px 8px; border-radius: 18px; color: ${palette.text}; }
  .icon { flex: 0 0 auto; }
  .replies-wrap { margin-top: 8px; }
  .replies-toggle { display: inline-flex; align-items: center; gap: 8px; border: 0; background: transparent; color: ${pillFg}; font: inherit; font-size: 13px; font-weight: 500; padding: 6px 8px 6px 0; cursor: default; }
  .replies-toggle .icon { width: 16px; height: 16px; }
  .replies { margin-top: 8px; display: flex; flex-direction: column; gap: 14px; padding-left: 4px; }
  .reply { display: flex; gap: 12px; padding: 0; }
  .reply .avatar { width: 24px; height: 24px; flex-basis: 24px; }
  .reply .head { margin-bottom: 1px; }
  .reply .author { font-size: 12px; }
  .reply .time { font-size: 11px; }
  .reply .text { font-size: 13px; }
  .reply .actions { margin-top: 2px; }
  .reply .like-pill { padding: 0; background: transparent; gap: 6px; }
  .reply .like-pill .icon { width: 14px; height: 14px; }
  .reply .action-icon { width: 24px; height: 24px; }
  .reply .action-icon .icon { width: 14px; height: 14px; }
  .comments-meta { font-size: 12px; color: ${palette.muted}; padding: 0 0 4px; }
  .empty { padding: 40px 0; text-align: center; color: ${palette.muted}; }
</style>
</head>
<body>
<main class="sheet">
  <div class="comments-head">
    <h2 class="comments-title">${L.comments}</h2>
    <span class="total-pill">${THUMBS_UP_ICON}${L.totalLikes} ${escapeHtml(formatCount(totalCommentLikes) || '0')}</span>
  </div>
  <div class="sort-row">
    <span class="sort-chip"><span class="bar"></span>${L.topComments}</span>
    <span>· ${escapeHtml(commentCountLabel)}${replyTotal ? ` · ${escapeHtml(L.repliesCount(replyTotal))}` : ''}</span>
  </div>
  <div class="add-comment">
    <div class="placeholder-avatar">A</div>
    <div class="line">${L.addComment}</div>
  </div>
  <section class="comments">
    ${cards || '<div class="empty">No comments</div>'}
  </section>
</main>
</body>
</html>`;
}

function renderHtml({ videoTitle, videoUrl, comments, theme = 'dark', width = 720, generatedAt = new Date(), avatars, clean = false, design = 'classic', meta = {}, lang = 'en' }) {
  if (design === 'youtube' && !clean) {
    return renderYoutubeHtml({ videoTitle, videoUrl, comments, theme, width, generatedAt, avatars, meta, lang });
  }
  const palette = THEMES[theme] || THEMES.dark;
  const cards = comments.map((comment) => `
    <article class="comment">
      <img class="avatar" src="${escapeHtml(avatars.get(comment))}" alt="">
      <div class="body">
        <div class="head">
          <span class="author">${escapeHtml(comment.author || 'Unknown')}</span>
          ${!clean && comment.timestamp ? `<span class="time">${escapeHtml(comment.timestamp)}</span>` : ''}
        </div>
        <div class="text">${renderText(comment.text || '')}</div>
        ${comment.likes != null && comment.likes !== '' ? `<div class="actions"><span class="likes">${THUMBS_UP_ICON}${escapeHtml(String(comment.likes))}</span></div>` : ''}
        ${renderReplies(comment.replies, avatars)}
      </div>
    </article>`).join('');

  const replyTotal = comments.reduce((sum, comment) => sum + (Array.isArray(comment.replies) ? comment.replies.length : 0), 0);
  const summary = `${comments.length} comment${comments.length === 1 ? '' : 's'}${replyTotal ? ` · ${replyTotal} repl${replyTotal === 1 ? 'y' : 'ies'}` : ''}`;
  const generated = generatedAt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width}">
<title>${escapeHtml(videoTitle || 'YouTube comments')}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    background: ${palette.background};
    color: ${palette.text};
    font-family: "Roboto", "DejaVu Sans", "Noto Sans", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .sheet { width: ${width}px; padding: 20px 20px 26px; }
  .video { padding: 2px 0 14px; border-bottom: 1px solid ${palette.border}; margin-bottom: 6px; }
  .video h1 { margin: 0 0 6px; font-size: 19px; line-height: 1.35; font-weight: 700; }
  .video-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; color: ${palette.muted}; }
  .video-meta .url { overflow-wrap: anywhere; }
  .dot { opacity: .6; }
  .comment { display: flex; gap: 12px; padding: 14px 0; }
  .comment + .comment { border-top: 1px solid ${palette.separator}; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; flex: 0 0 40px; object-fit: cover; background: ${palette.avatarBackground}; }
  .body { min-width: 0; flex: 1 1 auto; }
  .head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
  .author { font-weight: 700; font-size: 13px; }
  .time { font-size: 12px; color: ${palette.muted}; }
  .text { font-size: 14px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
  .actions { display: flex; align-items: center; gap: 14px; margin-top: 8px; color: ${palette.muted}; font-size: 12px; }
  .likes { display: inline-flex; align-items: center; gap: 5px; }
  .icon { flex: 0 0 auto; }
  .replies { margin-top: 12px; padding-left: 12px; border-left: 2px solid ${palette.border}; display: flex; flex-direction: column; gap: 12px; }
  .reply { display: flex; gap: 10px; padding: 0; }
  .reply .avatar { width: 24px; height: 24px; flex-basis: 24px; }
  .reply .author { font-size: 12px; }
  .reply .text { font-size: 13px; }
  .footer { margin-top: 20px; padding-top: 13px; border-top: 1px solid ${palette.border}; font-size: 11px; color: ${palette.muted}; display: flex; justify-content: space-between; gap: 10px; }
  .text code.inline-code { font-family: "DejaVu Sans Mono", "Liberation Mono", Consolas, monospace; font-size: 12.5px; background: ${palette.avatarBackground}; padding: 1px 5px; border-radius: 4px; }
  .code { margin: 6px 0 2px; padding: 10px 12px; border-radius: 8px; background: ${palette.avatarBackground}; border: 1px solid ${palette.border}; font-family: "DejaVu Sans Mono", "Liberation Mono", Consolas, monospace; font-size: 12.5px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
  .code .k { color: #c792ea; }
  .code .s { color: #c3e88d; }
  .code .c { color: #7f8c7a; font-style: italic; }
  .code .n { color: #b45309; }
  pre.code[data-lang]::before { content: attr(data-lang); display: block; font-family: "Roboto", Arial, sans-serif; font-size: 10px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; opacity: .55; margin-bottom: 6px; }
  .empty { padding: 40px 0; text-align: center; color: ${palette.muted}; }
</style>
</head>
<body>
<main class="sheet">
  ${clean ? '' : `<header class="video">
    <h1>${escapeHtml(videoTitle || 'Untitled video')}</h1>
    <div class="video-meta">
      ${videoUrl ? `<span class="url">${escapeHtml(videoUrl)}</span><span class="dot">•</span>` : ''}
      <span>${escapeHtml(summary)}</span>
    </div>
  </header>`}
  <section class="comments">
    ${cards || '<div class="empty">No comments</div>'}
  </section>
  ${clean ? '' : `<footer class="footer">
    <span>yt-comment-shot · independent clean-room implementation</span>
    <span>${escapeHtml(generated)}</span>
  </footer>`}
</main>
</body>
</html>`;
}

function normalizeComment(comment, index) {
  if (!comment || typeof comment !== 'object') {
    throw new AppError('INPUT_INVALID', `Comment #${index} must be an object`);
  }
  const text = comment.text == null ? '' : String(comment.text);
  return {
    author: comment.author == null ? 'Unknown' : String(comment.author),
    avatarUrl: comment.avatarUrl ? String(comment.avatarUrl) : '',
    timestamp: comment.timestamp == null ? '' : String(comment.timestamp),
    text,
    likes: comment.likes == null ? '' : String(comment.likes),
    replies: Array.isArray(comment.replies)
      ? comment.replies.map((reply, replyIndex) => normalizeComment(reply, `${index}.${replyIndex}`))
      : []
  };
}

function normalizeCommentsPayload(payload) {
  const data = Array.isArray(payload) ? { comments: payload } : payload;
  if (!data || typeof data !== 'object' || !Array.isArray(data.comments)) {
    throw new AppError('INPUT_INVALID', 'Input JSON must be {videoTitle, videoUrl, comments: [...]} (or an array of comments).');
  }
  const pick = (key) => (data[key] == null || data[key] === '' ? '' : String(data[key]));
  return {
    videoTitle: pick('videoTitle'),
    videoUrl: pick('videoUrl'),
    comments: data.comments.map(normalizeComment),
    meta: {
      channelTitle: pick('channelTitle'),
      channelAvatarUrl: pick('channelAvatarUrl'),
      publishedAt: pick('publishedAt'),
      viewCount: pick('viewCount'),
      likeCount: pick('likeCount'),
      commentCount: pick('commentCount'),
      totalCommentLikes: pick('totalCommentLikes'),
      thumbnailUrl: pick('thumbnailUrl')
    }
  };
}

async function buildAvatarMap(comments, { baseDir, cache }) {
  const entries = [];
  const walk = (comment) => {
    entries.push(comment);
    (comment.replies || []).forEach(walk);
  };
  comments.forEach(walk);
  const map = new Map();
  for (const comment of entries) {
    map.set(comment, await resolveAvatar(comment.avatarUrl, { author: comment.author, baseDir, cache }));
  }
  return map;
}

async function renderCommentsToPng(options) {
  const {
    videoTitle = '',
    videoUrl = '',
    comments: rawComments = [],
    theme = 'dark',
    width = 720,
    deviceScaleFactor = 2,
    baseDir,
    htmlOut,
    generatedAt = new Date(),
    clean = false,
    design = 'classic',
    meta = {},
    lang = 'en',
    format = 'png',
    quality = 90
  } = options;

  if (!THEMES[theme]) {
    throw new AppError('USAGE', `Unknown theme: ${theme}`, 'Use "dark" or "light".');
  }
  const comments = rawComments.map(normalizeComment);
  const avatars = await buildAvatarMap(comments, { baseDir, cache: new Map() });
  const fullMeta = { ...meta };
  if (fullMeta.channelAvatarUrl && /^https?:\/\//i.test(fullMeta.channelAvatarUrl)) {
    try {
      fullMeta.channelAvatarAvatarData = await fetchAsDataUri(fullMeta.channelAvatarUrl);
    } catch {
      fullMeta.channelAvatarAvatarData = null;
    }
  }
  const html = renderHtml({ videoTitle, videoUrl, comments, theme, width, generatedAt, avatars, clean, design, meta: fullMeta, lang });

  if (htmlOut) {
    fs.mkdirSync(path.dirname(path.resolve(htmlOut)), { recursive: true });
    fs.writeFileSync(htmlOut, html);
  }

  const { browser } = await launchBrowser({});
  let buffer;
  try {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor,
      colorScheme: theme === 'light' ? 'light' : 'dark'
    });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await Promise.all([...document.images].map((image) =>
        image.complete ? Promise.resolve() : new Promise((resolve) => {
          image.addEventListener('load', resolve, { once: true });
          image.addEventListener('error', resolve, { once: true });
        })
      ));
    });
    const contentHeight = await page.evaluate(() => {
      const sheet = document.querySelector('.sheet');
      return Math.ceil(sheet ? sheet.getBoundingClientRect().height : document.documentElement.scrollHeight);
    });
    await page.setViewportSize({ width, height: Math.max(40, contentHeight) });
    const shotOptions = { fullPage: true, type: format === 'jpeg' ? 'jpeg' : 'png' };
    if (format === 'jpeg') shotOptions.quality = Math.max(1, Math.min(100, Number(quality) || 90));
    buffer = await page.screenshot(shotOptions);
  } finally {
    await browser.close();
  }

  const dimensions = imageDimensions(buffer);
  return {
    buffer,
    html,
    bytes: buffer.length,
    width: dimensions.width,
    height: dimensions.height,
    cssWidth: width,
    deviceScaleFactor,
    theme,
    format: format === 'jpeg' ? 'jpeg' : 'png',
    commentCount: comments.length,
    replyCount: comments.reduce((sum, comment) => sum + comment.replies.length, 0)
  };
}

module.exports = {
  THEMES,
  formatCount,
  initialsAvatar,
  normalizeCommentsPayload,
  renderCommentsToPng,
  renderHtml
};
