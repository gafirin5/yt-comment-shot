#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const { captureFromJson, captureFromUrl } = require('./lib/service');
const { listShotFiles } = require('./lib/history');
const { AppError } = require('./lib/util');

const PORT = Number(process.env.PORT || 8892);
const HOST = process.env.HOST || '127.0.0.1';
const DATA_DIR = process.env.YT_COMMENT_SHOT_WEB_DIR ||
  path.join(os.homedir(), '.local', 'share', 'yt-comment-shot', 'web');
const SHOTS_DIR = path.join(DATA_DIR, 'shots');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>yt-comment-shot — screenshot YouTube comments</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Roboto, "DejaVu Sans", Arial, sans-serif; background: #0f0f0f; color: #f1f1f1; }
  header { padding: 20px 24px; border-bottom: 1px solid #272727; display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
  header h1 { margin: 0; font-size: 20px; }
  header span { color: #aaa; font-size: 13px; }
  main { display: grid; grid-template-columns: minmax(320px, 460px) minmax(0, 1fr); gap: 20px; padding: 20px 24px; align-items: start; }
  @media (max-width: 900px) { main { grid-template-columns: 1fr; } }
  .card { background: #181818; border: 1px solid #303030; border-radius: 12px; padding: 16px; }
  label { display: block; font-size: 12px; color: #aaa; margin: 10px 0 4px; }
  input[type=text], textarea, select { width: 100%; background: #0f0f0f; color: #f1f1f1; border: 1px solid #3f3f3f; border-radius: 8px; padding: 9px 10px; font: inherit; font-size: 13px; }
  textarea { min-height: 160px; font-family: "DejaVu Sans Mono", monospace; resize: vertical; }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #ddd; margin-top: 12px; }
  button { margin-top: 16px; width: 100%; background: #3ea6ff; color: #06142a; border: 0; border-radius: 999px; padding: 11px 18px; font: inherit; font-weight: 700; cursor: pointer; }
  button:disabled { opacity: .6; cursor: wait; }
  .error { margin-top: 12px; color: #ff8a80; font-size: 13px; white-space: pre-wrap; }
  .tabs { display: flex; gap: 8px; margin-bottom: 4px; }
  .tab { padding: 6px 14px; border-radius: 999px; border: 1px solid #3f3f3f; background: transparent; color: #ddd; width: auto; margin: 0; font-weight: 500; font-size: 13px; }
  .tab.active { background: #272727; border-color: #666; color: #fff; }
  .result img { max-width: 100%; height: auto; border-radius: 8px; border: 1px solid #303030; display: block; }
  .meta { color: #aaa; font-size: 12px; margin: 10px 0; word-break: break-word; }
  .meta a { color: #3ea6ff; }
  .hint { color: #888; font-size: 12px; margin-top: 6px; line-height: 1.4; }
  .hidden { display: none; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .gallery a { display: block; border: 1px solid #303030; border-radius: 8px; overflow: hidden; background: #0f0f0f; }
  .gallery img { width: 100%; height: 96px; object-fit: cover; object-position: top; display: block; border: 0; border-radius: 0; }
  .gallery .cap { font-size: 10px; color: #888; padding: 5px 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
</head>
<body>
<header><h1>yt-comment-shot</h1><span>YouTube comment screenshot tool — CLI, MCP and web UI</span></header>
<main>
  <section class="card">
    <div class="tabs">
      <button type="button" class="tab active" id="tab-url">YouTube URL</button>
      <button type="button" class="tab" id="tab-json">Comments JSON</button>
    </div>
    <div id="panel-url">
      <label for="url">YouTube watch / Shorts URL</label>
      <input type="text" id="url" placeholder="https://www.youtube.com/watch?v=…">
      <div class="hint">Tries the comments API first, then headless Chromium. On a flagged IP use JSON mode or pass cookies/proxy via the CLI.</div>
    </div>
    <div id="panel-json" class="hidden">
      <label for="json">Comments JSON</label>
      <textarea id="json" spellcheck="false"></textarea>
      <div class="hint">Offline: works without network. Format: {videoTitle, comments:[{author, timestamp, text, likes, replies}]}.</div>
    </div>
    <div class="row">
      <div><label for="design">Design</label>
        <select id="design"><option value="youtube">YouTube comment section</option><option value="clean">Clean cards only</option><option value="classic">Classic sheet</option></select></div>
      <div><label for="theme">Theme</label>
        <select id="theme"><option value="dark">Dark</option><option value="light">Light</option></select></div>
    </div>
    <div class="row">
      <div><label for="lang">UI labels</label>
        <select id="lang"><option value="en">English</option><option value="id">Bahasa Indonesia</option></select></div>
      <div><label for="format">Image format</label>
        <select id="format"><option value="png">PNG</option><option value="jpeg">JPEG (quality 90)</option></select></div>
    </div>
    <div class="row">
      <div><label for="select">Pick comment</label>
        <select id="select"><option value="">All (up to limit)</option><option value="top">Top liked</option><option value="longest">Longest</option><option value="first">First</option></select></div>
      <div><label for="max">Max comments</label><input type="text" id="max" value="1"></div>
    </div>
    <div class="row">
      <div><label for="query">Query text (optional)</label><input type="text" id="query" placeholder="keyword or @author"></div>
      <div><label for="minLikes">Min likes (optional)</label><input type="text" id="minLikes" placeholder="e.g. 100 or 1.2K"></div>
    </div>
    <div class="row">
      <div><label for="queryRegex">Query regex (optional)</label><input type="text" id="queryRegex" placeholder="e.g. fix|solution"></div>
      <div><label for="order">Order</label>
        <select id="order"><option value="">As captured</option><option value="likes">Most likes</option><option value="newest">Newest</option><option value="oldest">Oldest</option></select></div>
    </div>
    <div id="url-extra">
      <div class="row">
        <div><label for="provider">Live provider</label>
          <select id="provider"><option value="auto">auto (API, then browser)</option><option value="api">api (Hadzy proxy)</option><option value="dom">dom (Chromium)</option></select></div>
        <div><label for="selectPick">Custom pick</label>
          <input type="text" id="selectPick" placeholder="e.g. 1,3,5 or @handle"></div>
      </div>
    </div>
    <label class="check"><input type="checkbox" id="onlyCode"> Only comments containing code</label>
    <button type="button" id="run">Capture screenshot</button>
    <div class="error" id="error"></div>
  </section>
  <section class="card result">
    <div class="meta" id="meta">Paste a URL or JSON and press “Capture screenshot”.</div>
    <div id="preview"></div>
    <h2 style="font-size:14px;margin:22px 0 10px;color:#ddd">Recent captures</h2>
    <div id="gallery" class="gallery"></div>
  </section>
</main>
<script>
const SAMPLE = %SAMPLE%;
const $ = (id) => document.getElementById(id);
let mode = 'url';
$('json').value = JSON.stringify(SAMPLE, null, 2);
function setMode(next) {
  mode = next;
  $('tab-url').classList.toggle('active', mode === 'url');
  $('tab-json').classList.toggle('active', mode === 'json');
  $('panel-url').classList.toggle('hidden', mode !== 'url');
  $('panel-json').classList.toggle('hidden', mode !== 'json');
  $('url-extra').classList.toggle('hidden', mode !== 'url');
}
$('tab-url').onclick = () => setMode('url');
$('tab-json').onclick = () => setMode('json');
$('run').onclick = async () => {
  $('error').textContent = '';
  $('run').disabled = true;
  $('meta').textContent = 'Rendering…';
  try {
    const body = {
      mode,
      url: $('url').value.trim(),
      design: $('design').value,
      theme: $('theme').value,
      select: $('selectPick').value.trim() || $('select').value,
      maxComments: $('max').value || undefined,
      query: $('query').value.trim() || undefined,
      queryRegex: $('queryRegex').value.trim() || undefined,
      order: $('order').value || undefined,
      minLikes: $('minLikes').value.trim() || undefined,
      onlyWithCode: $('onlyCode').checked,
      lang: $('lang').value,
      format: $('format').value,
      provider: $('provider').value
    };
    if (mode === 'json') {
      try { body.input = JSON.parse($('json').value); }
      catch (e) { throw new Error('Invalid JSON: ' + e.message); }
    }
    const res = await fetch('/api/render', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Render failed');
    $('meta').innerHTML = '';
    const info = document.createElement('div');
    info.textContent = data.png.width + '×' + data.png.height + ' px · ' + Math.round(data.png.bytes / 1024) + ' KB · ' + data.commentCount + ' comment(s) · ' + data.provider;
    const link = document.createElement('a');
    link.href = data.pngUrl; link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Open / download PNG';
    $('meta').append(info, document.createElement('br'), link);
    const img = document.createElement('img');
    img.src = data.pngUrl + '?t=' + Date.now();
    img.alt = 'Rendered comment screenshot';
    $('preview').replaceChildren(img);
    loadShots();
  } catch (error) {
    $('error').textContent = error.message;
    $('meta').textContent = '';
    $('preview').replaceChildren();
  } finally {
    $('run').disabled = false;
  }
};
async function loadShots() {
  try {
    const res = await fetch('/api/shots?limit=12');
    const data = await res.json();
    $('gallery').replaceChildren();
    for (const shot of data.shots || []) {
      const a = document.createElement('a');
      a.href = shot.url; a.target = '_blank'; a.rel = 'noopener';
      const img = document.createElement('img'); img.src = shot.url; img.alt = shot.file; img.loading = 'lazy';
      const cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = Math.round(shot.bytes / 1024) + ' KB';
      a.append(img, cap); $('gallery').append(a);
    }
    if (!(data.shots || []).length) $('gallery').textContent = 'No captures yet.';
  } catch {}
}
loadShots();
</script>
</body>
</html>`;

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        reject(new AppError('USAGE', 'Request body too large (max 2 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function samplePayload() {
  const samplePath = path.join(__dirname, 'examples', 'single-comment.json');
  try {
    return JSON.parse(fs.readFileSync(samplePath, 'utf8'));
  } catch {
    return { videoTitle: 'Example', comments: [{ author: '@example', text: 'Hello 🎬', likes: '5', timestamp: '2026-12-20', replies: [] }] };
  }
}

async function handleRender(req, res) {
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (error) {
    sendJson(res, 400, { ok: false, error: `Invalid JSON body: ${error.message}` });
    return;
  }
  const mode = body.mode === 'json' ? 'json' : 'url';
  const format = body.format === 'jpeg' ? 'jpeg' : 'png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const file = `shot-${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(16).slice(2, 8)}.${ext}`;
  const output = path.join(SHOTS_DIR, file);
  const options = {
    output,
    design: body.design || 'youtube',
    theme: body.theme || 'dark',
    width: body.width ? Number(body.width) : 720,
    maxComments: body.maxComments ? Number(body.maxComments) : undefined,
    select: body.select || undefined,
    query: body.query || undefined,
    queryRegex: body.queryRegex || undefined,
    order: body.order || undefined,
    minLikes: body.minLikes || undefined,
    onlyWithCode: Boolean(body.onlyWithCode),
    lang: body.lang === 'id' ? 'id' : 'en',
    format,
    quality: 90,
    dataDir: DATA_DIR,
    saveHistory: false
  };
  try {
    let result;
    if (mode === 'json') {
      let payload = body.input;
      if (typeof payload === 'string') payload = JSON.parse(payload);
      result = await captureFromJson({ ...options, payload, baseDir: process.cwd() });
    } else {
      if (!body.url) throw new AppError('USAGE', 'YouTube URL is required.');
      result = await captureFromUrl({
        ...options,
        url: body.url,
        provider: body.provider || 'auto',
        includeReplies: Boolean(body.includeReplies),
        sort: body.sort || 'top',
        timeoutMs: 20000
      });
    }
    sendJson(res, 200, {
      ok: true,
      pngUrl: `/shots/${encodeURIComponent(file)}`,
      provider: result.provider || (mode === 'json' ? 'json' : 'dom'),
      videoTitle: result.videoTitle,
      png: result.png,
      commentCount: result.commentCount,
      filteredCount: result.filteredCount,
      totalComments: result.totalComments
    });
  } catch (error) {
    try { if (fs.existsSync(output)) fs.unlinkSync(output); } catch { /* ignore */ }
    sendJson(res, 400, { ok: false, code: error.code || 'ERROR', error: error.message + (error.hint ? `\n${error.hint}` : '') });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/') {
    const html = PAGE.replace('%SAMPLE%', JSON.stringify(samplePayload()).replace(/</g, '\\u003c'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(html);
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'yt-comment-shot' });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/render') {
    await handleRender(req, res);
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/shots') {
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 20)));
    const shots = listShotFiles(SHOTS_DIR, limit).map((item) => ({
      file: item.file, bytes: item.bytes, mtime: item.mtime, url: `/shots/${encodeURIComponent(item.file)}`
    }));
    sendJson(res, 200, { ok: true, shots });
    return;
  }
  const shot = url.pathname.match(/^\/shots\/([A-Za-z0-9._-]+)$/);
  if (req.method === 'GET' && shot) {
    const file = path.join(SHOTS_DIR, shot[1]);
    if (!fs.existsSync(file)) { sendJson(res, 404, { ok: false, error: 'Not found' }); return; }
    const type = /\.jpe?g$/i.test(file) ? 'image/jpeg' : 'image/png';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
    return;
  }
  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`yt-comment-shot web UI: http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}\n`);
});
