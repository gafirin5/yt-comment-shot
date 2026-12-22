---
name: yt-comment-shot
description: "Use when the user wants a screenshot/image of YouTube comments, wants to render comment cards from JSON, or wants to search previously captured comment screenshots. Provides a CLI (cli.js / bin/comment-shot) and an MCP stdio server (mcp-server.js) in this folder."
---

# yt-comment-shot

Capture YouTube comments as PNG cards, render comments from JSON offline, and
search saved screenshots. Independent clean-room implementation; see README.md
for full options.

## When to use

- The user asks for a screenshot of a YouTube comment section.
- The user has comments as JSON and wants them rendered as an image.
- The user wants to find an earlier screenshot by comment text, author, video
  title or date.

## How to run

From this folder (or use an absolute path):

```sh
# Live capture (needs Chromium + network access to YouTube)
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" --output /tmp/shot.png --include-replies

# Offline render from JSON (always works, no network)
node cli.js --input examples/comments.json --output /tmp/comments.png --theme dark

# History
node cli.js history list
node cli.js history search --query "text" --author "name" --video "title" --since 2026-01-01
node cli.js history get <id>
node cli.js history rerender <id> --output new.png --design youtube --lang id
node cli.js history delete <id>
```

Filter and pick comments before rendering (offline or URL mode):

```sh
node cli.js --input examples/comments.json --output one.png --design youtube \
  --query "sync" --min-likes 100 --only-with-code --since 2026-01-01 --select top --export out.csv
```

Options: `--design youtube` (comment-section look: Comments heading, Total likes pill,
Top comments, like/dislike/Reply, relative time, color emoji, code blocks), `--clean`
(cards only), `--theme dark|light`, `--query <text>`, `--min-likes <N>`,
`--only-with-code`, `--since`/`--until <YYYY-MM-DD>`, `--select top|likes|longest|first|<N>|@author`,
`--export <file.json|file.csv>`, `--max-comments N`.

Add `--json` for structured output. Chromium is auto-detected (or set
`YT_COMMENT_SHOT_CHROMIUM`); `playwright-core` is looked up in `node_modules`
(or set `YT_COMMENT_SHOT_PLAYWRIGHT`).

If YouTube shows a bot check, do not retry in a loop: use `--provider api` (comments API
proxy, no cookies needed), or `--cookies` (Netscape cookies.txt) / `--proxy` with `dom`,
or offline `--input`.

Web UI: `npm run web` (or `PORT=8892 node server.js`) serves a form at
http://127.0.0.1:8892 to paste a URL/JSON, pick filters and download the PNG.

## MCP

Run the server over stdio with `node mcp-server.js` (see `mcp.json` for a client
config example). Tools: `youtube_comment_screenshot`,
`render_comments_from_json`, `search_history`, `get_history_item`.
