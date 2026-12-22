'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { AppError } = require('./util');

function parseCount(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = String(value).trim().replace(/,/g, '');
  if (/^\d+$/.test(text)) return Number(text);
  const match = text.match(/^([\d.]+)\s*([KMB])$/i);
  if (match) {
    const mult = { k: 1e3, m: 1e6, b: 1e9 }[match[2].toLowerCase()];
    return Math.round(parseFloat(match[1]) * mult);
  }
  return 0;
}

const CODE_PATTERNS = [
  /```/,
  /<code[\s>]/i,
  /\b(def|class|function|return|import|from|export|const|let|var|async|await|yield|lambda|struct|impl|fn|int|float|void|public|private|static)\b[\s\S]{0,80}[\(:={\[]/,
  /\b(function|class|def)\s+[A-Za-z_$][\w$]*\s*[\(:]/,
  /\b(console\.log|print|printf|echo|System\.out\.println|document\.querySelector|fetch)\s*\(/,
  /=>|->\s*\(|::|;\s*$/m,
  /(^|\n)\s*(#include|#define|#!\/|<\?php|SELECT\s+.+\s+FROM|npm\s+(i|install)|pip\s+install|git\s+clone|curl\s+)/im,
  /<\/?[a-z][\w-]*(\s[^>]*)?>/i,
  /\b[A-Za-z_$][\w$]*\s*\([^()]*\)\s*\{/,
  /(^|\n)\s{2,}(if|for|while|switch|try|catch)\s*\(/m,
  /\b(True|False|None|null|undefined|nil|this\.)\b/
];

function hasCode(text) {
  const value = String(text || '');
  if (!value.trim()) return false;
  return CODE_PATTERNS.some((pattern) => pattern.test(value));
}

function parseTimestamp(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function normalizeOptions(options = {}) {
  const minLikes = options.minLikes == null || options.minLikes === '' ? null : parseCount(options.minLikes);
  const since = parseTimestamp(options.since);
  const until = parseTimestamp(options.until);
  if (options.since && !since) {
    throw new AppError('USAGE', `Invalid --since date: ${options.since}`, 'Use YYYY-MM-DD.');
  }
  if (options.until && !until) {
    throw new AppError('USAGE', `Invalid --until date: ${options.until}`, 'Use YYYY-MM-DD.');
  }
  let regex = null;
  if (options.queryRegex) {
    try {
      regex = new RegExp(String(options.queryRegex), 'i');
    } catch (error) {
      throw new AppError('USAGE', `Invalid --query-regex: ${error.message}`);
    }
  }
  return {
    query: options.query ? String(options.query).toLowerCase() : '',
    queryRegex: regex,
    minLikes,
    onlyWithCode: Boolean(options.onlyWithCode),
    since,
    until
  };
}

function filterComments(comments, options = {}) {
  const opts = normalizeOptions(options);
  return comments.filter((comment) => {
    const text = String(comment.text || '');
    const author = String(comment.author || '');
    if (opts.query && !text.toLowerCase().includes(opts.query) && !author.toLowerCase().includes(opts.query)) {
      return false;
    }
    if (opts.queryRegex && !opts.queryRegex.test(text) && !opts.queryRegex.test(author)) return false;
    if (opts.minLikes != null && parseCount(comment.likes) < opts.minLikes) return false;
    if (opts.onlyWithCode && !hasCode(text)) return false;
    if (opts.since || opts.until) {
      const date = parseTimestamp(comment.timestamp);
      if (!date) {
        if (opts.since && opts.until) return false;
        // Non-ISO timestamps (like "2 days ago") cannot be compared reliably: keep only when no bound is set.
        return false;
      }
      if (opts.since && date < opts.since) return false;
      if (opts.until) {
        const end = new Date(opts.until.getTime());
        end.setUTCDate(end.getUTCDate() + 1);
        if (date >= end) return false;
      }
    }
    return true;
  });
}

function selectComment(comments, selector) {
  if (!selector) return comments;
  const raw = String(selector).trim();
  if (!raw) return comments;
  if (raw.includes(',')) {
    const picked = [];
    for (const token of raw.split(',').map((part) => part.trim()).filter(Boolean)) {
      for (const comment of selectComment(comments, token)) {
        if (!picked.includes(comment)) picked.push(comment);
      }
    }
    return picked;
  }
  const lower = raw.toLowerCase();
  if (lower === 'random') return [comments[Math.floor(Math.random() * comments.length)]];
  if (lower === 'top' || lower === 'likes') {
    let best = comments[0];
    for (const comment of comments) {
      if (parseCount(comment.likes) > parseCount(best.likes)) best = comment;
    }
    return [best];
  }
  if (lower === 'longest') {
    let best = comments[0];
    for (const comment of comments) {
      if (String(comment.text || '').length > String(best.text || '').length) best = comment;
    }
    return [best];
  }
  if (lower === 'first') return [comments[0]];
  if (/^\d+$/.test(raw)) {
    const index = Number(raw) - 1;
    if (index < 0 || index >= comments.length) {
      throw new AppError('SELECT_NOT_FOUND', `Comment index ${raw} is out of range (1-${comments.length}).`);
    }
    return [comments[index]];
  }
  const needle = lower.replace(/^@/, '');
  const matches = comments.filter((comment) => String(comment.author || '').toLowerCase().replace(/^@/, '').includes(needle));
  if (matches.length === 0) {
    throw new AppError('SELECT_NOT_FOUND', `No comment author matches "${raw}".`, `Available: ${comments.map((c) => c.author).join(', ')}`);
  }
  return [matches[0]];
}

function csvEscape(value) {
  const text = value == null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(comments) {
  const header = 'author,timestamp,likes,text,replies';
  const rows = comments.map((comment) => [
    comment.author,
    comment.timestamp,
    comment.likes,
    comment.text,
    Array.isArray(comment.replies) ? comment.replies.length : 0
  ].map(csvEscape).join(','));
  return `${[header, ...rows].join('\n')}\n`;
}

function toMarkdown(payload) {
  const lines = [];
  const title = payload.videoTitle || 'YouTube comments';
  lines.push(`# ${title}`, '');
  if (payload.videoUrl) lines.push(`Source: ${payload.videoUrl}`, '');
  const meta = payload.meta || {};
  const stats = [];
  for (const key of ['viewCount', 'likeCount', 'commentCount']) {
    if (meta[key]) stats.push(`${key.replace('Count', 's')}: ${meta[key]}`);
  }
  if (stats.length) lines.push(stats.join(' · '), '');
  for (const comment of payload.comments || []) {
    lines.push(`## ${comment.author || 'Unknown'}${comment.likes !== '' && comment.likes != null ? ` · 👍 ${comment.likes}` : ''}`, '');
    if (comment.timestamp) lines.push(`_${comment.timestamp}_`, '');
    const body = String(comment.text || '').replace(/\n/g, '\n> ');
    lines.push(`> ${body}`, '');
    for (const reply of comment.replies || []) {
      lines.push(`- **${reply.author || 'Unknown'}**${reply.likes !== '' && reply.likes != null ? ` · 👍 ${reply.likes}` : ''}: ${String(reply.text || '').replace(/\n/g, ' ')}`);
    }
    if ((comment.replies || []).length) lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

function exportComments(filePath, payload) {
  if (!filePath) return null;
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  if (resolved.toLowerCase().endsWith('.csv')) {
    fs.writeFileSync(resolved, toCsv(payload.comments));
  } else if (resolved.toLowerCase().endsWith('.md')) {
    fs.writeFileSync(resolved, toMarkdown(payload));
  } else {
    fs.writeFileSync(resolved, `${JSON.stringify({
      videoTitle: payload.videoTitle || '',
      videoUrl: payload.videoUrl || '',
      meta: payload.meta || {},
      comments: payload.comments
    }, null, 2)}\n`);
  }
  return resolved;
}

module.exports = { hasCode, parseCount, filterComments, selectComment, exportComments, toCsv, toMarkdown };
