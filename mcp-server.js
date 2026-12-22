#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const { captureFromJson, captureFromUrl } = require('./lib/service');
const { getHistoryItem, searchHistory } = require('./lib/history');
const { AppError } = require('./lib/util');

const SERVER_NAME = 'yt-comment-shot';
const SERVER_VERSION = '0.1.0';
const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

const TOOLS = [
  {
    name: 'youtube_comment_screenshot',
    description:
      'Open a YouTube watch/shorts URL in headless Chromium, load its comments and save a PNG screenshot of the comment cards. Fails (instead of saving an empty image) when YouTube blocks the request or returns no comments.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'YouTube watch or shorts URL.' },
        output: { type: 'string', description: 'Destination PNG file path.' },
        max_comments: { type: 'integer', minimum: 1, default: 50, description: 'Maximum comment threads to capture.' },
        include_replies: { type: 'boolean', default: false, description: 'Expand and capture replies too.' },
        provider: { type: 'string', enum: ['auto', 'api', 'dom'], default: 'auto', description: 'Comment source: api (Hadzy/apis.aka.cat YouTube Data API proxy), dom (headless Chromium), or auto.' },
        theme: { type: 'string', enum: ['dark', 'light'], default: 'dark' },
        proxy: { type: 'string', description: 'Optional HTTP/SOCKS proxy URL.' },
        cookies_path: { type: 'string', description: 'Optional Netscape cookies.txt exported from a browser.' },
        timeout_ms: { type: 'integer', minimum: 1000, description: 'Navigation/loading timeout in milliseconds.' },
        clean: { type: 'boolean', default: false, description: 'Only comment cards: hide video header, footer and timestamp (likes kept).' },
        design: { type: 'string', enum: ['classic', 'youtube'], default: 'classic', description: 'youtube = video header, stats and total comment likes layout.' },
        query: { type: 'string', description: 'Keep comments whose text or author contains this text.' },
        query_regex: { type: 'string', description: 'Keep comments matching this regular expression (case-insensitive).' },
        order: { type: 'string', enum: ['likes', 'newest', 'oldest', 'default'], description: 'Sort filtered comments before selecting/limiting.' },
        lang: { type: 'string', enum: ['en', 'id'], default: 'en', description: 'UI label language for youtube design.' },
        format: { type: 'string', enum: ['png', 'jpeg'], default: 'png', description: 'Output image format.' },
        quality: { type: 'integer', minimum: 1, maximum: 100, default: 90, description: 'JPEG quality.' },
        min_likes: { type: 'string', description: 'Keep comments with at least this many likes (supports 1.2K).' },
        only_with_code: { type: 'boolean', default: false, description: 'Keep only comments containing program code.' },
        since: { type: 'string', description: 'Keep comments on/after YYYY-MM-DD (ISO timestamps only).' },
        until: { type: 'string', description: 'Keep comments on/before YYYY-MM-DD (ISO timestamps only).' },
        select: { type: 'string', description: 'Pick one comment: top | likes | longest | first | number (1-based) | @author.' },
        export_path: { type: 'string', description: 'Optional .json or .csv path for the rendered comments.' }
      },
      required: ['url', 'output']
    }
  },
  {
    name: 'render_comments_from_json',
    description:
      'Render comment cards from JSON (offline, no YouTube access) and save a PNG screenshot. Input is either the JSON object itself or a path to a JSON file.',
    inputSchema: {
      type: 'object',
      properties: {
        input: {
          description: 'Comments JSON object, or a path to a JSON file.',
          oneOf: [{ type: 'object' }, { type: 'string' }]
        },
        output: { type: 'string', description: 'Destination PNG file path.' },
        theme: { type: 'string', enum: ['dark', 'light'], default: 'dark' },
        width: { type: 'integer', minimum: 320, maximum: 2000, default: 720 },
        clean: { type: 'boolean', default: false, description: 'Only comment cards: hide video header, footer and timestamp (likes kept).' },
        design: { type: 'string', enum: ['classic', 'youtube'], default: 'classic', description: 'youtube = video header, stats and total comment likes layout.' },
        query: { type: 'string', description: 'Keep comments whose text or author contains this text.' },
        query_regex: { type: 'string', description: 'Keep comments matching this regular expression (case-insensitive).' },
        order: { type: 'string', enum: ['likes', 'newest', 'oldest', 'default'], description: 'Sort filtered comments before selecting/limiting.' },
        lang: { type: 'string', enum: ['en', 'id'], default: 'en', description: 'UI label language for youtube design.' },
        format: { type: 'string', enum: ['png', 'jpeg'], default: 'png', description: 'Output image format.' },
        quality: { type: 'integer', minimum: 1, maximum: 100, default: 90, description: 'JPEG quality.' },
        min_likes: { type: 'string', description: 'Keep comments with at least this many likes (supports 1.2K).' },
        only_with_code: { type: 'boolean', default: false, description: 'Keep only comments containing program code.' },
        since: { type: 'string', description: 'Keep comments on/after YYYY-MM-DD (ISO timestamps only).' },
        until: { type: 'string', description: 'Keep comments on/before YYYY-MM-DD (ISO timestamps only).' },
        select: { type: 'string', description: 'Pick one comment: top | likes | longest | first | number (1-based) | @author.' },
        export_path: { type: 'string', description: 'Optional .json or .csv path for the rendered comments.' }
      },
      required: ['input', 'output']
    }
  },
  {
    name: 'search_history',
    description: 'Search previously saved screenshots by comment text, author, video title or date.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Text to find in comment text, author or video title.' },
        author: { type: 'string', description: 'Comment author name (substring match).' },
        video: { type: 'string', description: 'Video title (substring match).' },
        since: { type: 'string', description: 'Only entries on/after this date (YYYY-MM-DD).' },
        limit: { type: 'integer', minimum: 1, default: 50 }
      }
    }
  },
  {
    name: 'get_history_item',
    description: 'Get one saved history entry (metadata, comments and screenshot path) by id.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'History id, e.g. 20261216-153000-a1b2c3.' }
      },
      required: ['id']
    }
  }
];

