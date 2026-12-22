'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const { normalizeCommentsPayload, renderCommentsToPng } = require('../lib/render');
const { pngDimensions } = require('../lib/png');
const { EXAMPLE_INPUT } = require('./support');

test('offline render produces a valid PNG and embeds comment text in the HTML', async () => {
  const payload = JSON.parse(fs.readFileSync(EXAMPLE_INPUT, 'utf8'));
  const normalized = normalizeCommentsPayload(payload);
  const result = await renderCommentsToPng({
    videoTitle: normalized.videoTitle,
    videoUrl: normalized.videoUrl,
    comments: normalized.comments,
    theme: 'dark',
    width: 720,
    generatedAt: new Date('2026-01-01T00:00:00Z')
  });

  assert.ok(result.bytes > 10000, `expected a real PNG, got ${result.bytes} bytes`);
  assert.equal(result.width, 1440);
  assert.ok(result.height > 500);
  assert.deepEqual(pngDimensions(result.buffer), { width: result.width, height: result.height });
  assert.equal(result.commentCount, 8);
  assert.equal(result.replyCount, 4);

  assert.match(result.html, /clearest explanation of local-first sync/);
  assert.match(result.html, /Saya suka penjelasannya/);
  assert.match(result.html, /data:image\/svg\+xml;base64/);
  assert.match(result.html, /<br>/, 'multi-line comment text should become <br>');
});

test('offline render escapes HTML from input', async () => {
  const result = await renderCommentsToPng({
    comments: [{ author: '<b>evil</b>', timestamp: 'now', text: '<script>alert(1)</script>' }],
    theme: 'light',
    width: 480,
    generatedAt: new Date('2026-01-01T00:00:00Z')
  });
  assert.doesNotMatch(result.html, /<script>alert\(1\)<\/script>/);
  assert.match(result.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(result.width, 960);
});

test('normalizeCommentsPayload rejects malformed input', () => {
  assert.throws(() => normalizeCommentsPayload({ nope: true }), /comments/);
  assert.throws(() => normalizeCommentsPayload({ comments: ['x'] }), /must be an object/);
});

test('pngDimensions rejects non-PNG data', () => {
  assert.throws(() => pngDimensions(Buffer.from('not a png at all, really not')), /Not a PNG/);
});
