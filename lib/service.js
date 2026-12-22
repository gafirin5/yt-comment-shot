'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { renderCommentsToPng, normalizeCommentsPayload } = require('./render');
const { captureYoutubeComments } = require('./youtube');
const { fetchAkaComments } = require('./provider-api');
const { recordHistory, resolveDataDir } = require('./history');
const { AppError } = require('./util');
const { filterComments, selectComment, exportComments, hasCode } = require('./filter');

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
    commentCount: rendered.commentCount,
    replyCount: rendered.replyCount
  };
}

function processComments(comments, options = {}) {
  const { maxComments, query, minLikes, onlyWithCode, since, until, select, exportPath } = options;
  const totalComments = comments.length;
  const filters = {
    query: query ? String(query) : null,
    minLikes: minLikes == null || minLikes === '' ? null : Number(minLikes),
    onlyWithCode: Boolean(onlyWithCode),
    since: since || null,
    until: until || null,
    select: select ? String(select) : null
  };
  let result = filterComments(comments, { query, minLikes, onlyWithCode, since, until });
  if (result.length === 0) {
    throw new AppError('NO_MATCHES', 'No comments match the given filters; refusing to write an empty screenshot.');
  }
  const filteredCount = result.length;
  result = selectComment(result, select);
  if (maxComments && result.length > maxComments) result = result.slice(0, maxComments);
  filters.applied = filters.query != null || filters.minLikes != null || filters.onlyWithCode || filters.since != null || filters.until != null || filters.select != null;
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
    minLikes,
    onlyWithCode,
    since,
    until,
    select,
    exportPath,
    provider = 'auto'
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
    maxComments, query, minLikes, onlyWithCode, since, until, select, exportPath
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
    meta: captured.meta || {}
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
    query, minLikes, onlyWithCode, since, until, select, exportPath
  } = options;
  if (!output) throw new AppError('USAGE', '--output is required');
  const normalized = normalizeCommentsPayload(payload);
  if (normalized.comments.length === 0) {
    throw new AppError('INPUT_INVALID', 'The input contains no comments; refusing to write an empty screenshot.');
  }

  const processed = processComments(normalized.comments, {
    maxComments, query, minLikes, onlyWithCode, since, until, select, exportPath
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
    meta: normalized.meta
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