function dataDir() {
  return process.env.YT_COMMENT_SHOT_DATA;
}

function log(message) {
  process.stderr.write(`[${SERVER_NAME}] ${message}\n`);
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendResult(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  send({ jsonrpc: '2.0', id, error });
}

async function callTool(name, args) {
  switch (name) {
    case 'youtube_comment_screenshot':
      return captureFromUrl({
        url: args.url,
        output: args.output,
        maxComments: args.max_comments,
        includeReplies: args.include_replies,
        provider: args.provider || 'auto',
        theme: args.theme,
        proxy: args.proxy,
        cookiesPath: args.cookies_path,
        timeoutMs: args.timeout_ms,
        clean: Boolean(args.clean),
        design: args.design,
        query: args.query,
        queryRegex: args.query_regex,
        order: args.order,
        lang: args.lang,
        format: args.format,
        quality: args.quality,
        minLikes: args.min_likes,
        onlyWithCode: Boolean(args.only_with_code),
        since: args.since,
        until: args.until,
        select: args.select,
        exportPath: args.export_path,
        dataDir: dataDir()
      });
    case 'render_comments_from_json': {
      let payload = args.input;
      let baseDir = process.cwd();
      if (typeof payload === 'string') {
        const inputPath = path.resolve(payload);
        try {
          payload = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
        } catch (error) {
          throw new AppError('INPUT_INVALID', `Cannot read or parse ${inputPath}: ${error.message}`);
        }
        baseDir = path.dirname(inputPath);
      }
      return captureFromJson({
        payload,
        baseDir,
        output: args.output,
        theme: args.theme,
        width: args.width,
        clean: Boolean(args.clean),
        design: args.design,
        query: args.query,
        queryRegex: args.query_regex,
        order: args.order,
        lang: args.lang,
        format: args.format,
        quality: args.quality,
        minLikes: args.min_likes,
        onlyWithCode: Boolean(args.only_with_code),
        since: args.since,
        until: args.until,
        select: args.select,
        exportPath: args.export_path,
        dataDir: dataDir()
      });
    }
    case 'search_history':
      return searchHistory({
        dataDir: dataDir(),
        query: args.query,
        author: args.author,
        video: args.video,
        since: args.since,
        limit: args.limit
      });
    case 'get_history_item':
      return getHistoryItem({ dataDir: dataDir(), id: args.id });
    default:
      throw new AppError('UNKNOWN_TOOL', `Unknown tool: ${name}`);
  }
}

async function handleToolsCall(id, params) {
  const name = params && params.name;
  const args = (params && params.arguments) || {};
  const tool = TOOLS.find((entry) => entry.name === name);
  if (!tool) {
    sendResult(id, {
      content: [{ type: 'text', text: `Unknown tool: ${name}` }],
      isError: true
    });
    return;
  }
  try {
    const result = await callTool(name, args);
    sendResult(id, {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      structuredContent: result,
      isError: false
    });
  } catch (error) {
    const code = error && error.code ? error.code : 'ERROR';
    const message = error && error.message ? error.message : String(error);
    const hint = error && error.hint ? error.hint : '';
    sendResult(id, {
      content: [{ type: 'text', text: `${code}: ${message}${hint ? ` Hint: ${hint}` : ''}` }],
      structuredContent: { ok: false, error: { code, message, hint } },
      isError: true
    });
  }
}

async function handleMessage(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    sendError(null, -32600, 'Invalid Request');
    return;
  }
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  if (typeof method !== 'string') {
    sendError(isNotification ? null : id, -32600, 'Invalid Request');
    return;
  }

  switch (method) {
    case 'initialize':
      sendResult(id, {
        protocolVersion: (params && params.protocolVersion) || DEFAULT_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION }
      });
      return;
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return;
    case 'ping':
      sendResult(id, {});
      return;
    case 'tools/list':
      sendResult(id, { tools: TOOLS });
      return;
    case 'tools/call':
      if (isNotification) return;
      await handleToolsCall(id, params);
      return;
    case 'resources/list':
      sendResult(id, { resources: [] });
      return;
    case 'prompts/list':
      sendResult(id, { prompts: [] });
      return;
    default:
      if (!isNotification) sendError(id, -32601, `Method not found: ${method}`);
  }
}

function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return Promise.resolve();
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch (error) {
    sendError(null, -32700, 'Parse error', error.message);
    return Promise.resolve();
  }
  if (Array.isArray(message)) {
    return message.reduce((chain, entry) => chain.then(() => handleMessage(entry)), Promise.resolve());
  }
  return handleMessage(message);
}

function main() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  let chain = Promise.resolve();
  rl.on('line', (line) => {
    chain = chain.then(() => handleLine(line)).catch((error) => log(`Unhandled error: ${error.stack || error}`));
  });
  rl.on('close', () => {
    chain.finally(() => process.exit(0));
  });
  process.on('SIGTERM', () => process.exit(0));
  process.on('SIGINT', () => process.exit(0));
}

main();
