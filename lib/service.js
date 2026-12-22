'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { renderCommentsToPng, normalizeCommentsPayload } = require('./render');
const { captureYoutubeComments } = require('./youtube');
const { recordHistory, resolveDataDir } = require('./history');
const { AppError } = require('./util');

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
    saveHistory = true
  } = options;

  if (!url) throw new AppError('USAGE', '--url is required');
  if (!output) throw new AppError('USAGE', '--output is required');

  const captured = await captureYoutubeComments({
    url,
    maxComments,
    includeReplies,
    sort,
    proxy,
    cookiesPath,
    timeoutMs
  });
  if (captured.comments.length === 0) {
    throw new AppError('NO_COMMENTS', 'YouTube returned no comments; refusing to write an empty screenshot.');
  }

  const rendered = await renderCommentsToPng({
    videoTitle: captured.videoTitle,
    videoUrl: captured.videoUrl,
    comments: captured.comments,
    theme,
    width,
    htmlOut,
    clean,
    design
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
      comments: captured.comments,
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
    videoTitle: captured.videoTitle,
    videoUrl: captured.videoUrl,
    sortApplied: captured.sortApplied,
    warnings: captured.warnings,
    history,
    ...summary
  };
}

async function captureFromJson(options) {
  const { payload, baseDir, output, theme = 'dark', width = 720, maxComments, htmlOut, dataDir, clean = false, design = 'classic', saveHistory = true } = options;
  if (!output) throw new AppError('USAGE', '--output is required');
  const normalized = normalizeCommentsPayload(payload);
  if (maxComments && normalized.comments.length > maxComments) {
    normalized.comments = normalized.comments.slice(0, maxComments);
  }
  if (normalized.comments.length === 0) {
    throw new AppError('INPUT_INVALID', 'The input contains no comments; refusing to write an empty screenshot.');
  }

  const rendered = await renderCommentsToPng({
    videoTitle: normalized.videoTitle,
    videoUrl: normalized.videoUrl,
    comments: normalized.comments,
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
      comments: normalized.comments,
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
    history,
    ...summary
  };
}

module.exports = { captureFromJson, captureFromUrl };
