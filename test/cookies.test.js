'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseNetscapeCookies } = require('../lib/cookies');
const { parseProxy } = require('../lib/browser');

test('parses Netscape cookies.txt including HttpOnly and session cookies', () => {
  const content = [
    '# Netscape HTTP Cookie File',
    '',
    '#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t2147483647\tSID\tabc123',
    '.youtube.com\tTRUE\t/\tFALSE\t0\tPREF\tf1=1',
    'youtube.com\tFALSE\t/feed\tFALSE\t1893456000\tTEST\tvalue'
  ].join('\n');
  const cookies = parseNetscapeCookies(content);
  assert.equal(cookies.length, 3);
  assert.deepEqual(cookies[0], {
    name: 'SID',
    value: 'abc123',
    domain: '.youtube.com',
    path: '/',
    secure: true,
    expires: 2147483647,
    httpOnly: true,
    sameSite: 'Lax'
  });
  assert.equal(cookies[1].expires, -1);
  assert.equal(cookies[2].path, '/feed');
});

test('rejects cookie files without cookies', () => {
  assert.throws(() => parseNetscapeCookies('# only a comment\n'), /No cookies/);
});

test('parses proxy URLs with and without credentials', () => {
  assert.deepEqual(parseProxy('http://user:p%40ss@proxy.example:8080'), {
    server: 'http://proxy.example:8080',
    username: 'user',
    password: 'p@ss'
  });
  assert.deepEqual(parseProxy('socks5://127.0.0.1:1080'), { server: 'socks5://127.0.0.1:1080' });
  assert.equal(parseProxy(undefined), undefined);
  assert.throws(() => parseProxy('ftp://nope'), /Unsupported proxy protocol/);
});
