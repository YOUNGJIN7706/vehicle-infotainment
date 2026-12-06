const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".map": "application/json" };
http.createServer((req, res) => {
    let name;
    try { name = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
    catch { res.writeHead(400).end(); return; }
    if (name === "/") name = "/index.html";
    const file = path.resolve(root, `.${name}`);
    const allowed = /^\/(index\.html|styles\.css|assets\/|styles\/|scripts\/(config|firebase\.config)\.js$)/.test(name);
    if (!allowed || !file.startsWith(`${root}${path.sep}`) || name.split("/").some((part) => part.startsWith("."))) {
        res.writeHead(403).end("Forbidden"); return;
    }
    fs.stat(file, (error, stat) => {
        if (error || !stat.isFile()) { res.writeHead(404).end("Not found"); return; }
        res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
        fs.createReadStream(file).pipe(res);
    });
}).listen(Number(process.env.PORT || 4173), "127.0.0.1", () => console.log(`IVI: http://127.0.0.1:${process.env.PORT || 4173}`));
