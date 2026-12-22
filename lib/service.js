'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { renderCommentsToPng, normalizeCommentsPayload } = require('./render');
const { captureYoutubeComments } = require('./youtube');
const { fetchAkaComments } = require('./provider-api');
const { recordHistory, resolveDataDir } = require('./history');
const { AppError } = require('./util');
const { filterComments, selectComment, exportComments, hasCode, parseCount } = require('./filter');

function ensureParent(filePath) {
  fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
}

function writePng(buffer, outputPath) {
  ensureParent(outputPath);
  fs.writeFileSync(outputPath, buffer);
}

function summarizePng(rendered, outputPath) {
  return {
    output: path.resolve(outputPath),
    png: { width: rendered.width, height: rendered.height, bytes: rendered.bytes },
    theme: rendered.theme,
    width: rendered.cssWidth,
    deviceScaleFactor: rendered.deviceScaleFactor,
    format: rendered.format || 'png',
    commentCount: rendered.commentCount,
    replyCount: rendered.replyCount
  };
}

function sortComments(comments, order) {
  if (!order || order === 'default' || order === 'as-is') return comments;
  const result = comments.slice();
  if (order === 'likes' || order === 'top') {
    result.sort((a, b) => parseCount(b.likes) - parseCount(a.likes));
  } else if (order === 'newest' || order === 'oldest') {
    const time = (comment) => {
      const raw = String(comment.timestamp || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}/.test(raw)) return null;
      const value = new Date(raw).getTime();
      return Number.isNaN(value) ? null : value;
    };
    result.sort((a, b) => {
      const ta = time(a); const tb = time(b);
      if (ta == null && tb == null) return 0;
      if (ta == null) return 1;
      if (tb == null) return -1;
      return order === 'newest' ? tb - ta : ta - tb;
    });
  } else {
    throw new AppError('USAGE', `Unknown --order: ${order}`, 'Use likes, newest, oldest or default.');
  }
  return result;
}

function processComments(comments, options = {}) {
  const { maxComments, query, queryRegex, minLikes, onlyWithCode, since, until, select, exportPath, order } = options;
  const totalComments = comments.length;
  const filters = {
    query: query ? String(query) : null,
    queryRegex: queryRegex ? String(queryRegex) : null,
    minLikes: minLikes == null || minLikes === '' ? null : parseCount(minLikes),
    onlyWithCode: Boolean(onlyWithCode),
    since: since || null,
    until: until || null,
    select: select ? String(select) : null,
    order: order || null
  };
  let result = filterComments(comments, { query, queryRegex, minLikes, onlyWithCode, since, until });
  if (result.length === 0) {
    throw new AppError('NO_MATCHES', 'No comments match the given filters; refusing to write an empty screenshot.');
  }
  result = sortComments(result, order);
  const filteredCount = result.length;
  result = selectComment(result, select);
  if (maxComments && result.length > maxComments) result = result.slice(0, maxComments);
  filters.applied = filters.query != null || filters.queryRegex != null || filters.minLikes != null || filters.onlyWithCode || filters.since != null || filters.until != null || filters.select != null || filters.order != null;
  return { comments: result, totalComments, filteredCount, filters };
}

