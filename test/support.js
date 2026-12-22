'use strict';

const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'cli.js');
const MCP = path.join(ROOT, 'mcp-server.js');
const EXAMPLE_INPUT = path.join(ROOT, 'examples', 'comments.json');

function tempDir(prefix = 'ycs-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runCli(args, { dataDir, timeout = 120000 } = {}) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI, ...args],
      {
        cwd: ROOT,
        timeout,
        env: { ...process.env, ...(dataDir ? { YT_COMMENT_SHOT_DATA: dataDir } : {}) }
      },
      (error, stdout, stderr) => {
        resolve({
          code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
          stdout,
          stderr
        });
      }
    );
  });
}

function startMcp({ dataDir } = {}) {
  const child = spawn(process.execPath, [MCP], {
    cwd: ROOT,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...(dataDir ? { YT_COMMENT_SHOT_DATA: dataDir } : {}) }
  });
  const rl = readline.createInterface({ input: child.stdout });
  const queued = [];
  const waiters = [];
  rl.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const waiter = waiters.shift();
    if (waiter) waiter(message);
    else queued.push(message);
  });

  let nextId = 1;
  return {
    child,
    request(method, params) {
      const id = nextId++;
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      const promise = queued.length
        ? Promise.resolve(queued.shift())
        : new Promise((resolve) => waiters.push(resolve));
      return promise.then((message) => ({ ...message, requestId: id }));
    },
    notify(method, params) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    },
    async close() {
      if (child.exitCode !== null) return;
      child.stdin.end();
      await new Promise((resolve) => child.once('exit', resolve));
    }
  };
}

module.exports = { CLI, EXAMPLE_INPUT, MCP, ROOT, runCli, startMcp, tempDir };
