# yt-comment-shot

**言語:** [English](README.md) · [Bahasa Indonesia](README.id.md) · [Español](README.es.md) · **日本語** · [简体中文](README.zh-CN.md)

YouTube のコメント欄をきれいな PNG カードとしてスクリーンショット — CLI、
MCP サーバー、またはコメント JSON から生成できます。オフラインの JSON
モードはネットワーク不要で動作します。

独立したクリーンルーム実装であり、Chrome 拡張「Youtube Comment Screenshot
Tool」のコードやアセットをコピーしていません。

## クイックスタート

必要条件: Node.js 18+、Chromium/Chrome、`playwright-core`。

```sh
git clone https://github.com/gafirin5/yt-comment-shot.git
cd yt-comment-shot
npm install
npm test                      # オフライン 13 テスト
```

### 使用例

```sh
# 1. 同梱 JSON から 1 件のコメントを YouTube ダーク風レイアウトで
node cli.js --input examples/single-comment.json --output shot.png \
  --design youtube --theme dark

# 2. コメントカードのみ（見出し・Add a comment・日時・フッターなし）
node cli.js --input examples/comments.json --output clean.png --clean

# 3. 複数コメントを YouTube 風に（ライト/ダーク）
node cli.js --input examples/comments.json --output section.png \
  --design youtube --theme light --html-out section.html

# 4. 監視 URL からライブ取得（上位 5 件 + 返信）
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" \
  --output live.png --max-comments 5 --include-replies --sort top

# 5. プロキシやログイン済みブラウザの cookies.txt でライブ取得
node cli.js --url "https://www.youtube.com/shorts/VIDEO_ID" --output short.png \
  --proxy "socks5://127.0.0.1:1080" --cookies cookies.txt

# 6. 構造化メタデータ（PNG サイズ、バイト数、履歴 ID）
node cli.js --input examples/single-comment.json --output shot.png --json

# 7. 履歴
node cli.js history list
node cli.js history search --query "emoji" --since 2026-01-01
node cli.js history get <id>
```

ラッパー: `./bin/comment-shot …`（同じオプション）。

### フィルタ・選択・エクスポート

```sh
# フィルタして 1 件選択
node cli.js --input examples/comments.json --output picked.png \
  --query "sync" --min-likes 100 --select longest --design youtube

# コードを含むコメントだけ、最もいいねが多いものを選択し CSV 出力
node cli.js --input code-comments.json --output code.png \
  --only-with-code --select top --design youtube --export code-comments.csv
```

- `--query <text>` — 本文/作者の部分一致フィルタ
- `--min-likes <N>` — 最小いいね数（`1.2K` 対応）
- `--only-with-code` — コードや ```` ``` ```` ブロックを含むコメントのみ
- `--since` / `--until <YYYY-MM-DD>` — ISO 日付範囲
- `--select top|likes|longest|first|<番号>|@author` — 1 件だけ選択
- `--export <file.json|.csv|.md>` — 描画したコメントをエクスポート
- コメント内のコードは等幅ブロックで描画、`` `inline` `` も対応。

### ライブ取得プロバイダーと Web UI

```sh
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" --provider api --output live.png
npm run web     # http://127.0.0.1:8892
```

`--provider auto`（既定）はコメント API（`apis.aka.cat`、Hadzy のバックエンド）を先に試し、
失敗または 0 件なら `dom`（ヘッドレス Chromium、`--proxy`/`--cookies` 対応）にフォールバック。
`api` はブラウザ不要。Web UI（`server.js`）では URL/JSON を貼り、デザインやフィルタを選んで
プレビュー・PNG ダウンロードができます。

### デザイン

| モード | 内容 |
| --- | --- |
| `--design youtube`（dark/light） | **Comments** 見出し、**Total likes** ピル、**Top comments** チップ、**Add a comment…** 行、アバター、作者、相対時刻、いいね/低評価/返信、返信、カラー絵文字。 |
| `--clean` | コメントカードのみ（アバター・作者・本文・いいね）。見出し、動画タイトル、日時、フッターなし。 |
| 既定 (`classic`) | タイトル/URL 付きヘッダーとフッターのあるシート。 |

1 コメントだけの画像は `--design youtube --max-comments 1`、またはコメント
1 件だけの JSON で生成します。

## オプション

| オプション | 説明 |
| --- | --- |
| `--url <url>` | YouTube watch / Shorts URL（オンライン） |
| `--input <file>` | オフラインモード: コメント JSON から描画 |
| `--output <file.png>` | 出力 PNG（必須） |
| `--max-comments <N>` | 最大スレッド数（既定 50） |
| `--include-replies` | 返信も取得（URL モード） |
| `--sort <top\|newest>` | 並び順（既定 `top`） |
| `--proxy <url>` | HTTP/SOCKS プロキシ |
| `--cookies <file>` | ログイン済みブラウザの Netscape `cookies.txt` |
| `--timeout-ms <ms>` | タイムアウト（既定 60000） |
| `--theme <dark\|light>` | テーマ（既定 `dark`） |
| `--design <classic\|youtube>` | レイアウト（既定 `classic`） |
| `--clean` | カードのみ（ヘッダー/フッター/日時なし、いいねは表示） |
| `--width <px>` | CSS 幅（既定 720、出力 2× = 1440 px） |
| `--html-out <file>` | HTML ソースも保存 |
| `--data-dir <dir>` | 履歴ディレクトリ |
| `--no-history` | 履歴に保存しない |
| `--json` | JSON メタデータを出力 |

YouTube がボット確認・動画不可・0 コメントを返した場合、CLI は非ゼロ終了し
PNG を書き出しません。`--cookies`、`--proxy`、`--input` を使ってください。

### 入力 JSON

```json
{
  "videoTitle": "タイトル",
  "videoUrl": "https://www.youtube.com/watch?v=...",
  "comments": [
    {
      "author": "@someone",
      "avatarUrl": "https://... または ./avatar.png",
      "timestamp": "2026-12-20T10:00:00Z",
      "text": "絵文字つきコメント 🎬✨\n改行も可能",
      "likes": "1284",
      "replies": [{ "author": "@reply", "timestamp": "1 day ago", "text": "返信", "likes": "4" }]
    }
  ]
}
```

`comments` は配列のみでも可。`totalCommentLikes` は省略時に自動計算。アバター
取得失敗時は頭文字アバターに置換されます。

## MCP サーバー

`mcp-server.js` は stdio MCP サーバー（改行区切り JSON-RPC 2.0）。ツール:
`youtube_comment_screenshot`、`render_comments_from_json`、`search_history`、
`get_history_item`。クライアント設定例は `mcp.json`、エージェント用スキルは
[`SKILL.md`](SKILL.md) を参照。

## テストとサンプル

```sh
npm test
```

オフライン テストは描画、HTML エスケープ、PNG 検証、履歴、cookie/proxy、
MCP stdio の往復をカバー。サンプル出力は `examples/` にあります
（`comments-dark.png`、`comments-light.png`、`comments-narrow.png`、
`comments.json`、`single-comment.json`）。

## 制限

- ライブ取得は YouTube の現在の DOM に依存し、変更で壊れる可能性があります。
- ボット確認は回避しません。`--cookies`、有効な `--proxy`、または `--input` を使用。
- 長いスレッドは非常に背の高い PNG になるため `--max-comments` で制限。

## ライセンス

MIT — [LICENSE](LICENSE)。