async function captureFromUrl(options) {
  const {
    url,
    output,
    maxComments = 50,
    includeReplies = false,
    sort = 'top',
    proxy,
    cookiesPath,
    timeoutMs = 60000,
    theme = 'dark',
    width = 720,
    htmlOut,
    dataDir,
    clean = false,
    design = 'classic',
    saveHistory = true,
    query,
    queryRegex,
    order,
    minLikes,
    onlyWithCode,
    since,
    until,
    select,
    exportPath,
    provider = 'auto',
    lang = 'en',
    format = 'png',
    quality = 90
  } = options;

  if (!url) throw new AppError('USAGE', '--url is required');
  if (!output) throw new AppError('USAGE', '--output is required');

  if (!['auto', 'api', 'dom'].includes(provider)) {
    throw new AppError('USAGE', `Unknown provider: ${provider}`, 'Use "auto", "api" or "dom".');
  }
  let captured = null;
  const errors = [];
  if (provider !== 'dom') {
    try {
      const apiResult = await fetchAkaComments({
        url,
        maxComments,
        includeReplies,
        sort,
        timeoutMs: Math.min(timeoutMs, 20000)
      });
      if (apiResult.comments.length === 0) {
        throw new AppError('NO_COMMENTS', 'The comments API returned no comments for this video.');
      }
      captured = apiResult;
    } catch (error) {
      errors.push(error);
      if (provider === 'api') throw error;
    }
  }
  if (!captured) {
    try {
      captured = await captureYoutubeComments({
        url,
        maxComments,
        includeReplies,
        sort,
        proxy,
        cookiesPath,
        timeoutMs
      });
    } catch (error) {
      errors.push(error);
      const detail = errors.map((entry) => `${entry.code || 'ERROR'}: ${entry.message}`).join(' | ');
      throw new AppError(error.code || 'CAPTURE_FAILED', detail, error.hint);
    }
  }
  if (captured.comments.length === 0) {
    throw new AppError('NO_COMMENTS', 'YouTube returned no comments; refusing to write an empty screenshot.');
  }

  const processed = processComments(captured.comments, {
    maxComments, query, queryRegex, minLikes, onlyWithCode, since, until, select, exportPath, order
  });

  const exported = exportComments(exportPath, {
    videoTitle: captured.videoTitle,
    videoUrl: captured.videoUrl,
    comments: processed.comments
  });

  const rendered = await renderCommentsToPng({
    videoTitle: captured.videoTitle,
    videoUrl: captured.videoUrl,
    comments: processed.comments,
    theme,
    width,
    htmlOut,
    clean,
    design,
    meta: captured.meta || {},
    lang,
    format,
    quality
  });
  writePng(rendered.buffer, output);
  const summary = summarizePng(rendered, output);

  let history = null;
  if (saveHistory) {
    const resolvedDataDir = resolveDataDir(dataDir);
    history = recordHistory({
      dataDir: resolvedDataDir,
      screenshotPath: output,
      videoTitle: captured.videoTitle,
      videoUrl: captured.videoUrl,
      source: 'youtube',
      comments: processed.comments,
      theme,
      width: rendered.cssWidth,
      outputPath: output,
      png: summary.png
    });
    history = { id: history.id, directory: history.directory, dataDir: resolvedDataDir };
  }

  return {
    ok: true,
    source: 'youtube',
    provider: captured.provider || 'dom',
    videoTitle: captured.videoTitle,
    videoUrl: captured.videoUrl,
    sortApplied: captured.sortApplied,
    warnings: captured.warnings,
    totalComments: processed.totalComments,
    filteredCount: processed.filteredCount,
    filters: processed.filters,
    exportPath: exported,
    history,
    ...summary
  };
}

async function captureFromJson(options) {
  const {
    payload, baseDir, output, theme = 'dark', width = 720, maxComments, htmlOut,
    dataDir, clean = false, design = 'classic', saveHistory = true,
    query, queryRegex, minLikes, onlyWithCode, since, until, select, exportPath,
    order, lang = 'en', format = 'png', quality = 90
  } = options;
  if (!output) throw new AppError('USAGE', '--output is required');
  const normalized = normalizeCommentsPayload(payload);
  if (normalized.comments.length === 0) {
    throw new AppError('INPUT_INVALID', 'The input contains no comments; refusing to write an empty screenshot.');
  }

  const processed = processComments(normalized.comments, {
    maxComments, query, queryRegex, minLikes, onlyWithCode, since, until, select, exportPath, order
  });

  const exported = exportComments(exportPath, {
    videoTitle: normalized.videoTitle,
    videoUrl: normalized.videoUrl,
    meta: normalized.meta,
    comments: processed.comments
  });

  const rendered = await renderCommentsToPng({
    videoTitle: normalized.videoTitle,
    videoUrl: normalized.videoUrl,
    comments: processed.comments,
    theme,
    width,
    baseDir,
    htmlOut,
    clean,
    design,
    meta: normalized.meta,
    lang,
    format,
    quality
  });
  writePng(rendered.buffer, output);
  const summary = summarizePng(rendered, output);

  let history = null;
  if (saveHistory) {
    const resolvedDataDir = resolveDataDir(dataDir);
    history = recordHistory({
      dataDir: resolvedDataDir,
      screenshotPath: output,
      videoTitle: normalized.videoTitle,
      videoUrl: normalized.videoUrl,
      source: 'json',
      comments: processed.comments,
      theme,
      width: rendered.cssWidth,
      outputPath: output,
      png: summary.png
    });
    history = { id: history.id, directory: history.directory, dataDir: resolvedDataDir };
  }

  return {
    ok: true,
    source: 'json',
    videoTitle: normalized.videoTitle,
    videoUrl: normalized.videoUrl,
    totalComments: processed.totalComments,
    filteredCount: processed.filteredCount,
    filters: processed.filters,
    exportPath: exported,
    history,
    ...summary
  };
}

module.exports = { captureFromJson, captureFromUrl, processComments, hasCode };
