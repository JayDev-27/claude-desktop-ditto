import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./dist", import.meta.url));
const prefix = "/claude-desktop-ditto/";
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".txt": "text/plain",
  ".md": "text/markdown",
};
const server = createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    const decodedPath = pathname;
    if (pathname === "/claude-desktop-ditto") {
      res.writeHead(302, { Location: prefix }).end();
      return;
    }
    if (pathname.startsWith(prefix))
      pathname = "/" + pathname.slice(prefix.length);
    let file = resolve(root, "." + pathname);
    if (file !== root && !file.startsWith(root + sep)) throw Error();
    if ((await stat(file)).isDirectory()) {
      if (!pathname.endsWith("/")) {
        const clean = "/" + decodedPath.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
        res.writeHead(302, { Location: clean + "/" }).end();
        return;
      }
      file = resolve(file, "index.html");
    }
    await stat(file);
    res.setHeader(
      "Content-Type",
      types[extname(file)] || "application/octet-stream",
    );
    createReadStream(file).pipe(res);
  } catch {
    res
      .writeHead(404, { "Content-Type": "text/plain" })
      .end("Page not found. Run npm run site:build before previewing.");
  }
});
const port = Number(process.env.DITTO_SITE_PORT || 4173);
server.listen(port, "127.0.0.1", () =>
  console.log(`Ditto preview: http://127.0.0.1:${port}${prefix}`),
);
