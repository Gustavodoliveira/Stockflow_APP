import http from "node:http";
import https from "node:https";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const host = process.env.HOST || "127.0.0.1", port = Number(process.env.PORT || 4173);
const target = process.env.PWA_API_PROXY_TARGET ? new URL(process.env.PWA_API_PROXY_TARGET) : null;
if (target && !["http:", "https:"].includes(target.protocol)) throw new Error("PWA_API_PROXY_TARGET deve usar HTTP ou HTTPS");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".ttf": "font/ttf", ".webmanifest": "application/manifest+json", ".json": "application/json" };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://preview.invalid");
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      if (!target) { res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify({ message: "Configure a API para testar as operações na prévia do PWA." })); return; }
      const remote = new URL(target); remote.pathname = target.pathname.replace(/\/$/, "") + url.pathname; remote.search = url.search;
      const proxy = (remote.protocol === "https:" ? https : http).request(remote, { method: req.method, headers: { ...req.headers, host: remote.host } }, response => { res.writeHead(response.statusCode, response.headers); response.pipe(res); });
      proxy.on("error", () => { if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" }); res.end(JSON.stringify({ message: "API indisponível. Verifique se o servidor está em execução." })); });
      req.pipe(proxy); return;
    }
    if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405); res.end(); return; }
    const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
    if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); res.end(); return; }
    let selected = file;
    try { if (!(await stat(selected)).isFile()) selected = path.join(root, "index.html"); }
    catch {
      // A missing executable/asset must stay 404 instead of receiving the SPA HTML.
      if (path.extname(file)) { res.writeHead(404); res.end(); return; }
      selected = path.join(root, "index.html");
    }
    const data = await readFile(selected);
    res.writeHead(200, { "Content-Type": mime[path.extname(selected)] || "application/octet-stream", "Cache-Control": ["sw.js", "index.html", "manifest.webmanifest", "pwa-build.json"].includes(path.basename(selected)) ? "no-cache" : "public,max-age=31536000,immutable" });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch { res.writeHead(500); res.end("Não foi possível abrir a prévia."); }
});
server.listen(port, host, () => console.log(`Stockflow PWA: http://${host}:${server.address().port}`));
