'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { readPngInfo } = require('../lib/png');
const { EXAMPLE_INPUT, runCli, tempDir } = require('./support');

function cleanup(t, ...dirs) {
  t.after(() => {
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  });
}

test('CLI offline capture records history and history list/search/get work', async (t) => {
  const dataDir = tempDir();
  const outDir = tempDir();
  cleanup(t, dataDir, outDir);
  const output = path.join(outDir, 'shot.png');

  const capture = await runCli(['--input', EXAMPLE_INPUT, '--output', output, '--json'], { dataDir });
  assert.equal(capture.code, 0, capture.stderr);
  const meta = JSON.parse(capture.stdout);
  assert.equal(meta.ok, true);
  assert.equal(meta.source, 'json');
  assert.equal(meta.commentCount, 8);
  assert.equal(meta.replyCount, 4);
  assert.ok(meta.history && meta.history.id);
  const png = readPngInfo(output);
  assert.equal(meta.png.width, png.width);
  assert.equal(meta.png.height, png.height);
  assert.equal(meta.png.bytes, png.bytes);
  assert.ok(png.bytes > 10000);

  const list = await runCli(['history', 'list', '--json'], { dataDir });
  assert.equal(list.code, 0, list.stderr);
  const listed = JSON.parse(list.stdout);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, meta.history.id);

  const byQuery = JSON.parse((await runCli(['history', 'search', '--query', 'CRDT', '--json'], { dataDir })).stdout);
  assert.equal(byQuery.length, 1);
  const byMissingQuery = JSON.parse((await runCli(['history', 'search', '--query', 'zzz-not-there', '--json'], { dataDir })).stdout);
  assert.equal(byMissingQuery.length, 0);

  const byAuthor = JSON.parse((await runCli(['history', 'search', '--author', 'budi', '--json'], { dataDir })).stdout);
  assert.equal(byAuthor.length, 1);
  const byVideo = JSON.parse((await runCli(['history', 'search', '--video', 'Quiet Revolution', '--json'], { dataDir })).stdout);
  assert.equal(byVideo.length, 1);
  const bySince = JSON.parse((await runCli(['history', 'search', '--since', '2000-01-01', '--json'], { dataDir })).stdout);
  assert.equal(bySince.length, 1);
  const byFuture = JSON.parse((await runCli(['history', 'search', '--since', '2999-01-01', '--json'], { dataDir })).stdout);
  assert.equal(byFuture.length, 0);

  const get = await runCli(['history', 'get', meta.history.id, '--json'], { dataDir });
  assert.equal(get.code, 0, get.stderr);
  const item = JSON.parse(get.stdout);
  assert.equal(item.id, meta.history.id);
  assert.equal(item.comments.length, 8);
  assert.ok(fs.existsSync(item.screenshotPath));

  const human = await runCli(['history', 'get', meta.history.id], { dataDir });
  assert.match(human.stdout, /Comments: 8 \(\+4 replies\)/);
});

test('CLI applies --max-comments, --theme, --html-out and --no-history', async (t) => {
  const dataDir = tempDir();
  const outDir = tempDir();
  cleanup(t, dataDir, outDir);
  const output = path.join(outDir, 'three.png');
  const htmlPath = path.join(outDir, 'three.html');

  const capture = await runCli(
    [
      '--input', EXAMPLE_INPUT,
      '--output', output,
      '--max-comments', '3',
      '--theme', 'light',
      '--html-out', htmlPath,
      '--no-history',
      '--json'
    ],
    { dataDir }
  );
  assert.equal(capture.code, 0, capture.stderr);
  const meta = JSON.parse(capture.stdout);
  assert.equal(meta.commentCount, 3);
  assert.equal(meta.replyCount, 3);
  assert.equal(meta.theme, 'light');
  assert.equal(meta.history, null);

  const html = fs.readFileSync(htmlPath, 'utf8');
  assert.match(html, /clearest explanation of local-first sync/);
  assert.doesNotMatch(html, /Watched at 1\.5x/);

  const list = await runCli(['history', 'list', '--json'], { dataDir });
  assert.equal(JSON.parse(list.stdout).length, 0);
});

test('CLI refuses empty comments and writes no PNG', async (t) => {
  const outDir = tempDir();
  const dataDir = tempDir();
  cleanup(t, outDir, dataDir);
  const input = path.join(outDir, 'empty.json');
  fs.writeFileSync(input, JSON.stringify({ videoTitle: 'Empty', comments: [] }));
  const output = path.join(outDir, 'empty.png');

  const result = await runCli(['--input', input, '--output', output, '--json'], { dataDir });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /no comments/i);
  assert.equal(fs.existsSync(output), false);
  const errorJson = JSON.parse(result.stdout);
  assert.equal(errorJson.ok, false);
  assert.equal(errorJson.error.code, 'INPUT_INVALID');
});

test('CLI reports usage errors with exit code 2', async (t) => {
  const outDir = tempDir();
  cleanup(t, outDir);
  const output = path.join(outDir, 'x.png');

  const missingOutput = await runCli(['--input', EXAMPLE_INPUT]);
  assert.equal(missingOutput.code, 2);
  assert.match(missingOutput.stderr, /--output/);

  const bothSources = await runCli(['--url', 'https://youtu.be/x', '--input', EXAMPLE_INPUT, '--output', output]);
  assert.equal(bothSources.code, 2);

  const badTheme = await runCli(['--input', EXAMPLE_INPUT, '--output', output, '--theme', 'neon']);
  assert.equal(badTheme.code, 2);
  assert.match(badTheme.stderr, /theme/i);

  const badWidth = await runCli(['--input', EXAMPLE_INPUT, '--output', output, '--width', '10']);
  assert.equal(badWidth.code, 2);
});

test('CLI rejects invalid JSON input', async (t) => {
  const outDir = tempDir();
  cleanup(t, outDir);
  const input = path.join(outDir, 'broken.json');
  fs.writeFileSync(input, '{ not json');
  const result = await runCli(['--input', input, '--output', path.join(outDir, 'broken.png')]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /INPUT_INVALID/);
});
