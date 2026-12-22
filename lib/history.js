'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { AppError, parseDateStart } = require('./util');

function resolveDataDir(explicit) {
  if (explicit) return path.resolve(explicit);
  if (process.env.YT_COMMENT_SHOT_DATA) return path.resolve(process.env.YT_COMMENT_SHOT_DATA);
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'yt-comment-shot');
}

function itemsDir(dataDir) {
  return path.join(dataDir, 'items');
}

function createHistoryId(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  const stamp =
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
  return `${stamp}-${crypto.randomBytes(3).toString('hex')}`;
}

function assertItemId(id) {
  if (!/^[A-Za-z0-9._-]+$/.test(String(id || '')) || String(id).includes('..')) {
    throw new AppError('USAGE', `Invalid history id: ${id}`);
  }
  return String(id);
}

function itemPath(dataDir, id) {
  return path.join(itemsDir(dataDir), assertItemId(id));
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function countReplies(comments) {
  return comments.reduce((sum, comment) => sum + (Array.isArray(comment.replies) ? comment.replies.length : 0), 0);
}

function collectAuthors(comments) {
  const authors = new Set();
  const walk = (comment) => {
    if (comment.author) authors.add(comment.author);
    (comment.replies || []).forEach(walk);
  };
  comments.forEach(walk);
  return [...authors];
}

function recordHistory(options) {
  const dataDir = resolveDataDir(options.dataDir);
  const {
    screenshotPath,
    videoTitle,
    videoUrl,
    source,
    comments,
    theme,
    width,
    outputPath,
    png
  } = options;
  const id = createHistoryId();
  const directory = path.join(itemsDir(dataDir), id);
  fs.mkdirSync(directory, { recursive: true });
  fs.copyFileSync(screenshotPath, path.join(directory, 'screenshot.png'));
  fs.writeFileSync(
    path.join(directory, 'comments.json'),
    `${JSON.stringify({ videoTitle, videoUrl, comments }, null, 2)}\n`
  );
  const meta = {
    id,
    createdAt: new Date().toISOString(),
    videoTitle: videoTitle || '',
    videoUrl: videoUrl || '',
    source,
    theme: theme || '',
    width: width || null,
    commentCount: comments.length,
    replyCount: countReplies(comments),
    authors: collectAuthors(comments),
    png: png || null,
    screenshot: 'screenshot.png',
    outputPath: outputPath ? path.resolve(outputPath) : null
  };
  fs.writeFileSync(path.join(directory, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return { ...meta, directory };
}

function listItemIds(dataDir) {
  const directory = itemsDir(dataDir);
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse();
}

function loadMeta(dataDir, id) {
  const directory = itemPath(dataDir, id);
  const metaPath = path.join(directory, 'meta.json');
  if (!fs.existsSync(metaPath)) {
    throw new AppError('HISTORY_NOT_FOUND', `No history item with id: ${id}`);
  }
  return { ...readJson(metaPath), directory };
}

function listHistory({ dataDir, limit = 20 } = {}) {
  dataDir = resolveDataDir(dataDir);
  const ids = listItemIds(dataDir).slice(0, limit);
  return ids.map((id) => {
    const meta = loadMeta(dataDir, id);
    return { ...meta, screenshotPath: path.join(meta.directory, meta.screenshot || 'screenshot.png') };
  });
}

function loadItemComments(dataDir, id) {
  const file = path.join(itemPath(dataDir, id), 'comments.json');
  if (!fs.existsSync(file)) return { videoTitle: '', videoUrl: '', comments: [] };
  return readJson(file);
}

function searchHistory({ dataDir, query, author, video, since, limit = 50 } = {}) {
  dataDir = resolveDataDir(dataDir);
  const sinceDate = parseDateStart(since, '--since');
  const queryText = query ? String(query).toLowerCase() : null;
  const authorText = author ? String(author).toLowerCase() : null;
  const videoText = video ? String(video).toLowerCase() : null;
  const results = [];
  for (const id of listItemIds(dataDir)) {
    if (results.length >= limit) break;
    const meta = loadMeta(dataDir, id);
    if (sinceDate && new Date(meta.createdAt) < sinceDate) continue;
    if (videoText && !String(meta.videoTitle || '').toLowerCase().includes(videoText)) continue;
    const payload = loadItemComments(dataDir, id);
    const comments = payload.comments || [];
    const commentTexts = [];
    const commentAuthors = [];
    const walk = (comment) => {
      commentTexts.push(String(comment.text || ''));
      commentAuthors.push(String(comment.author || ''));
      (comment.replies || []).forEach(walk);
    };
    comments.forEach(walk);
    if (authorText && !commentAuthors.some((name) => name.toLowerCase().includes(authorText))) continue;
    if (queryText) {
      const haystack = [...commentTexts, ...commentAuthors, String(meta.videoTitle || '')]
        .join('\n')
        .toLowerCase();
      if (!haystack.includes(queryText)) continue;
    }
    results.push({
      ...meta,
      screenshotPath: path.join(meta.directory, meta.screenshot || 'screenshot.png')
    });
  }
  return results;
}

function getHistoryItem({ dataDir, id }) {
  dataDir = resolveDataDir(dataDir);
  const meta = loadMeta(dataDir, id);
  const payload = loadItemComments(dataDir, id);
  return {
    ...meta,
    videoTitle: payload.videoTitle || meta.videoTitle,
    videoUrl: payload.videoUrl || meta.videoUrl,
    screenshotPath: path.join(meta.directory, meta.screenshot || 'screenshot.png'),
    comments: payload.comments || []
  };
}


function deleteHistoryItem({ dataDir, id }) {
  dataDir = resolveDataDir(dataDir);
  const meta = loadMeta(dataDir, id);
  fs.rmSync(meta.directory, { recursive: true, force: true });
  return { id: meta.id, deleted: true, directory: meta.directory };
}

function listShotFiles(dir, limit = 20) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(png|jpe?g)$/i.test(entry.name))
    .map((entry) => {
      const full = path.join(dir, entry.name);
      const stat = fs.statSync(full);
      return { file: entry.name, bytes: stat.size, mtime: stat.mtime.toISOString(), path: full };
    })
    .sort((a, b) => b.mtime.localeCompare(a.mtime))
    .slice(0, limit);
}

module.exports = {
  createHistoryId,
  deleteHistoryItem,
  listShotFiles,
  getHistoryItem,
  itemsDir,
  listHistory,
  recordHistory,
  resolveDataDir,
  searchHistory
};
