'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { deleteHistoryItem, listHistory, listShotFiles } = require('../lib/history');

test('listShotFiles lists newest images only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcs-shots-'));
  fs.writeFileSync(path.join(dir, 'a.png'), 'x');
  fs.writeFileSync(path.join(dir, 'b.jpg'), 'yy');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'no');
  const shots = listShotFiles(dir, 10);
  assert.equal(shots.length, 2);
  assert.ok(shots.every((shot) => /\.(png|jpe?g)$/.test(shot.file)));
  assert.equal(listShotFiles(path.join(dir, 'missing')).length, 0);
});

test('web server serves UI, renders JSON offline, lists shots and serves the image', async () => {
  const port = 19000 + Math.floor(Math.random() * 500);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcs-web-'));
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YT_COMMENT_SHOT_WEB_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('web server did not start')), 10000);
      child.stdout.on('data', (chunk) => {
        if (String(chunk).includes('web UI')) { clearTimeout(timer); resolve(); }
      });
      child.on('exit', (code) => reject(new Error(`server exited ${code}`)));
    });
    const health = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
    assert.equal(health.ok, true);
    const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
    assert.match(html, /yt-comment-shot/);
    const payload = {
      videoTitle: 'T',
      comments: [{ author: '@a', timestamp: '2026-12-20T00:00:00Z', text: 'Hello 🎬', likes: '5' }]
    };
    const render = await (await fetch(`http://127.0.0.1:${port}/api/render`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'json', input: payload, design: 'youtube', lang: 'id', format: 'jpeg' })
    })).json();
    assert.equal(render.ok, true);
    assert.match(render.pngUrl, /^\/shots\/.+\.jpg$/);
    const image = await fetch(`http://127.0.0.1:${port}${render.pngUrl}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.ok((await image.arrayBuffer()).byteLength > 5000);
    const shots = await (await fetch(`http://127.0.0.1:${port}/api/shots?limit=5`)).json();
    assert.equal(shots.ok, true);
    assert.ok(shots.shots.length >= 1);
  } finally {
    child.kill('SIGTERM');
  }
});
