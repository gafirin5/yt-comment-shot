# yt-comment-shot

**Languages:** [English](README.md) · [Bahasa Indonesia](README.id.md) · [Español](README.es.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

Screenshot YouTube comment sections as clean PNG cards — from the CLI, from an
MCP server, or from a comments JSON. The offline JSON renderer works without any
network access.

Independent clean-room implementation: it does not copy code or assets from the
"Youtube Comment Screenshot Tool" Chrome extension.

![Example comment section](examples/youtube-preview.png)

---

## Quick start

Requirements: Node.js 18+, Chromium/Chrome, and `playwright-core`.

```sh
git clone https://github.com/gafirin5/yt-comment-shot.git
cd yt-comment-shot
npm install
npm test                      # 28 tests, offline
npm run web                   # optional web UI at http://127.0.0.1:8892
```

### Usage examples

```sh
# 1. One comment, YouTube-style dark layout, from the bundled example JSON
node cli.js --input examples/single-comment.json --output shot.png \
  --design youtube --theme dark

# 2. Clean comment cards only (no heading, add-comment row, timestamp or footer)
node cli.js --input examples/comments.json --output clean.png --clean

# 3. YouTube-style section from several comments, dark or light theme
node cli.js --input examples/comments.json --output section.png \
  --design youtube --theme light --html-out section.html

# 4. Live capture from a watch URL (first 5 comments + replies)
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" \
  --output live.png --max-comments 5 --include-replies --sort top

# 5. Live capture explicitly through the comments API (Hadzy/apis.aka.cat)
node cli.js --url "https://www.youtube.com/watch?v=9aNt6_xz4TU" --output live.png \
  --provider api --max-comments 2 --design youtube

# 6. Live capture through headless Chromium with proxy or cookies
node cli.js --url "https://www.youtube.com/shorts/VIDEO_ID" --output short.png \
  --provider dom --proxy "socks5://127.0.0.1:1080" --cookies cookies.txt

# 7. Machine-readable metadata (PNG dimensions, bytes, history id)
node cli.js --input examples/single-comment.json --output shot.png --json

# 8. Filter and pick comments
node cli.js --input examples/comments.json --output picked.png \
  --query "sync" --min-likes 100 --select longest --design youtube

# 9. Only comments that contain code, then pick the most-liked one
node cli.js --input code-comments.json --output code.png \
  --only-with-code --select top --design youtube --export code-comments.csv

# 10. Date range + author pick (ISO timestamps)
node cli.js --input comments.json --output one.png \
  --since 2026-12-01 --until 2026-12-20 --select @alice

# 11. History of screenshots
node cli.js history list
node cli.js history search --query "emoji" --since 2026-01-01
node cli.js history get <id>
node cli.js history rerender <id> --output new.png --design youtube --lang id --format jpeg
node cli.js history delete <id>
```

### Live capture providers

| Provider | How it works |
| --- | --- |
| `api` | Calls the YouTube Data API proxy at `apis.aka.cat` (the backend behind Hadzy) for video metadata and `commentThreads` (pagination, replies, likes, avatars). No browser needed. Override base with `YT_COMMENT_SHOT_API_BASE`. |
| `dom` | Opens the page in headless Chromium and reads the rendered comment DOM. Supports `--proxy` and `--cookies`. |
| `auto` (default) | Tries `api` first; if it errors or returns zero comments, falls back to `dom`. |

Important: `--proxy` and `--cookies` are only used by the `dom` provider; `api` works
without them. The API is a third-party proxy of YouTube's public Data API v3, so its
availability is not guaranteed.

### Web UI

```sh
npm run web                 # http://127.0.0.1:8892 (PORT/HOST env to change)
```

Paste a YouTube URL or a comments JSON, choose design/theme/select/query/min-likes/
only-with-code, press **Capture screenshot**, preview the PNG and open/download it.
The form also exposes UI language (`en`/`id`), format (PNG/JPEG), order,
query-regex, live provider, custom pick, and a **Recent captures** gallery.
Rendered files go to `~/.local/share/yt-comment-shot/web/shots/` (override with
`YT_COMMENT_SHOT_WEB_DIR`). API: `GET /api/health`, `GET /api/shots?limit=N`,
`POST /api/render` (`mode: "url"|"json"`), `GET /shots/<file>`.

### Filtering, picking and exporting

Filters run before `--max-comments` and `--select`:

| Option | Meaning |
| --- | --- |
| `--query <text>` | Keep comments whose text or author contains `<text>` (case-insensitive) |
| `--min-likes <N>` | Keep comments with at least `N` likes (supports `1.2K`, `2M`) |
| `--only-with-code` | Keep comments containing fenced blocks or code-like text (keywords, `=>`, `()`, `{}`, tags, shell/Python/JS patterns) |
| `--since <YYYY-MM-DD>` / `--until <YYYY-MM-DD>` | Keep comments inside an ISO date range (timestamps must be ISO for date filtering) |
| `--select <pick>` | After filtering, render one comment: `top` (most likes), `longest`, `first`, `1`-based number, or `@author` / name substring |
| `--export <file>` | Write the rendered comments to `.json`, `.csv` or `.md` (author, timestamp, likes, text, replies) |

If no comment matches, the CLI exits non-zero with `NO_MATCHES` and writes no PNG.

### More CLI controls

```sh
# regex filter + ordering + multi-pick
node cli.js --input comments.json --output picked.png \
  --query-regex "(?i)fix|solution" --order likes --select 1,3,5 --design youtube

# Indonesian UI labels (Komentar, Total suka, Teratas, Balas, Tambahkan komentar…)
node cli.js --input comments.json --output id.png --design youtube --lang id

# JPEG output with quality, e.g. for smaller files
node cli.js --input comments.json --output shot.jpg --format jpeg --quality 85
```

`--select` accepts `top`, `likes`, `longest`, `first`, `random`, a 1-based index,
an `@author`/name substring, or a comma-separated list (`1,3,5`, `@alice,@bob`).
`--order` sorts filtered comments before selecting/limiting (`likes`, `newest`,
`oldest`, `default`). `--format jpeg` uses `imageDimensions` to validate JPEG
headers just like PNG.

### Code in comments

Both layouts render `` `inline code` `` and fenced blocks (` ```lang ... ``` `)
as monospace code with syntax highlighting for comments, strings, numbers and
common keywords; a fenced language hint (```` ```js ````) renders a small language
label; HTML inside comments is escaped.

### Docker

```sh
docker build -t yt-comment-shot .
docker run --rm -v "$PWD:/work" -w /work yt-comment-shot \
  --input examples/single-comment.json --output out.png --design youtube
```

(Run the web UI with `docker run -p 8892:8892 yt-comment-shot node server.js`.)

Wrappers: `./bin/comment-shot …` (same options) or `nr comment-shot …` after
installing.

### Layouts

| Mode | What you get |
| --- | --- |
| `--design youtube` (dark or light) | Comment-section look: **Comments** heading, **Total likes** pill, **Top comments** sort chip, **Add a comment…** row, avatar, author, relative time, like/dislike/Reply actions, replies, color emoji. |
| `--clean` | Comment cards only: avatar, author, text, likes — no heading, video title, timestamps, footer or watermark. |
| default (`classic`) | Full sheet with a small header (video title/URL) and footer; useful as a generic card sheet. |

For a single-comment screenshot (like a shared comment clip) use
`--design youtube --max-comments 1` or pass a JSON containing one comment.

---

## Options

| Option | Meaning |
| --- | --- |
| `--url <url>` | YouTube watch or Shorts URL (online mode) |
| `--input <file>` | Offline mode: render from a comments JSON file |
| `--output <file.png>` | Destination PNG (required) |
| `--query <text>` | Filter comments by text/author substring |
| `--query-regex <regex>` | Filter comments by case-insensitive regular expression |
| `--min-likes <N>` | Filter comments by minimum likes (supports 1.2K) |
| `--only-with-code` | Keep only comments containing code |
| `--since <YYYY-MM-DD>` / `--until <YYYY-MM-DD>` | Filter comments by ISO date range |
| `--select <top\|likes\|longest\|first\|random\|N\|@author\|list>` | Pick comment(s) to render; comma-separated lists like `1,3,5` work |
| `--order <likes\|newest\|oldest\|default>` | Sort filtered comments before selecting/limiting |
| `--export <file>` | Export rendered comments to `.json`, `.csv` or `.md` (Markdown with replies/stats) |
| `--lang <en\|id>` | UI label language for `--design youtube` (default `en`) |
| `--format <png\|jpeg>` | Output image format (default `png`) |
| `--quality <1-100>` | JPEG quality when `--format jpeg` (default 90) |
| `--max-comments <N>` | Max comment threads (default 50) |
| `--include-replies` | Expand and capture replies (URL mode) |
| `--sort <top\|newest>` | Comment order (URL mode, default `top`) |
| `--provider <auto\|api\|dom>` | Comment source for URL mode (default `auto` = api then dom) |
| `--proxy <url>` | HTTP/SOCKS proxy, e.g. `http://user:pass@host:8080` |
| `--cookies <file>` | Netscape `cookies.txt` exported from a signed-in browser |
| `--timeout-ms <ms>` | Navigation/loading timeout (default 60000) |
| `--theme <dark\|light>` | Color theme (default `dark`) |
| `--design <classic\|youtube>` | Layout (default `classic`) |
| `--clean` | Cards only: hide header/footer/timestamp; likes kept |
| `--width <px>` | CSS width of the sheet (default 720; output is 2× = 1440 px) |
| `--html-out <file>` | Also save the rendered HTML source |
| `--data-dir <dir>` | Screenshot history directory override |
| `--no-history` | Do not record this screenshot |
| `--json` | Print structured metadata |

If YouTube returns a bot check, an unavailable video, or zero comments, the CLI
exits non-zero and writes **no** PNG. Use `--cookies`, `--proxy`, or `--input`.

### Input JSON (offline mode)

```json
{
  "videoTitle": "Video title",
  "videoUrl": "https://www.youtube.com/watch?v=...",
  "channelTitle": "Channel",
  "viewCount": "12345",
  "likeCount": "678",
  "commentCount": "1",
  "totalCommentLikes": "1284",
  "comments": [
    {
      "author": "@someone",
      "avatarUrl": "https://... or ./avatar.png or data:image/...",
      "timestamp": "2026-12-20T10:00:00Z",
      "text": "Comment text with emoji 🎬✨\nSecond line works.",
      "likes": "1284",
      "replies": [
        { "author": "@reply", "timestamp": "1 day ago", "text": "Reply", "likes": "4" }
      ]
    }
  ]
}
```

`comments` may be a bare array. `totalCommentLikes` is computed from the
comments when omitted. Missing/unreachable avatars become generated initials
avatars. `timestamp` may be an ISO date (rendered as relative time, e.g.
"6 days ago") or plain text.

---

## MCP server

`mcp-server.js` is a stdio MCP server (newline-delimited JSON-RPC 2.0;
`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`).

Tools:

- `youtube_comment_screenshot` — `url`, `output`, `max_comments?`, `include_replies?`,
  `theme?`, `design?`, `clean?`, `proxy?`, `cookies_path?`, `timeout_ms?`, `provider?`,
  `query?`, `min_likes?`, `only_with_code?`, `since?`, `until?`, `select?`, `export_path?`
- `render_comments_from_json` — `input` (object or path), `output`, `theme?`,
  `design?`, `clean?`, `width?`, `query?`, `min_likes?`, `only_with_code?`,
  `since?`, `until?`, `select?`, `export_path?`
- `search_history` — `query?`, `author?`, `video?`, `since?`, `limit?`
- `get_history_item` — `id`

Client configuration (`mcp.json`, replace the path):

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

Smoke test without a client:

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"pipe","version":"1"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  '{"jsonrpc":"2.0","id":3,"method":"ping"}' | node mcp-server.js
```

An agent skill description is included in [`SKILL.md`](SKILL.md).

---

## History

Every successful screenshot is stored under `~/.local/share/yt-comment-shot`
(or `$XDG_DATA_HOME/yt-comment-shot`, `--data-dir`, or `YT_COMMENT_SHOT_DATA`).
Entries keep the PNG, metadata, and comments JSON; `history` commands support
`--json`. `history rerender <id>` re-renders a stored entry with any capture
options (design, theme, language, filters, format, export) without fetching
YouTube again — pass `--no-history` to avoid recording a new revision.
`history delete <id>` removes an entry and its files.

## Tests and examples

```sh
npm test
```

The offline test suite covers rendering, code blocks, HTML escaping, PNG validation,
filtering/selection/export, history list/search/get, cookie/proxy parsing, API
provider mapping/pagination (mocked fetch), and an MCP stdio round trip. Example
outputs are in `examples/`: `comments-dark.png`, `comments-light.png`,
`comments-narrow.png`, `comments-light.html`, plus `comments.json` and
`single-comment.json`.

## Limitations

- Live scraping depends on YouTube's current DOM and can break when YouTube changes it.
- It does not bypass YouTube bot checks. Behind a flagged IP, use `--cookies`, a working `--proxy`, or offline `--input`.
- Visual output is deterministic from HTML/CSS; verify rendered PNGs if you customize the layout.
- Very long threads create very tall PNGs; cap with `--max-comments`.

## License

MIT — see [LICENSE](LICENSE).
