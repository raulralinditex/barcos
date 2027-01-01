/**
 * The development server the smokes and the player use.
 *
 * `python3 -m http.server` sends no `Cache-Control`, so a browser keeps serving the old
 * `src/i18n/*.js` after a change and the screen shows raw keys instead of labels. This
 * one says no-store on every response, which is what a development server should say.
 *
 * It listens on the loopback interface only and publishes just what the pages load: the three
 * HTML entry points, `src/` and `assets/`. The repository itself (`.git`, `odd/`, `node_modules`)
 * is never served.
 *
 *   node scripts/serve.mjs [port]     (default 8765)
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, relative, resolve, sep } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = Number(process.argv[2]) || 8765;
const HOST = "127.0.0.1";

/** What the pages load. Anything else in the repository is not for the browser. */
const PUBLISHED_DIRS = ["src", "assets"];
const PUBLISHED_FILES = ["index.html", "sea.html", "config.html"];

function isPublished(relative) {
  const [first] = relative.split(sep);
  return relative.split(sep).length === 1 ? PUBLISHED_FILES.includes(first) : PUBLISHED_DIRS.includes(first);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  let requested;
  try {
    requested = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  } catch {
    // A malformed escape (`%E0%A4%A`) is a bad request, not a reason to take the server down.
    response.writeHead(400, { "Cache-Control": "no-store" }).end("bad request");
    return;
  }
  const path = resolve(join(root, normalize(requested)));
  if (!path.startsWith(root + sep) || !isPublished(relative(root, path))) {
    response.writeHead(403).end("forbidden");
    return;
  }
  try {
    const body = await readFile(path);
    response.writeHead(200, {
      "Content-Type": TYPES[extname(path).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-store, must-revalidate",
    });
    response.end(body);
  } catch {
    response.writeHead(404, { "Cache-Control": "no-store" }).end("not found");
  }
}).listen(port, HOST, () => console.log(`barcos dev server: http://localhost:${port}/index.html (no-store)`));
