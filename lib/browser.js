'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { AppError } = require('./util');

const PLAYWRIGHT_CANDIDATES = [
  process.env.YT_COMMENT_SHOT_PLAYWRIGHT,
  'playwright-core'
].filter(Boolean);

const CHROMIUM_CANDIDATES = [
  process.env.YT_COMMENT_SHOT_CHROMIUM,
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/brave-browser',
  '/usr/bin/microsoft-edge'
].filter(Boolean);

function loadPlaywrightCore() {
  const errors = [];
  for (const candidate of PLAYWRIGHT_CANDIDATES) {
    try {
      const resolved = require.resolve(candidate, { paths: [process.cwd(), __dirname] });
      return require(resolved);
    } catch (error) {
      errors.push(`${candidate}: ${error.code || error.message}`);
    }
  }
  throw new AppError(
    'PLAYWRIGHT_MISSING',
    'Could not load playwright-core.',
    `Tried: ${errors.join('; ')}. Install it with "npm i playwright-core" or set YT_COMMENT_SHOT_PLAYWRIGHT to its directory.`
  );
}

function resolveChromiumExecutable(playwright) {
  for (const candidate of CHROMIUM_CANDIDATES) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // try the next candidate
    }
  }
  try {
    const bundled = playwright.chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return bundled;
  } catch {
    // no bundled browser either
  }
  throw new AppError(
    'CHROMIUM_MISSING',
    'No Chromium executable found.',
    'Install Chromium (e.g. "apt install chromium") or set YT_COMMENT_SHOT_CHROMIUM to the binary path.'
  );
}

function parseProxy(proxyUrl) {
  if (!proxyUrl) return undefined;
  let parsed;
  try {
    parsed = new URL(proxyUrl);
  } catch {
    throw new AppError('USAGE', `Invalid proxy URL: ${proxyUrl}`, 'Use a URL such as http://user:pass@host:8080 or socks5://host:1080');
  }
  if (!/^(https?|socks5?):$/.test(parsed.protocol)) {
    throw new AppError('USAGE', `Unsupported proxy protocol: ${parsed.protocol}`, 'Supported: http, https, socks4, socks5');
  }
  const proxy = { server: `${parsed.protocol}//${parsed.host}` };
  if (parsed.username) {
    proxy.username = decodeURIComponent(parsed.username);
    proxy.password = decodeURIComponent(parsed.password || '');
  }
  return proxy;
}

async function launchBrowser({ proxy, headless = true } = {}) {
  const playwright = loadPlaywrightCore();
  const executablePath = resolveChromiumExecutable(playwright);
  const browser = await playwright.chromium.launch({
    executablePath,
    headless,
    proxy: parseProxy(proxy),
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--mute-audio',
      '--hide-scrollbars'
    ]
  });
  return { browser, playwright, executablePath };
}

module.exports = {
  launchBrowser,
  loadPlaywrightCore,
  parseProxy,
  resolveChromiumExecutable
};
