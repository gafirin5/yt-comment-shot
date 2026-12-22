'use strict';

const { AppError } = require('./util');
const { parseYoutubeUrl } = require('./youtube');

const DEFAULT_BASE = 'https://apis.aka.cat/apis/yt/';

function apiBase() {
  const raw = process.env.YT_COMMENT_SHOT_API_BASE || DEFAULT_BASE;
  return raw.endsWith('/') ? raw : `${raw}/`;
}

async function apiGet(endpoint, params, timeoutMs = 20000) {
  const url = new URL(endpoint, apiBase());
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== '') url.searchParams.set(key, String(value));
  }
  let response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'content-type': 'application/json',
        origin: 'https://ytcomment.kmcat.uk',
        referer: 'https://ytcomment.kmcat.uk/',
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      }
    });
  } catch (error) {
    throw new AppError('API_ERROR', `Comments API request failed: ${error.message}`);
  }
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new AppError('API_ERROR', `Comments API returned non-JSON (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    const message = data && data.error ? (data.error.message || JSON.stringify(data.error)) : text.slice(0, 200);
    throw new AppError('API_ERROR', `Comments API HTTP ${response.status}: ${message}`);
  }
  return data;
}

function mapReply(snippet) {
  return {
    author: snippet.authorDisplayName || 'Unknown',
    avatarUrl: snippet.authorProfileImageUrl || '',
    timestamp: snippet.publishedAt || '',
    text: snippet.textDisplay || snippet.textOriginal || '',
    likes: snippet.likeCount == null ? '' : String(snippet.likeCount),
    replies: []
  };
}

function mapThread(item) {
  const top = item && item.snippet && item.snippet.topLevelComment;
  if (!top || !top.snippet) return null;
  const snippet = top.snippet;
  const replies = (item.replies && Array.isArray(item.replies.comments) ? item.replies.comments : [])
    .map((reply) => (reply && reply.snippet ? mapReply(reply.snippet) : null))
    .filter(Boolean);
  return {
    author: snippet.authorDisplayName || 'Unknown',
    avatarUrl: snippet.authorProfileImageUrl || '',
    timestamp: snippet.publishedAt || '',
    text: snippet.textDisplay || snippet.textOriginal || '',
    likes: snippet.likeCount == null ? '' : String(snippet.likeCount),
    replies
  };
}

function mapVideoMeta(video) {
  if (!video || !video.snippet) return {};
  const snippet = video.snippet;
  const stats = video.statistics || {};
  const thumb = snippet.thumbnails || {};
  const channelAvatarUrl = thumb.default ? thumb.default.url : '';
  return {
    channelTitle: snippet.channelTitle || '',
    channelAvatarUrl: channelAvatarUrl || '',
    publishedAt: snippet.publishedAt || '',
    viewCount: stats.viewCount || '',
    likeCount: stats.likeCount || '',
    commentCount: stats.commentCount || ''
  };
}

function mapCommentThreads(data) {
  const items = data && Array.isArray(data.items) ? data.items : [];
  return items.map(mapThread).filter(Boolean);
}

async function fetchAkaComments({ url, maxComments = 50, includeReplies = false, sort = 'top', timeoutMs = 20000 }) {
  const parsed = parseYoutubeUrl(url);
  const videoId = parsed.videoId;
  const perPage = Math.min(100, Math.max(1, maxComments));
  const order = sort === 'newest' ? 'time' : 'relevance';
  let pageToken = '';
  let comments = [];
  let pages = 0;
  let videoMeta = {};
  let videoTitle = '';
  let warnings = [];

  try {
    const videoData = await apiGet('videos', { part: 'snippet,statistics', id: videoId }, timeoutMs);
    const video = videoData && Array.isArray(videoData.items) ? videoData.items[0] : null;
    if (video) {
      videoMeta = mapVideoMeta(video);
      videoTitle = video.snippet.title || '';
    }
  } catch (error) {
    warnings.push(`Could not load video metadata: ${error.message}`);
  }

  while (comments.length < maxComments && pages < 20) {
    const data = await apiGet('commentThreads', {
      part: 'snippet,replies',
      videoId,
      maxResults: perPage,
      order,
      textFormat: 'plainText',
      pageToken
    }, timeoutMs);
    const batch = mapCommentThreads(data);
    for (const comment of batch) {
      if (!includeReplies) comment.replies = [];
      comments.push(comment);
    }
    if (comments.length > maxComments) comments = comments.slice(0, maxComments);
    pageToken = data && data.nextPageToken ? data.nextPageToken : '';
    pages += 1;
    if (!pageToken || batch.length === 0) break;
  }

  return {
    provider: 'api',
    videoId,
    videoTitle,
    videoUrl: parsed.url,
    comments,
    meta: videoMeta,
    warnings,
    sortApplied: order === 'time' ? 'newest' : 'top'
  };
}

module.exports = { fetchAkaComments, mapCommentThreads, mapVideoMeta, mapThread, apiGet };
