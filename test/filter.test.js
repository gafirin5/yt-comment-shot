'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { hasCode, filterComments, selectComment, exportComments, toCsv, toMarkdown } = require('../lib/filter');
const { processComments } = require('../lib/service');
const { normalizeCommentsPayload, renderCommentsToPng } = require('../lib/render');

const sample = [
  { author: '@alice', timestamp: '2026-12-01T10:00:00Z', likes: '1.2K', text: 'Just a nice comment', replies: [] },
  { author: '@bob', timestamp: '2026-12-10T10:00:00Z', likes: '42', text: 'Here is my fix:\n```js\nfunction add(a, b) { return a + b; }\n```', replies: [] },
  { author: '@carol', timestamp: '2026-12-15T10:00:00Z', likes: '7', text: 'def hello():\n    print("hi")', replies: [] },
  { author: '@dave', timestamp: '2026-12-20T10:00:00Z', likes: '900', text: 'Another normal comment', replies: [] }
];

test('hasCode detects fenced blocks and code-like text but not plain comments', () => {
  assert.equal(hasCode(sample[0].text), false);
  assert.equal(hasCode(sample[1].text), true);
  assert.equal(hasCode(sample[2].text), true);
  assert.equal(hasCode('SO FLUFFYYYYY ❤❤❤❤❤❤'), false);
  assert.equal(hasCode('const x = 42;'), true);
  assert.equal(hasCode('SELECT * FROM users WHERE id = 1'), true);
});

test('filterComments applies query, min-likes, only-with-code and date bounds', () => {
  assert.equal(filterComments(sample, { query: 'NORMAL' }).length, 1);
  assert.equal(filterComments(sample, { minLikes: '50' }).length, 2);
  assert.equal(filterComments(sample, { minLikes: 800 }).length, 2);
  assert.equal(filterComments(sample, { onlyWithCode: true }).length, 2);
  assert.equal(filterComments(sample, { since: '2026-12-14', until: '2026-12-15' }).length, 1);
  assert.equal(filterComments(sample, { since: '2026-12-16' }).length, 1);
  assert.throws(() => filterComments(sample, { since: 'not-a-date' }), /Invalid --since/);
});

test('selectComment picks top, longest, first, index and author', () => {
  assert.equal(selectComment(sample, 'top')[0].author, '@alice');
  assert.equal(selectComment(sample, 'longest')[0].author, '@bob');
  assert.equal(selectComment(sample, 'first')[0].author, '@alice');
  assert.equal(selectComment(sample, '2')[0].author, '@bob');
  assert.equal(selectComment(sample, '@carol')[0].author, '@carol');
  assert.equal(selectComment(sample, 'dave')[0].author, '@dave');
  assert.throws(() => selectComment(sample, '@nobody'), /No comment author matches/);
  assert.throws(() => selectComment(sample, '99'), /out of range/);
});

test('processComments filters then selects and reports counts', () => {
  const processed = processComments(sample, { onlyWithCode: true, select: 'top' });
  assert.equal(processed.totalComments, 4);
  assert.equal(processed.filteredCount, 2);
  assert.equal(processed.comments.length, 1);
  assert.equal(processed.comments[0].author, '@bob');
  assert.equal(processed.filters.onlyWithCode, true);
  assert.throws(() => processComments(sample, { query: 'zzz-no-match' }), /No comments match/);
});

test('exportComments writes JSON and CSV', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcs-export-'));
  const jsonPath = path.join(dir, 'out.json');
  const csvPath = path.join(dir, 'out.csv');
  exportComments(jsonPath, { videoTitle: 'T', videoUrl: 'U', comments: sample });
  exportComments(csvPath, { comments: sample });
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  assert.equal(data.comments.length, 4);
  assert.equal(data.videoTitle, 'T');
  const csv = fs.readFileSync(csvPath, 'utf8');
  assert.match(csv, /^author,timestamp,likes,text,replies\n/);
  assert.match(csv, /"Here is my fix/);
  assert.equal(toCsv([{ author: 'a"b', text: 'x,y' }]), 'author,timestamp,likes,text,replies\n"a""b",,,"x,y",0\n');
});

