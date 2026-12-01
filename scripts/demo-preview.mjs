import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../frontend/", import.meta.url));
const base = "/engineering-intelligence-platform/";
const types = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8",
  ".svg":"image/svg+xml", ".png":"image/png", ".ico":"image/x-icon" };
const port = Number(process.argv[2] ?? 4173);

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://127.0.0.1");
    const pathname = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname.slice(1);
    const file = resolve(root, decodeURIComponent(pathname || "index.html"));
    const within = relative(root, file);
    if (!within || within === ".." || within.startsWith(".." + sep) || isAbsolute(within)) throw new Error("Invalid path");
    const metadata = await stat(file);
    if (!metadata.isFile()) throw new Error("Invalid file");
    response.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
    if (request.method === "HEAD") response.end();
    else createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log("Local Demo · http://127.0.0.1:" + port + base));
