# yt-comment-shot

**Bahasa:** [English](README.md) · **Bahasa Indonesia** · [Español](README.es.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

Ambil tangkapan layar bagian komentar YouTube sebagai PNG kartu yang bersih —
lewat CLI, MCP server, atau dari JSON komentar. Mode offline (JSON) berjalan
tanpa koneksi internet.

Implementasi independen (clean-room); tidak menyalin kode/aset ekstensi Chrome
"Youtube Comment Screenshot Tool".

## Mulai cepat

Butuh Node.js 18+, Chromium/Chrome, dan `playwright-core`.

```sh
git clone https://github.com/gafirin5/yt-comment-shot.git
cd yt-comment-shot
npm install
npm test                      # 13 tes, offline
```

### Contoh penggunaan

```sh
# 1. Satu komentar, tampilan ala YouTube gelap, dari contoh JSON
node cli.js --input examples/single-comment.json --output shot.png \
  --design youtube --theme dark

# 2. Kartu komentar saja (tanpa heading, Add a comment, timestamp, footer)
node cli.js --input examples/comments.json --output clean.png --clean

# 3. Beberapa komentar ala YouTube, tema terang/gelap
node cli.js --input examples/comments.json --output section.png \
  --design youtube --theme light --html-out section.html

# 4. Ambil langsung dari URL YouTube (5 komentar + balasan)
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" \
  --output live.png --max-comments 5 --include-replies --sort top

# 5. Ambil langsung pakai proxy atau cookies.txt dari browser yang login
node cli.js --url "https://www.youtube.com/shorts/VIDEO_ID" --output short.png \
  --proxy "socks5://127.0.0.1:1080" --cookies cookies.txt

# 6. Metadata terstruktur (dimensi PNG, byte, id riwayat)
node cli.js --input examples/single-comment.json --output shot.png --json

# 7. Riwayat screenshot
node cli.js history list
node cli.js history search --query "emoji" --since 2026-01-01
node cli.js history get <id>
```

Pembungkus: `./bin/comment-shot …` (opsi sama).

### Filter, pilih, dan ekspor

```sh
# filter lalu pilih satu komentar terbaik
node cli.js --input examples/comments.json --output picked.png \
  --query "sync" --min-likes 100 --select longest --design youtube

# hanya komentar berisi kode, pilih yang paling banyak like, ekspor CSV
node cli.js --input code-comments.json --output code.png \
  --only-with-code --select top --design youtube --export code-comments.csv
```

- `--query <teks>` — filter teks/penulis (case-insensitive)
- `--min-likes <N>` — minimal like (dukung `1.2K`)
- `--only-with-code` — hanya komentar berisi kode / blok ```` ``` ````
- `--since` / `--until <YYYY-MM-DD>` — rentang tanggal (timestamp ISO)
- `--select top|likes|longest|first|<nomor>|@author` — pilih satu komentar
- `--query-regex <regex>` — filter regex (case-insensitive)
- `--order likes|newest|oldest` — urutkan sebelum select/limit
- `--select 1,3,5` / `random` — pilih beberapa/acak
- `--lang id` — label UI Indonesia; `--format jpeg --quality 85`

- `--export <file.json|file.csv>` — ekspor komentar yang dirender
- Kode dalam komentar dirender sebagai blok monospace; `` `inline` `` juga didukung.

### Provider live & Web UI

```sh
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" --provider api --output live.png
npm run web     # http://127.0.0.1:8892
```

`--provider auto` (default) mencoba API komentar (`apis.aka.cat`, backend Hadzy) dulu;
jika gagal/0 komentar, jatuh ke `dom` (Chromium headless, mendukung `--proxy` dan `--cookies`).
`api` tidak butuh browser/cookies. Web UI (`server.js`): tempel URL/JSON, atur desain,
filter/select, lalu preview dan unduh PNG. Render disimpan di
`~/.local/share/yt-comment-shot/web/shots/`.

### Pilihan desain

| Mode | Hasil |
| --- | --- |
| `--design youtube` (gelap/terang) | Tampilan kolom komentar: heading **Comments**, pill **Total likes**, chip **Top comments**, baris **Add a comment…**, avatar, nama, waktu relatif, aksi like/dislike/Reply, balasan, emoji berwarna. |
| `--clean` | Hanya kartu komentar: avatar, nama, teks, like — tanpa heading, judul video, timestamp, footer. |
| default (`classic`) | Lembar dengan header kecil (judul/URL video) dan footer. |

Untuk satu komentar saja (mis. untuk dibagikan), pakai
`--design youtube --max-comments 1` atau JSON berisi satu komentar.

## Opsi

| Opsi | Arti |
| --- | --- |
| `--url <url>` | URL YouTube watch/Shorts (mode online) |
| `--input <file>` | Mode offline: render dari file JSON komentar |
| `--output <file.png>` | Path PNG tujuan (wajib) |
| `--max-comments <N>` | Maksimal thread komentar (default 50) |
| `--include-replies` | Muat balasan juga (mode URL) |
| `--sort <top\|newest>` | Urutan komentar (mode URL, default `top`) |
| `--proxy <url>` | Proxy HTTP/SOCKS, mis. `http://user:pass@host:8080` |
| `--cookies <file>` | `cookies.txt` format Netscape dari browser yang login |
| `--timeout-ms <ms>` | Batas waktu navigasi (default 60000) |
| `--theme <dark\|light>` | Tema warna (default `dark`) |
| `--design <classic\|youtube>` | Tata letak (default `classic`) |
| `--clean` | Kartu saja: sembunyikan header/footer/timestamp; like tetap |
| `--width <px>` | Lebar CSS (default 720; hasil 2× = 1440 px) |
| `--html-out <file>` | Simpan juga sumber HTML |
| `--data-dir <dir>` | Ubah folder riwayat |
| `--no-history` | Jangan simpan ke riwayat |
| `--json` | Cetak metadata JSON |

Jika YouTube menampilkan bot check, video tidak tersedia, atau 0 komentar, CLI
keluar dengan kode non-nol dan **tidak** menulis PNG. Gunakan `--cookies`,
`--proxy`, atau `--input`.

### Format JSON (mode offline)

```json
{
  "videoTitle": "Judul video",
  "videoUrl": "https://www.youtube.com/watch?v=...",
  "comments": [
    {
      "author": "@seseorang",
      "avatarUrl": "https://... atau ./avatar.png atau data:image/...",
      "timestamp": "2026-12-20T10:00:00Z",
      "text": "Teks komentar dengan emoji 🎬✨\nBaris baru juga bisa.",
      "likes": "1284",
      "replies": [
        { "author": "@balasan", "timestamp": "1 day ago", "text": "Balasan", "likes": "4" }
      ]
    }
  ]
}
```

`comments` boleh array polos. `totalCommentLikes` dihitung otomatis jika tidak
diisi. Avatar yang gagal/ tidak ada diganti inisial. `timestamp` bisa ISO
(tampil sebagai waktu relatif) atau teks biasa.

## MCP server

`mcp-server.js` adalah server MCP stdio (JSON-RPC 2.0 per baris; `initialize`,
`notifications/initialized`, `ping`, `tools/list`, `tools/call`).

Tool: `youtube_comment_screenshot`, `render_comments_from_json`,
`search_history`, `get_history_item`. Config klien ada di `mcp.json` (ganti
path absolut). Deskripsi skill untuk agen ada di [`SKILL.md`](SKILL.md).

Uji cepat tanpa klien:

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"pipe","version":"1"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  '{"jsonrpc":"2.0","id":3,"method":"ping"}' | node mcp-server.js
```

## Tes dan contoh

```sh
npm test
```

Suite offline mencakup render, escape HTML, validasi PNG, riwayat, parsing
cookie/proxy, dan round trip MCP stdio. Contoh hasil ada di `examples/`:
`comments-dark.png`, `comments-light.png`, `comments-narrow.png`, `comments.json`,
`single-comment.json`.

## Batasan

- Scraping langsung bergantung pada DOM YouTube dan bisa rusak jika YouTube berubah.
- Tidak melewati bot check YouTube; gunakan `--cookies`, `--proxy` yang jalan, atau `--input`.
- Thread sangat panjang menghasilkan PNG sangat tinggi; batasi dengan `--max-comments`.

## Lisensi

MIT — lihat [LICENSE](LICENSE).
