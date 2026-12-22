#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');

const { captureFromJson, captureFromUrl } = require('./lib/service');
const { getHistoryItem, listHistory, searchHistory, deleteHistoryItem } = require('./lib/history');
const { AppError, formatBytes, toPositiveInt, truncate } = require('./lib/util');

const HELP = `yt-comment-shot - screenshot YouTube comments as PNG

Usage:
  comment-shot --url <youtube-url> --output <file.png> [options]
  comment-shot --input <comments.json> --output <file.png> [options]
  comment-shot history list [--limit N] [--json]
  comment-shot history search [--query Q] [--author A] [--video V] [--since YYYY-MM-DD] [--json]
  comment-shot history get <id> [--json]
  comment-shot history delete <id> [--json]
  comment-shot history rerender <id> --output <file.png> [capture options]

Capture options:
  --url <url>            YouTube watch or shorts URL to capture
  --input <file>         Offline mode: render comments from a JSON file
  --output <file.png>    Destination PNG (required)
  --max-comments <N>     Maximum comment threads to capture (default: 50)
  --include-replies      Also expand and capture replies (URL mode)
  --sort <top|newest>    Comment order for URL mode (default: top)
  --provider <auto|api|dom>  Comment source for URL mode: api = YouTube Data API proxy
                         (Hadzy/apis.aka.cat), dom = headless Chromium, auto = api then dom
  --query <text>         Keep comments whose text or author contains text (case-insensitive)
  --query-regex <regex>  Keep comments matching a regular expression (case-insensitive)
  --min-likes <N>        Keep comments with at least N likes (supports 1.2K)
  --only-with-code       Keep comments that contain program code or fenced code blocks
  --since <YYYY-MM-DD>   Keep comments on/after this date (ISO timestamps only)
  --until <YYYY-MM-DD>   Keep comments on/before this date (ISO timestamps only)
  --select <pick>        Pick comment(s): top | likes | longest | first | random | <number> | @author
                         Comma-separated lists work too, e.g. --select 1,3,5
  --order <how>          Sort filtered comments first: likes | newest | oldest | default
  --export <file>        Write the rendered comments to .json, .csv or .md
  --lang <en|id>         UI labels language for --design youtube (default: en)
  --format <png|jpeg>    Output image format (default: png)
  --quality <1-100>      JPEG quality when --format jpeg (default: 90)
  --proxy <url>          HTTP/SOCKS proxy, e.g. http://user:pass@host:8080
  --cookies <file>       Netscape cookies.txt exported from a browser
  --timeout-ms <ms>      Navigation/loading timeout (default: 60000)
  --theme <dark|light>   Card theme (default: dark)
  --clean                Only comment cards: no video header, footer or timestamp (likes kept)
  --design <classic|youtube>  Layout for the screenshot (default: classic; youtube = video header, stats, total comment likes)
  --width <px>           CSS width of the card sheet (default: 720)
  --html-out <file>      Also write the rendered HTML source
  --data-dir <dir>       History data directory (default: $XDG_DATA_HOME/yt-comment-shot)
  --no-history           Do not record this screenshot in history
  --json                 Print structured metadata as JSON

Offline input JSON:
  {"videoTitle": "...", "videoUrl": "...", "comments": [
    {"author": "...", "avatarUrl": "...", "timestamp": "...", "text": "...",
     "likes": "12", "replies": [{"author": "...", "text": "..."}]}
  ]}

Environment:
  YT_COMMENT_SHOT_DATA        History directory override
  YT_COMMENT_SHOT_CHROMIUM    Chromium executable path
  YT_COMMENT_SHOT_PLAYWRIGHT  playwright-core module directory

Examples:
  comment-shot --url "https://www.youtube.com/watch?v=NHuqeeqJoZ4" --output shot.png --include-replies
  comment-shot --input examples/comments.json --output examples/comments-dark.png --theme dark
  comment-shot history search --query "great video" --since 2026-01-01
`;

const HISTORY_HELP = `Usage:
  comment-shot history list [--limit N] [--json] [--data-dir DIR]
  comment-shot history search [--query Q] [--author A] [--video V] [--since YYYY-MM-DD] [--json]
  comment-shot history get <id> [--json]
  comment-shot history delete <id> [--json]
  comment-shot history rerender <id> --output <file.png> [capture options]
`;

