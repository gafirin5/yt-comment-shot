'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { fetchAkaComments, mapCommentThreads, mapVideoMeta } = require('../lib/provider-api');
const { parseYoutubeUrl } = require('../lib/youtube');

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return JSON.stringify(data); }
  };
}

test('parseYoutubeUrl accepts watch, shorts and youtu.be URLs', () => {
  assert.equal(parseYoutubeUrl('https://www.youtube.com/watch?v=9aNt6_xz4TU&t=1').videoId, '9aNt6_xz4TU');
  assert.equal(parseYoutubeUrl('https://youtube.com/shorts/1coQPOB4i_A?si=x').videoId, '1coQPOB4i_A');
  assert.equal(parseYoutubeUrl('https://youtu.be/abcDEF12345').videoId, 'abcDEF12345');
  assert.throws(() => parseYoutubeUrl('https://example.com/watch?v=x'), /Not a supported YouTube URL/);
});

test('mapCommentThreads maps top-level comments and replies', () => {
  const data = {
    items: [{
      snippet: {
        topLevelComment: {
          snippet: {
            authorDisplayName: '@alice',
            authorProfileImageUrl: 'https://img/a.jpg',
            publishedAt: '2026-12-01T10:00:00Z',
            textDisplay: 'Hello ❤',
            likeCount: 1200
          }
        }
      },
      replies: {
        comments: [{ snippet: { authorDisplayName: '@bob', textDisplay: 'Reply', likeCount: 4, publishedAt: '2026-12-02T00:00:00Z' } }]
      }
    }, { snippet: {} }]
  };
  const mapped = mapCommentThreads(data);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].author, '@alice');
  assert.equal(mapped[0].likes, '1200');
  assert.equal(mapped[0].replies.length, 1);
  assert.equal(mapped[0].replies[0].author, '@bob');
  assert.equal(mapCommentThreads({ items: [] }).length, 0);
});

test('mapVideoMeta extracts channel, stats and avatar', () => {
  const meta = mapVideoMeta({
    snippet: {
      title: 'T', channelTitle: 'C', publishedAt: '2026-01-01T00:00:00Z',
      thumbnails: { default: { url: 'https://img/ch.jpg' } }
    },
    statistics: { viewCount: '10', likeCount: '5', commentCount: '2' }
  });
  assert.equal(meta.channelTitle, 'C');
  assert.equal(meta.channelAvatarUrl, 'https://img/ch.jpg');
  assert.equal(meta.viewCount, '10');
  assert.equal(meta.commentCount, '2');
});

test('fetchAkaComments uses the API proxy, paginates and honours includeReplies', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  const pages = [
    {
      items: [{
        snippet: { topLevelComment: { snippet: { authorDisplayName: '@a', textDisplay: 'one', likeCount: 3, publishedAt: '2026-12-01T00:00:00Z' } } },
        replies: { comments: [{ snippet: { authorDisplayName: '@r', textDisplay: 'reply' } }] }
      }],
      nextPageToken: 'PAGE2'
    },
    {
      items: [{
        snippet: { topLevelComment: { snippet: { authorDisplayName: '@b', textDisplay: 'two', likeCount: 5, publishedAt: '2026-12-03T00:00:00Z' } } }
      }]
    }
  ];
  let pageIndex = 0;
  global.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/videos')) {
      return jsonResponse({ items: [{ snippet: { title: 'Video T', channelTitle: 'Chan', thumbnails: {} }, statistics: { viewCount: '99' } }] });
    }
    return jsonResponse(pages[pageIndex++]);
  };
  try {
    const result = await fetchAkaComments({ url: 'https://www.youtube.com/watch?v=9aNt6_xz4TU', maxComments: 2, includeReplies: true, sort: 'newest' });
    assert.equal(result.provider, 'api');
    assert.equal(result.videoTitle, 'Video T');
    assert.equal(result.comments.length, 2);
    assert.equal(result.comments[0].replies.length, 1);
    assert.equal(result.sortApplied, 'newest');
    assert.equal(calls.length, 3);
    assert.match(calls[1], /commentThreads\?.*order=time/);
    assert.match(calls[2], /pageToken=PAGE2/);
  } finally {
    global.fetch = originalFetch;
  }
});
