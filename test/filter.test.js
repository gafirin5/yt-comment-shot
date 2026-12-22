'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { hasCode, filterComments, selectComment, exportComments, toCsv } = require('../lib/filter');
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
  assert.match(result.html, /<pre class="code"><code>const a = 1 &lt; 2;\nconsole\.log\(a\);<\/code><\/pre>/);
  assert.ok(result.bytes > 10000);
});