const CAPTURE_OPTIONS = {
  url: { type: 'string' },
  input: { type: 'string' },
  output: { type: 'string' },
  'max-comments': { type: 'string' },
  'include-replies': { type: 'boolean' },
  sort: { type: 'string' },
  provider: { type: 'string' },
  proxy: { type: 'string' },
  cookies: { type: 'string' },
  'timeout-ms': { type: 'string' },
  theme: { type: 'string' },
  width: { type: 'string' },
  'html-out': { type: 'string' },
  'data-dir': { type: 'string' },
  'no-history': { type: 'boolean' },
  clean: { type: 'boolean' },
  design: { type: 'string' },
  query: { type: 'string' },
  'query-regex': { type: 'string' },
  order: { type: 'string' },
  lang: { type: 'string' },
  format: { type: 'string' },
  quality: { type: 'string' },
  'min-likes': { type: 'string' },
  'only-with-code': { type: 'boolean' },
  since: { type: 'string' },
  until: { type: 'string' },
  select: { type: 'string' },
  export: { type: 'string' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' }
};

function parse(argv, options, { allowPositionals = false } = {}) {
  try {
    return parseArgs({ args: argv, options, allowPositionals, strict: true });
  } catch (error) {
    throw new AppError('USAGE', error.message, 'Run "comment-shot --help" for usage.');
  }
}

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function printHistoryTable(items) {
  if (items.length === 0) {
    process.stdout.write('No history entries found.\n');
    return;
  }
  const rows = items.map((item) => ({
    id: item.id,
    date: formatDate(item.createdAt),
    comments: String(item.commentCount),
    video: truncate(item.videoTitle || item.videoUrl || '(untitled)', 48)
  }));
  const idWidth = Math.max(2, ...rows.map((row) => row.id.length));
  const dateWidth = Math.max(4, ...rows.map((row) => row.date.length));
  process.stdout.write(`${'ID'.padEnd(idWidth)}  ${'DATE'.padEnd(dateWidth)}  COMMENTS  VIDEO\n`);
  for (const row of rows) {
    process.stdout.write(`${row.id.padEnd(idWidth)}  ${row.date.padEnd(dateWidth)}  ${row.comments.padEnd(8)}  ${row.video}\n`);
  }
}

async function captureCommand(argv) {
  const { values } = parse(argv, CAPTURE_OPTIONS);
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (values.url && values.input) {
    throw new AppError('USAGE', 'Use either --url or --input, not both.');
  }
  if (!values.url && !values.input) {
    throw new AppError('USAGE', 'Either --url or --input is required.', 'Run "comment-shot --help" for usage.');
  }
  if (!values.output) {
    throw new AppError('USAGE', '--output <file.png> is required.');
  }
  const theme = values.theme || 'dark';
  if (!['dark', 'light'].includes(theme)) {
    throw new AppError('USAGE', `Unknown theme: ${theme}`, 'Use "dark" or "light".');
  }
  const design = values.design || 'classic';
  if (!['classic', 'youtube'].includes(design)) {
    throw new AppError('USAGE', `Unknown design: ${design}`, 'Use "classic" or "youtube".');
  }
  const lang = values.lang || 'en';
  if (!['en', 'id'].includes(lang)) {
    throw new AppError('USAGE', `Unknown language: ${lang}`, 'Use "en" or "id".');
  }
  const format = (values.format || 'png').toLowerCase();
  if (!['png', 'jpeg'].includes(format)) {
    throw new AppError('USAGE', `Unknown format: ${format}`, 'Use "png" or "jpeg".');
  }
  const quality = values.quality == null || values.quality === '' ? 90 : Number(values.quality);
  if (!Number.isFinite(quality) || quality < 1 || quality > 100) {
    throw new AppError('USAGE', `--quality must be between 1 and 100, got: ${values.quality}`);
  }
  const width = toPositiveInt(values.width, 720, '--width');
  if (width < 320 || width > 2000) {
    throw new AppError('USAGE', `--width must be between 320 and 2000, got: ${width}`);
  }
  const maxComments = toPositiveInt(values['max-comments'], 50, '--max-comments');
  const timeoutMs = toPositiveInt(values['timeout-ms'], 60000, '--timeout-ms');

  let result;
  if (values.input) {
    const inputPath = path.resolve(values.input);
    let payload;
    try {
      payload = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    } catch (error) {
      throw new AppError('INPUT_INVALID', `Cannot read or parse ${inputPath}: ${error.message}`);
    }
    result = await captureFromJson({
      payload,
      baseDir: path.dirname(inputPath),
      output: values.output,
      theme,
      width,
      maxComments,
      htmlOut: values['html-out'],
      dataDir: values['data-dir'],
      clean: Boolean(values.clean),
      design,
      query: values.query,
      queryRegex: values['query-regex'],
      order: values.order,
      minLikes: values['min-likes'],
      onlyWithCode: Boolean(values['only-with-code']),
      since: values.since,
      until: values.until,
      select: values.select,
      exportPath: values.export,
      lang,
      format,
      quality,
      saveHistory: !values['no-history']
    });
  } else {
    result = await captureFromUrl({
      url: values.url,
      output: values.output,
      maxComments,
      includeReplies: Boolean(values['include-replies']),
      sort: values.sort || 'top',
      provider: values.provider || 'auto',
      proxy: values.proxy,
      cookiesPath: values.cookies,
      timeoutMs,
      theme,
      width,
      htmlOut: values['html-out'],
      dataDir: values['data-dir'],
      clean: Boolean(values.clean),
      design,
      query: values.query,
      queryRegex: values['query-regex'],
      order: values.order,
      minLikes: values['min-likes'],
      onlyWithCode: Boolean(values['only-with-code']),
      since: values.since,
      until: values.until,
      select: values.select,
      exportPath: values.export,
      lang,
      format,
      quality,
      saveHistory: !values['no-history']
    });
  }

  if (values.json) {
    printJson(result);
  } else {
    process.stdout.write(`Saved screenshot: ${result.output}\n`);
    process.stdout.write(`  PNG: ${result.png.width}x${result.png.height}px (${formatBytes(result.png.bytes)})\n`);
    process.stdout.write(`  Video: ${result.videoTitle || result.videoUrl || '(offline JSON)'}\n`);
    process.stdout.write(`  Comments: ${result.commentCount} (+${result.replyCount} replies)\n`);
    if (typeof result.totalComments === 'number' && result.totalComments !== result.commentCount) {
      process.stdout.write(`  Filtered: ${result.filteredCount} of ${result.totalComments} matched\n`);
    }
    if (result.exportPath) process.stdout.write(`  Exported: ${result.exportPath}\n`);
    if (result.sortApplied) process.stdout.write(`  Sort: ${result.sortApplied}\n`);
    if (result.history) process.stdout.write(`  History: ${result.history.id} (${result.history.dataDir})\n`);
    for (const warning of result.warnings || []) process.stdout.write(`  Warning: ${warning}\n`);
  }
  return 0;
}

async function historyCommand(argv) {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    process.stdout.write(HISTORY_HELP);
    return 0;
  }
  const subcommand = argv[0];
  const rest = argv.slice(1);

  if (subcommand === 'list') {
    const { values } = parse(rest, {
      limit: { type: 'string' },
      json: { type: 'boolean' },
      'data-dir': { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    });
    if (values.help) {
      process.stdout.write(HISTORY_HELP);
      return 0;
    }
    const limit = toPositiveInt(values.limit, 20, '--limit');
    const items = listHistory({ dataDir: values['data-dir'], limit });
    if (values.json) printJson(items);
    else printHistoryTable(items);
    return 0;
  }

  if (subcommand === 'search') {
    const { values } = parse(rest, {
      query: { type: 'string' },
  'query-regex': { type: 'string' },
  order: { type: 'string' },
  lang: { type: 'string' },
  format: { type: 'string' },
  quality: { type: 'string' },
      author: { type: 'string' },
      video: { type: 'string' },
      since: { type: 'string' },
      limit: { type: 'string' },
      json: { type: 'boolean' },
      'data-dir': { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    });
    if (values.help) {
      process.stdout.write(HISTORY_HELP);
      return 0;
    }
    const items = searchHistory({
      dataDir: values['data-dir'],
      query: values.query,
      author: values.author,
      video: values.video,
      since: values.since,
      limit: toPositiveInt(values.limit, 50, '--limit')
    });
    if (values.json) printJson(items);
    else printHistoryTable(items);
    return 0;
  }

  if (subcommand === 'delete') {
    const { values, positionals } = parse(
      rest,
      { json: { type: 'boolean' }, 'data-dir': { type: 'string' }, help: { type: 'boolean', short: 'h' } },
      { allowPositionals: true }
    );
    if (values.help) { process.stdout.write(HISTORY_HELP); return 0; }
    if (positionals.length !== 1) throw new AppError('USAGE', 'history delete requires exactly one history id.');
    const result = deleteHistoryItem({ dataDir: values['data-dir'], id: positionals[0] });
    if (values.json) printJson(result);
    else process.stdout.write(`Deleted history item ${result.id}\n`);
    return 0;
  }

  if (subcommand === 'rerender') {
    const { values, positionals } = parse(
      rest,
      {
        output: { type: 'string' },
        theme: { type: 'string' },
        design: { type: 'string' },
        clean: { type: 'boolean' },
        'max-comments': { type: 'string' },
        select: { type: 'string' },
        query: { type: 'string' },
        'query-regex': { type: 'string' },
        order: { type: 'string' },
        'min-likes': { type: 'string' },
        'only-with-code': { type: 'boolean' },
        since: { type: 'string' },
        until: { type: 'string' },
        lang: { type: 'string' },
        format: { type: 'string' },
        quality: { type: 'string' },
        width: { type: 'string' },
        'html-out': { type: 'string' },
        export: { type: 'string' },
        'no-history': { type: 'boolean' },
        json: { type: 'boolean' },
        'data-dir': { type: 'string' },
        help: { type: 'boolean', short: 'h' }
      },
      { allowPositionals: true }
    );
    if (values.help) { process.stdout.write(HISTORY_HELP); return 0; }
    if (positionals.length !== 1) throw new AppError('USAGE', 'history rerender requires exactly one history id.');
    if (!values.output) throw new AppError('USAGE', '--output <file> is required.');
    const item = getHistoryItem({ dataDir: values['data-dir'], id: positionals[0] });
    const result = await captureFromJson({
      payload: { videoTitle: item.videoTitle, videoUrl: item.videoUrl, comments: item.comments },
      baseDir: item.directory,
      output: values.output,
      theme: values.theme || item.theme || 'dark',
      design: values.design || 'youtube',
      clean: Boolean(values.clean),
      maxComments: values['max-comments'] ? toPositiveInt(values['max-comments'], 50, '--max-comments') : undefined,
      select: values.select,
      query: values.query,
      queryRegex: values['query-regex'],
      order: values.order,
      minLikes: values['min-likes'],
      onlyWithCode: Boolean(values['only-with-code']),
      since: values.since,
      until: values.until,
      lang: values.lang || 'en',
      format: values.format || 'png',
      quality: values.quality == null ? 90 : Number(values.quality),
      width: values.width ? toPositiveInt(values.width, 720, '--width') : (item.width || 720),
      htmlOut: values['html-out'],
      exportPath: values.export,
      dataDir: values['data-dir'],
      saveHistory: !values['no-history']
    });
    if (values.json) printJson(result);
    else {
      process.stdout.write(`Saved screenshot: ${result.output}\n`);
      process.stdout.write(`  PNG: ${result.png.width}x${result.png.height}px (${formatBytes(result.png.bytes)})\n`);
      process.stdout.write(`  Comments: ${result.commentCount} (+${result.replyCount} replies)\n`);
      if (result.history) process.stdout.write(`  History: ${result.history.id} (${result.history.dataDir})\n`);
    }
    return 0;
  }

  if (subcommand === 'get') {
    const { values, positionals } = parse(
      rest,
      { json: { type: 'boolean' }, 'data-dir': { type: 'string' }, help: { type: 'boolean', short: 'h' } },
      { allowPositionals: true }
    );
    if (values.help) {
      process.stdout.write(HISTORY_HELP);
      return 0;
    }
    if (positionals.length !== 1) {
      throw new AppError('USAGE', 'history get requires exactly one history id.');
    }
    const item = getHistoryItem({ dataDir: values['data-dir'], id: positionals[0] });
    if (values.json) {
      printJson(item);
    } else {
      process.stdout.write(`ID: ${item.id}\n`);
      process.stdout.write(`Created: ${formatDate(item.createdAt)}\n`);
      process.stdout.write(`Video: ${item.videoTitle || '(untitled)'}\n`);
      if (item.videoUrl) process.stdout.write(`URL: ${item.videoUrl}\n`);
      process.stdout.write(`Comments: ${item.commentCount} (+${item.replyCount} replies)\n`);
      process.stdout.write(`Theme: ${item.theme || 'dark'}  Width: ${item.width || '?'}px\n`);
      if (item.png) process.stdout.write(`PNG: ${item.png.width}x${item.png.height}px (${formatBytes(item.png.bytes)})\n`);
      process.stdout.write(`Screenshot: ${item.screenshotPath}\n`);
      if (item.authors && item.authors.length) process.stdout.write(`Authors: ${item.authors.join(', ')}\n`);
    }
    return 0;
  }

  throw new AppError('USAGE', `Unknown history subcommand: ${subcommand}`, 'Use list, search or get.');
}

async function main(argv) {
  if (argv.length === 0 || argv[0] === 'help' || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(HELP);
    return 0;
  }
  if (argv[0] === 'history') return historyCommand(argv.slice(1));
  return captureCommand(argv);
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    const wantsJson = process.argv.includes('--json');
    const code = error && error.code ? error.code : 'ERROR';
    const message = error && error.message ? error.message : String(error);
    const hint = error && error.hint ? error.hint : '';
    process.stderr.write(`Error [${code}]: ${message}\n`);
    if (hint) process.stderr.write(`Hint: ${hint}\n`);
    if (wantsJson) {
      printJson({ ok: false, error: { code, message, hint } });
    }
    process.exitCode = code === 'USAGE' ? 2 : 1;
  });
