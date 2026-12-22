# yt-comment-shot

**Idiomas:** [English](README.md) · [Bahasa Indonesia](README.id.md) · **Español** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

Captura secciones de comentarios de YouTube como tarjetas PNG limpias — desde
la CLI, un servidor MCP o un JSON de comentarios. El modo offline (JSON) funciona
sin conexión.

Implementación independiente (clean-room); no copia código ni recursos de la
extensión de Chrome "Youtube Comment Screenshot Tool".

## Inicio rápido

Requiere Node.js 18+, Chromium/Chrome y `playwright-core`.

```sh
git clone https://github.com/gafirin5/yt-comment-shot.git
cd yt-comment-shot
npm install
npm test                      # 13 pruebas, offline
```

### Ejemplos de uso

```sh
# 1. Un comentario, estilo YouTube oscuro, desde el JSON de ejemplo
node cli.js --input examples/single-comment.json --output shot.png \
  --design youtube --theme dark

# 2. Solo tarjetas de comentarios (sin encabezado, Add a comment, fecha, pie)
node cli.js --input examples/comments.json --output clean.png --clean

# 3. Varios comentarios estilo YouTube, tema claro u oscuro
node cli.js --input examples/comments.json --output section.png \
  --design youtube --theme light --html-out section.html

# 4. Captura en vivo desde una URL (primeros 5 comentarios + respuestas)
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" \
  --output live.png --max-comments 5 --include-replies --sort top

# 5. Captura en vivo con proxy o cookies.txt de un navegador con sesión
node cli.js --url "https://www.youtube.com/shorts/VIDEO_ID" --output short.png \
  --proxy "socks5://127.0.0.1:1080" --cookies cookies.txt

# 6. Metadatos en JSON (dimensiones, bytes, id del historial)
node cli.js --input examples/single-comment.json --output shot.png --json

# 7. Historial de capturas
node cli.js history list
node cli.js history search --query "emoji" --since 2026-01-01
node cli.js history get <id>
```

Envoltorio: `./bin/comment-shot …`.

### Filtrar, elegir y exportar

```sh
# filtrar y elegir un comentario
node cli.js --input examples/comments.json --output picked.png \
  --query "sync" --min-likes 100 --select longest --design youtube

# solo comentarios con código, elegir el más votado, exportar CSV
node cli.js --input code-comments.json --output code.png \
  --only-with-code --select top --design youtube --export code-comments.csv
```

- `--query <texto>` — filtra por texto/autor
- `--min-likes <N>` — mínimo de likes (acepta `1.2K`)
- `--only-with-code` — solo comentarios con código o bloque ```` ``` ````
- `--since` / `--until <YYYY-MM-DD>` — rango de fechas (timestamp ISO)
- `--select top|likes|longest|first|<número>|@author` — elige un comentario
- `--export <archivo.json|.csv|.md>` — exporta los comentarios renderizados
- El código en comentarios se renderiza en bloque monoespaciado; también `` `inline` ``.

### Proveedor en vivo y Web UI

```sh
node cli.js --url "https://www.youtube.com/watch?v=VIDEO_ID" --provider api --output live.png
npm run web     # http://127.0.0.1:8892
```

`--provider auto` (predeterminado) intenta primero la API de comentarios (`apis.aka.cat`,
backend de Hadzy); si falla o devuelve 0 comentarios, usa `dom` (Chromium headless,
admite `--proxy`/`--cookies`). `api` no necesita navegador ni cookies. La Web UI
(`server.js`) permite pegar URL/JSON, elegir diseño/filtros y previsualizar/descargar el PNG.

### Diseños

| Modo | Resultado |
| --- | --- |
| `--design youtube` (oscuro/claro) | Sección de comentarios: encabezado **Comments**, insignia **Total likes**, chip **Top comments**, fila **Add a comment…**, avatar, autor, hora relativa, acciones like/dislike/Reply, respuestas, emoji a color. |
| `--clean` | Solo tarjetas: avatar, autor, texto y likes — sin encabezado, título, hora ni pie. |
| predeterminado (`classic`) | Hoja con encabezado (título/URL) y pie. |

Para una sola captura de un comentario: `--design youtube --max-comments 1` o un
JSON con un solo comentario.

## Opciones

| Opción | Significado |
| --- | --- |
| `--url <url>` | URL de YouTube watch/Shorts (modo online) |
| `--input <file>` | Modo offline: renderiza desde JSON |
| `--output <file.png>` | PNG de salida (obligatorio) |
| `--max-comments <N>` | Máximo de hilos (por defecto 50) |
| `--include-replies` | Incluir respuestas (modo URL) |
| `--sort <top\|newest>` | Orden de comentarios (por defecto `top`) |
| `--proxy <url>` | Proxy HTTP/SOCKS |
| `--cookies <file>` | `cookies.txt` Netscape de un navegador con sesión |
| `--timeout-ms <ms>` | Tiempo de espera de carga (60000) |
| `--theme <dark\|light>` | Tema (por defecto `dark`) |
| `--design <classic\|youtube>` | Diseño (por defecto `classic`) |
| `--clean` | Solo tarjetas: sin encabezado/pie/hora; conserva likes |
| `--width <px>` | Ancho CSS (720; salida 2× = 1440 px) |
| `--html-out <file>` | Guardar también el HTML |
| `--data-dir <dir>` | Directorio del historial |
| `--no-history` | No guardar en el historial |
| `--json` | Imprimir metadatos JSON |

Si YouTube muestra una verificación anti-bot, el vídeo no está disponible o hay
0 comentarios, la CLI sale con código distinto de cero y **no** escribe PNG.
Usa `--cookies`, `--proxy` o `--input`.

### JSON de entrada

```json
{
  "videoTitle": "Título",
  "videoUrl": "https://www.youtube.com/watch?v=...",
  "comments": [
    {
      "author": "@alguien",
      "avatarUrl": "https://... o ./avatar.png",
      "timestamp": "2026-12-20T10:00:00Z",
      "text": "Comentario con emoji 🎬✨\nNueva línea.",
      "likes": "1284",
      "replies": [{ "author": "@respuesta", "timestamp": "1 day ago", "text": "Respuesta", "likes": "4" }]
    }
  ]
}
```

`comments` puede ser un array. `totalCommentLikes` se calcula si falta.
Avatares ausentes se sustituyen por iniciales.

## Servidor MCP

`mcp-server.js` habla MCP por stdio (JSON-RPC 2.0 por líneas). Herramientas:
`youtube_comment_screenshot`, `render_comments_from_json`, `search_history`,
`get_history_item`. Ejemplo de configuración en `mcp.json`; skill para agentes
en [`SKILL.md`](SKILL.md).

## Pruebas y ejemplos

```sh
npm test
```

Suite offline: renderizado, escape HTML, validación PNG, historial, cookies/proxy
y round trip MCP. Salidas de ejemplo en `examples/`: `comments-dark.png`,
`comments-light.png`, `comments-narrow.png`, `comments.json`, `single-comment.json`.

## Limitaciones

- El scraping en vivo depende del DOM actual de YouTube y puede romperse.
- No elude la verificación anti-bot; usa `--cookies`, un `--proxy` funcional o `--input`.
- Hilos muy largos generan PNG muy altos; limita con `--max-comments`.

## Licencia

MIT — ver [LICENSE](LICENSE).
