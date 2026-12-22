#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const { captureFromJson, captureFromUrl } = require('./lib/service');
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
      <div><label for="select">Pick comment</label>
        <select id="select"><option value="">All (up to limit)</option><option value="top">Top liked</option><option value="longest">Longest</option><option value="first">First</option></select></div>
      <div><label for="max">Max comments</label><input type="text" id="max" value="1"></div>
    </div>
    <div class="row">
      <div><label for="query">Query text (optional)</label><input type="text" id="query" placeholder="keyword or @author"></div>
      <div><label for="minLikes">Min likes (optional)</label><input type="text" id="minLikes" placeholder="e.g. 100 or 1.2K"></div>
    </div>
    <label class="check"><input type="checkbox" id="onlyCode"> Only comments containing code</label>
    <button type="button" id="run">Capture screenshot</button>
    <div class="error" id="error"></div>
  </section>
  <section class="card result">
    <div class="meta" id="meta">Paste a URL or JSON and press “Capture screenshot”.</div>
    <div id="preview"></div>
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
      select: $('select').value,
      maxComments: $('max').value || undefined,
      query: $('query').value.trim() || undefined,
      minLikes: $('minLikes').value.trim() || undefined,
      onlyWithCode: $('onlyCode').checked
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
  } catch (error) {
    $('error').textContent = error.message;
    $('meta').textContent = '';
    $('preview').replaceChildren();
  } finally {
    $('run').disabled = false;
  }
};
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
  const file = `shot-${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(16).slice(2, 8)}.png`;
  const output = path.join(SHOTS_DIR, file);
  const options = {
    output,
    design: body.design || 'youtube',
    theme: body.theme || 'dark',
    width: body.width ? Number(body.width) : 720,
    maxComments: body.maxComments ? Number(body.maxComments) : undefined,
    select: body.select || undefined,
    query: body.query || undefined,
    minLikes: body.minLikes || undefined,
    onlyWithCode: Boolean(body.onlyWithCode),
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
  const shot = url.pathname.match(/^\/shots\/([A-Za-z0-9._-]+)$/);
  if (req.method === 'GET' && shot) {
    const file = path.join(SHOTS_DIR, shot[1]);
    if (!fs.existsSync(file)) { sendJson(res, 404, { ok: false, error: 'Not found' }); return; }
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
    return;
  }
  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`yt-comment-shot web UI: http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}\n`);
});
