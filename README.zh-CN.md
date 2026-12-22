# yt-comment-shot

**语言:** [English](README.md) · [Bahasa Indonesia](README.id.md) · [Español](README.es.md) · [日本語](README.ja.md) · **简体中文**

将 YouTube 评论区截图保存为干净的 PNG 卡片 —— 支持 CLI、MCP 服务器或评论
JSON。离线 JSON 模式无需联网即可渲染。

这是独立实现的 clean-room 项目，未复制 Chrome 扩展 “Youtube Comment
Screenshot Tool” 的代码或素材。

## 快速开始

需要 Node.js 18+、Chromium/Chrome 和 `playwright-core`。

```sh
git clone https://github.com/gafirin5/yt-comment-shot.git
cd yt-comment-shot
npm install
npm test                      # 13 个离线测试
```

### 使用示例

```sh
# 1. 用示例 JSON 渲染单条评论，YouTube 深色风格
node cli.js --input examples/single-comment.json --output shot.png \
  --design youtube --theme dark

# 2. 仅评论卡片（无标题、Add a comment、时间、页脚）
node cli.js --input examples/comments.json --output clean.png --clean

# 3. 多条评论，YouTube 风格（深色/浅色）
node cli.js --input examples/comments.json --output section.png \
  --design youtube --theme light --html-out section.html

# 4. 从视频 URL 在线抓取（前 5 条评论 + 回复）
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" \
  --output live.png --max-comments 5 --include-replies --sort top

# 5. 使用代理或登录浏览器的 cookies.txt 在线抓取
node cli.js --url "https://www.youtube.com/shorts/VIDEO_ID" --output short.png \
  --proxy "socks5://127.0.0.1:1080" --cookies cookies.txt

# 6. 输出结构化元数据（PNG 尺寸、字节数、历史 ID）
node cli.js --input examples/single-comment.json --output shot.png --json

# 7. 截图历史
node cli.js history list
node cli.js history search --query "emoji" --since 2026-01-01
node cli.js history get <id>
```

包装命令：`./bin/comment-shot …`（参数相同）。

### 筛选、挑选与导出

```sh
# 先筛选再挑一条评论
node cli.js --input examples/comments.json --output picked.png \
  --query "sync" --min-likes 100 --select longest --design youtube

# 只保留含代码的评论，选点赞最高的一条并导出 CSV
node cli.js --input code-comments.json --output code.png \
  --only-with-code --select top --design youtube --export code-comments.csv
```

- `--query <文本>` — 按评论内容/作者过滤
- `--min-likes <N>` — 最低点赞数（支持 `1.2K`）
- `--only-with-code` — 仅保留含代码或 ```` ``` ```` 代码块的评论
- `--since` / `--until <YYYY-MM-DD>` — ISO 日期范围
- `--select top|likes|longest|first|<序号>|@author` — 只渲染一条评论
- `--export <file.json|.csv|.md>` — 导出被渲染的评论数据
- 评论中的代码会渲染为等宽代码块，也支持 `` `inline` ``。

### 在线数据源与 Web UI

```sh
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" --provider api --output live.png
npm run web     # http://127.0.0.1:8892
```

`--provider auto`（默认）先尝试评论 API（`apis.aka.cat`，Hadzy 后端）；失败或返回 0 条时回退
到 `dom`（无头 Chromium，支持 `--proxy`/`--cookies`）。`api` 无需浏览器。Web UI（`server.js`）
可粘贴 URL/JSON、选择布局/筛选条件，并预览、下载 PNG。

### 布局

| 模式 | 效果 |
| --- | --- |
| `--design youtube`（dark/light） | 评论区外观：**Comments** 标题、**Total likes** 徽标、**Top comments** 排序、**Add a comment…** 行、头像、作者、相对时间、赞/踩/Reply 操作、回复、彩色 emoji。 |
| `--clean` | 仅评论卡片：头像、作者、正文、点赞数；无标题、视频标题、时间、页脚。 |
| 默认 (`classic`) | 带小标题（视频标题/URL）和页脚的完整卡片页。 |

只截一条评论可用 `--design youtube --max-comments 1`，或传入只含一条评论的 JSON。

## 选项

| 选项 | 说明 |
| --- | --- |
| `--url <url>` | YouTube watch/Shorts URL（在线模式） |
| `--input <file>` | 离线模式：从评论 JSON 渲染 |
| `--output <file.png>` | 输出 PNG（必填） |
| `--max-comments <N>` | 最多评论线程数（默认 50） |
| `--include-replies` | 同时抓取回复（URL 模式） |
| `--sort <top\|newest>` | 排序（默认 `top`） |
| `--proxy <url>` | HTTP/SOCKS 代理 |
| `--cookies <file>` | 已登录浏览器导出的 Netscape `cookies.txt` |
| `--timeout-ms <ms>` | 加载超时（默认 60000） |
| `--theme <dark\|light>` | 主题（默认 `dark`） |
| `--design <classic\|youtube>` | 布局（默认 `classic`） |
| `--clean` | 仅卡片：隐藏标题/页脚/时间，保留点赞 |
| `--width <px>` | CSS 宽度（默认 720，输出 2× = 1440 px） |
| `--html-out <file>` | 同时保存 HTML 源码 |
| `--data-dir <dir>` | 自定义历史目录 |
| `--no-history` | 不记录到历史 |
| `--json` | 输出 JSON 元数据 |

若 YouTube 返回人机验证、视频不可用或 0 条评论，CLI 以非零状态退出且不会写入
PNG。请使用 `--cookies`、`--proxy` 或 `--input`。

### 输入 JSON 格式

```json
{
  "videoTitle": "视频标题",
  "videoUrl": "https://www.youtube.com/watch?v=...",
  "comments": [
    {
      "author": "@someone",
      "avatarUrl": "https://... 或 ./avatar.png",
      "timestamp": "2026-12-20T10:00:00Z",
      "text": "带表情的评论 🎬✨\n支持换行",
      "likes": "1284",
      "replies": [{ "author": "@reply", "timestamp": "1 day ago", "text": "回复", "likes": "4" }]
    }
  ]
}
```

`comments` 也可直接是数组；省略 `totalCommentLikes` 时自动计算；头像加载失败
时使用首字母占位头像。

## MCP 服务器

`mcp-server.js` 为 stdio MCP 服务器（按行 JSON-RPC 2.0）。工具：
`youtube_comment_screenshot`、`render_comments_from_json`、`search_history`、
`get_history_item`。客户端配置见 `mcp.json`，代理技能说明见
[`SKILL.md`](SKILL.md)。

## 测试与示例

```sh
npm test
```

离线测试覆盖渲染、HTML 转义、PNG 校验、历史记录、cookie/代理解析和 MCP
stdio 往返。示例输出位于 `examples/`：`comments-dark.png`、`comments-light.png`、
`comments-narrow.png`、`comments.json`、`single-comment.json`。

## 限制

- 在线抓取依赖 YouTube 当前 DOM，页面结构变化时可能失效。
- 不绕过 YouTube 人机验证；请使用 `--cookies`、可用 `--proxy` 或 `--input`。
- 超长评论线程会生成很高的 PNG，可用 `--max-comments` 限制。

## 许可证

MIT — 见 [LICENSE](LICENSE)。