test('renderText/html renders fenced code blocks and inline code', async () => {
  const payload = normalizeCommentsPayload({
    comments: [{
      author: '@bob',
      timestamp: '2026-12-10T10:00:00Z',
      likes: '42',
      text: 'Use `npm test` then:\n```js\nconst a = 1 < 2;\nconsole.log(a);\n```'
    }]
  });
  const result = await renderCommentsToPng({
    comments: payload.comments,
    theme: 'dark',
    width: 720,
    design: 'youtube',
    generatedAt: new Date('2026-12-21T00:00:00Z')
  });
  assert.match(result.html, /<code class="inline-code">npm test<\/code>/);
  assert.match(result.html, /<pre class="code" data-lang="js"><code>/);
  assert.match(result.html, /&lt; <span class="n">2<\/span>;/);
  assert.ok(result.bytes > 10000);
});

test('multi-select, random, regex filter and ordering work', () => {
  const multi = selectComment(sample, '1,3');
  assert.deepEqual(multi.map((c) => c.author), ['@alice', '@carol']);
  const byAuthors = selectComment(sample, '@alice,@dave');
  assert.deepEqual(byAuthors.map((c) => c.author), ['@alice', '@dave']);
  assert.equal(selectComment(sample, 'random').length, 1);
  assert.equal(filterComments(sample, { queryRegex: '(def|function)' }).length, 2);
  assert.throws(() => filterComments(sample, { queryRegex: '([' }), /Invalid --query-regex/);

  const ordered = processComments(sample, { order: 'likes', select: '1,2' });
  assert.deepEqual(ordered.comments.map((c) => c.author), ['@alice', '@dave']);
  const oldest = processComments(sample, { order: 'oldest', select: 'first' });
  assert.equal(oldest.comments[0].author, '@alice');
});

test('youtube labels can be Indonesian and code gets syntax highlighting', async () => {
  const { renderCommentsToPng, normalizeCommentsPayload } = require('../lib/render');
  const { imageDimensions } = require('../lib/png');
  const payload = normalizeCommentsPayload({
    comments: [{ author: '@bob', timestamp: '2026-12-10T10:00:00Z', likes: '42', text: '```js\nconst a = 1; // hi\n```' }]
  });
  const result = await renderCommentsToPng({
    comments: payload.comments,
    theme: 'dark',
    width: 720,
    design: 'youtube',
    lang: 'id',
    format: 'jpeg',
    quality: 85,
    generatedAt: new Date('2026-12-21T00:00:00Z')
  });
  assert.match(result.html, /Komentar/);
  assert.match(result.html, /Tambahkan komentar/);
  assert.match(result.html, /class="k">const<\/span>/);
  assert.match(result.html, /class="c">\/\/ hi<\/span>/);
  assert.equal(result.format, 'jpeg');
  assert.deepEqual(imageDimensions(result.buffer), { width: result.width, height: result.height });
  assert.ok(result.bytes > 5000);
});

test('toMarkdown and export .md render title, comments, replies and stats', () => {
  const md = toMarkdown({
    videoTitle: 'My Video',
    videoUrl: 'https://www.youtube.com/watch?v=X',
    meta: { viewCount: '10', likeCount: '5' },
    comments: [{ author: '@a', timestamp: '2026-12-01', likes: '7', text: 'line1\nline2', replies: [{ author: '@r', text: 'reply', likes: '2' }] }]
  });
  assert.match(md, /^# My Video/);
  assert.match(md, /Source: https:\/\/www\.youtube\.com\/watch\?v=X/);
  assert.match(md, /## @a · 👍 7/);
  assert.match(md, /> line1\n> line2/);
  assert.match(md, /- \*\*@r\*\* · 👍 2: reply/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcs-md-'));
  const out = path.join(dir, 'out.md');
  exportComments(out, { videoTitle: 'T', comments: [{ author: '@a', text: 'hi' }] });
  assert.match(fs.readFileSync(out, 'utf8'), /# T/);
});
