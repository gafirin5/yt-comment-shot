'use strict';

const { AppError } = require('./util');

// Parses a Netscape cookies.txt file (the format exported by browser
// extensions and curl) into Playwright's cookie objects.
function parseNetscapeCookies(content) {
  if (typeof content !== 'string') {
    throw new AppError('COOKIES_INVALID', 'Cookie file content must be text');
  }
  const cookies = [];
  for (const rawLine of content.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#HttpOnly_')) {
      line = line.slice('#HttpOnly_'.length);
    } else if (line.startsWith('#')) {
      continue;
    }
    const fields = line.split('\t');
    if (fields.length < 7) {
      // Some exporters use whitespace instead of tabs; retry on runs of spaces.
      const spaced = line.split(/\s+/);
      if (spaced.length < 7) continue;
      fields.splice(0, fields.length, ...spaced);
    }
    const [domain, , cookiePath, secure, expires, name, ...rest] = fields;
    const value = rest.join('\t');
    if (!domain || !name) continue;
    const expiresNumber = Number(expires);
    cookies.push({
      name,
      value,
      domain,
      path: cookiePath || '/',
      secure: String(secure).toUpperCase() === 'TRUE',
      expires: Number.isFinite(expiresNumber) && expiresNumber > 0 ? expiresNumber : -1,
      httpOnly: rawLine.trim().startsWith('#HttpOnly_'),
      sameSite: 'Lax'
    });
  }
  if (cookies.length === 0) {
    throw new AppError(
      'COOKIES_INVALID',
      'No cookies found in the cookie file.',
      'Expected Netscape cookies.txt format: domain, flag, path, secure, expiry, name, value (tab separated).'
    );
  }
  return cookies;
}

module.exports = { parseNetscapeCookies };
