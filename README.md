# yt-comment-shot

Screenshot YouTube comment sections as clean PNG cards, from the CLI or from an
MCP server. Works fully offline when you already have the comments as JSON.

This is an independent, clean-room implementation. It was written from the
feature description alone and does not copy code or assets from the Chrome
extension "Youtube Comment Screenshot Tool".

## Requirements

- Node.js 18+ (uses the built-in `fetch` and `parseArgs`)
- Chromium (or Chrome/Edge/Brave)
- `playwright-core`

Install `playwright-core` in this folder (the tool has no other npm dependencies):

```sh
npm install
```

The tool looks for `playwright-core` in `node_modules` first. If Chromium or
`playwright-core` live somewhere else, set:

```sh
export YT_COMMENT_SHOT_CHROMIUM=/usr/bin/chromium
export YT_COMMENT_SHOT_PLAYWRIGHT=/path/to/node_modules/playwright-core
```

## CLI

```sh
# from the repo root (or use ./bin/comment-shot from anywhere)
node cli.js --url "https://www.youtube.com/watch?v=NHuqeeqJoZ4" --output shot.png
node cli.js --url "https://www.youtube.com/shorts/VIDEO_ID" --output shorts.png --include-replies --sort newest
node cli.js --input examples/comments.json --output examples/comments-dark.png --theme dark
```

Layout options:

```sh
# clean cards only (no header, footer or timestamp; likes kept)
node cli.js --input examples/comments.json --output out.png --clean

# YouTube dark-mode style comment section (Comments heading, Total likes pill,
# Top comments sort chip, Add a comment row, like/dislike/Reply actions, emoji)
node cli.js --input examples/comments.json --output out.png --design youtube --max-comments 1
```

Or through the wrapper:

```sh
./bin/comment-shot --input examples/comments.json --output out.png
```

### Capture options

| Option | Meaning |
| --- | --- |
| `--url <url>` | YouTube watch or shorts URL |
| `--input <file>` | Offline mode: render from a comments JSON file |
| `--output <file.png>` | Destination PNG (required) |
| `--max-comments <N>` | Max comment threads (default 50) |
| `--include-replies` | Expand and capture replies (URL mode) |
| `--sort <top\|newest>` | Comment order (URL mode, default top) |
| `--proxy <url>` | HTTP/SOCKS proxy, e.g. `http://user:pass@host:8080` |
| `--cookies <file>` | Netscape `cookies.txt` exported from a browser |
| `--timeout-ms <ms>` | Navigation/loading timeout (default 60000) |
| `--theme <dark\|light>` | Card theme (default dark) |
| `--width <px>` | CSS width of the sheet (default 720) |
| `--html-out <file>` | Also save the rendered HTML source |
| `--data-dir <dir>` | History directory override |
| `--no-history` | Do not record this screenshot |
| `--json` | Print structured metadata |

The PNG is rendered with `deviceScaleFactor: 2`, so a 720 px sheet produces a
1440 px wide image. If YouTube blocks the page, shows a bot check, or returns
zero comments, the command exits non-zero with a clear message and does **not**
write an empty/misleading PNG. Use `--cookies`, `--proxy`, or `--input` instead.

### Offline JSON format

```json
{
  "videoTitle": "Video title",
  "videoUrl": "https://www.youtube.com/watch?v=...",
  "comments": [
    {
      "author": "Ada",
      "avatarUrl": "https://... or ./avatar.png or data:image/...",
      "timestamp": "2 days ago",
      "text": "Multi-line\ntext works",
      "likes": "1.2K",
      "replies": [
        { "author": "Budi", "timestamp": "1 day ago", "text": "Reply", "likes": "4" }
      ]
    }
  ]
}
```

`comments` may also be a bare array. Missing or unreachable avatars fall back to
generated initials avatars, so offline rendering never depends on the network.

## History

Every successful screenshot is stored under
`$XDG_DATA_HOME/yt-comment-shot` (default `~/.local/share/yt-comment-shot`), or
`--data-dir` / `YT_COMMENT_SHOT_DATA` when set. Each entry keeps the PNG,
metadata and the comments JSON.

```sh
node cli.js history list
node cli.js history search --query "local-first" --author ada --video "Revolution" --since 2026-01-01
node cli.js history get 20261216-155423-a2d9cd
```

Add `--json` to any history command for machine-readable output.

## MCP server

`mcp-server.js` speaks MCP over stdio (newline-delimited JSON-RPC 2.0:
`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`).
It writes logs only to stderr.

For agent runtimes that support skills, `SKILL.md` in this folder describes
when and how to use the CLI and the MCP server.

Example `mcp.json` (replace the placeholder path):

```json
{
  "mcpServers": {
    "yt-comment-shot": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/yt-comment-shot/mcp-server.js"],
      "env": { "YT_COMMENT_SHOT_DATA": "/ABSOLUTE/PATH/TO/data" }
    }
  }
}
```

Tools:

- `youtube_comment_screenshot` (`url`, `output`, `max_comments?`, `include_replies?`, `theme?`, `proxy?`, `cookies_path?`, `timeout_ms?`)
- `render_comments_from_json` (`input` object or path, `output`, `theme?`, `width?`)
- `search_history` (`query?`, `author?`, `video?`, `since?`, `limit?`)
- `get_history_item` (`id`)

Smoke test without a client:

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"pipe","version":"1"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  '{"jsonrpc":"2.0","id":3,"method":"ping"}' | node yt-comment-shot/mcp-server.js
```

## Tests and verification

```sh
cd yt-comment-shot
npm test
```

The suite (node:test) covers offline rendering, HTML escaping, PNG header
validation, history list/search/get, cookie and proxy parsing, and a full MCP
stdio round trip (`initialize` → `tools/list` → `tools/call
render_comments_from_json` → `ping` → history tools). PNGs are verified
technically: file exists, thousands of bytes, valid PNG signature and IHDR
dimensions; rendered comment text is asserted in the HTML source. Visual
inspection is not part of the automated checks.

Example outputs live in `examples/`: `comments-dark.png`, `comments-light.png`
(plus `comments-light.html`), `comments-narrow.png` and the sample
`comments.json`.

## Limitations

- Scraping YouTube's UI is inherently fragile: it depends on the current DOM
  (`ytd-comment-thread-renderer` etc.) and may break when YouTube changes it.
- This tool does **not** bypass YouTube's bot check. From a flagged IP (such as
  this sandbox) YouTube shows "Sign in to confirm you're not a bot" and comments
  never load. Cookies from a signed-in browser (`--cookies`) or a different
  `--proxy` are the intended remedies, and offline `--input` always works.
- Live capture in this sandbox was tested and fails with `BOT_CHECK` (exit code
  1, no PNG written) exactly as described above; live success is not claimed.
- Avatars are fetched when online; offline they become initials placeholders.
- Very long comment sections produce very tall PNGs (Chromium has a texture
  height limit); use `--max-comments` for huge threads.
