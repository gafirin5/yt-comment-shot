'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { readPngInfo } = require('../lib/png');
const { EXAMPLE_INPUT, startMcp, tempDir } = require('./support');

test('MCP server speaks JSON-RPC over stdio end to end', async (t) => {
  const dataDir = tempDir();
  const outDir = tempDir();
  const mcp = startMcp({ dataDir });
  t.after(async () => {
    await mcp.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  const init = await mcp.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test-client', version: '1.0.0' }
  });
  assert.equal(init.jsonrpc, '2.0');
  assert.equal(init.id, init.requestId);
  assert.equal(init.result.serverInfo.name, 'yt-comment-shot');
  assert.equal(init.result.protocolVersion, '2025-06-18');

  mcp.notify('notifications/initialized', {});

  const ping = await mcp.request('ping');
  assert.deepEqual(ping.result, {});

  const tools = await mcp.request('tools/list');
  const names = tools.result.tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, [
    'get_history_item',
    'render_comments_from_json',
    'search_history',
    'youtube_comment_screenshot'
  ]);

  const output = path.join(outDir, 'mcp.png');
  const payload = JSON.parse(fs.readFileSync(EXAMPLE_INPUT, 'utf8'));
  const render = await mcp.request('tools/call', {
    name: 'render_comments_from_json',
    arguments: { input: payload, output, theme: 'dark' }
  });
  assert.equal(render.result.isError, false);
  const structured = render.result.structuredContent;
  assert.equal(structured.ok, true);
  assert.equal(structured.commentCount, 8);
  assert.equal(structured.replyCount, 4);
  const info = readPngInfo(output);
  assert.equal(info.width, 1440);
  assert.equal(info.width, structured.png.width);
  assert.ok(info.bytes > 10000);
  const textPayload = JSON.parse(render.result.content[0].text);
  assert.equal(textPayload.output, path.resolve(output));

  const search = await mcp.request('tools/call', {
    name: 'search_history',
    arguments: { query: 'local-first' }
  });
  assert.equal(search.result.isError, false);
  assert.equal(search.result.structuredContent.length, 1);
  assert.equal(search.result.structuredContent[0].id, structured.history.id);

  const get = await mcp.request('tools/call', {
    name: 'get_history_item',
    arguments: { id: structured.history.id }
  });
  assert.equal(get.result.isError, false);
  assert.equal(get.result.structuredContent.comments.length, 8);

  const output2 = path.join(outDir, 'mcp-narrow.png');
  const renderFromPath = await mcp.request('tools/call', {
    name: 'render_comments_from_json',
    arguments: { input: EXAMPLE_INPUT, output: output2, width: 480 }
  });
  assert.equal(renderFromPath.result.isError, false);
  assert.equal(renderFromPath.result.structuredContent.png.width, 960);

  const missing = await mcp.request('tools/call', {
    name: 'get_history_item',
    arguments: { id: 'no-such-id' }
  });
  assert.equal(missing.result.isError, true);
  assert.match(missing.result.content[0].text, /HISTORY_NOT_FOUND/);

  const unknownMethod = await mcp.request('does/not/exist');
  assert.equal(unknownMethod.error.code, -32601);
});
