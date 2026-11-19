import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";
const DIST_DIR = path.join(__dirname, "dist");
const DEFAULT_BUNNY_REFERER = "https://vidcloud.eu.org/";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function setCorsHeaders(res: http.ServerResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type, Accept, Origin");
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Length, Content-Range, Content-Type, Accept-Ranges",
  );
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === "localhost" ||
    h === "0.0.0.0" ||
    h === "::1" ||
    h === "[::1]" ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function isBunnyOrTestwaveHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h.includes("testwave.cc") || h.includes("bunny-cdn");
}

function buildProxyHref(targetUrl: string, explicitReferer: string): string {
  const params = new URLSearchParams();
  params.set("url", targetUrl);
  if (explicitReferer) {
    params.set("referer", explicitReferer);
  }
  return `/api/bunny-proxy?${params.toString()}`;
}

function rewriteM3u8Playlist(playlistText: string, baseUrl: string, explicitReferer: string): string {
  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." inside #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, etc.
      if (trimmed.startsWith("#")) {
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
            try {
              const abs = new URL(rawUri, baseUrl).toString();
              return `URI="${buildProxyHref(abs, explicitReferer)}"`;
            } catch {
              return `URI="${rawUri}"`;
            }
          });
        }
        return line;
      }

      try {
        const abs = new URL(trimmed, baseUrl).toString();
        return buildProxyHref(abs, explicitReferer);
      } catch {
        return line;
      }
    })
    .join("\n");
}

async function handleBunnyProxy(req: http.IncomingMessage, res: http.ServerResponse, reqUrl: URL) {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const rawTarget = (reqUrl.searchParams.get("url") || "").trim();
  const explicitReferer = (reqUrl.searchParams.get("referer") || "").trim();

  if (!rawTarget) {
    res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Missing url query parameter" }));
    return;
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(rawTarget);
  } catch {
    res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Invalid target URL" }));
    return;
  }

  if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
    res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Only http/https URLs are supported" }));
    return;
  }

  if (isBlockedHostname(targetUrl.hostname)) {
    res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Target host is not allowed" }));
    return;
  }

  const isBunnyHost = isBunnyOrTestwaveHost(targetUrl.hostname);
  const upstreamHeaders = new Headers();
  upstreamHeaders.set(
    "User-Agent",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  );
  upstreamHeaders.set("Accept", "*/*");

  let appliedReferer = "";
  if (explicitReferer && /^https?:\/\//i.test(explicitReferer)) {
    appliedReferer = explicitReferer;
  } else if (isBunnyHost) {
    appliedReferer = DEFAULT_BUNNY_REFERER;
  }

  if (appliedReferer) {
    upstreamHeaders.set("Referer", appliedReferer);
    try {
      upstreamHeaders.set("Origin", new URL(appliedReferer).origin);
    } catch {
      // ignore invalid origin
    }
  }

  if (typeof req.headers.range === "string" && req.headers.range) {
    upstreamHeaders.set("Range", req.headers.range);
  }

  const controller = new AbortController();
  const abortUpstream = () => {
    try {
      controller.abort();
    } catch {
      // ignore
    }
  };
  req.on("close", abortUpstream);

  try {
    const upstreamRes = await fetch(targetUrl.toString(), {
      method: req.method,
      headers: upstreamHeaders,
      redirect: "follow",
      signal: controller.signal,
    });

    const finalUrl = upstreamRes.url || targetUrl.toString();
    const upstreamCt = (upstreamRes.headers.get("content-type") || "").toLowerCase();
    const pathnameLower = targetUrl.pathname.toLowerCase();
    const looksLikePlaylist =
      upstreamCt.includes("mpegurl") ||
      upstreamCt.includes("m3u8") ||
      pathnameLower.endsWith(".m3u8") ||
      (isBunnyHost && pathnameLower.endsWith(".docx"));

    if (upstreamRes.ok && looksLikePlaylist && req.method === "GET") {
      const text = await upstreamRes.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        const rewritten = rewriteM3u8Playlist(text, finalUrl, explicitReferer);
        const bodyBuf = Buffer.from(rewritten, "utf-8");
        res.writeHead(200, {
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
          "Content-Length": String(bodyBuf.byteLength),
          "Cache-Control": "no-store",
        });
        res.end(bodyBuf);
        return;
      }

      const fallbackBuf = Buffer.from(text, "utf-8");
      res.writeHead(upstreamRes.status, {
        "Content-Type": upstreamRes.headers.get("content-type") || "text/plain; charset=utf-8",
        "Content-Length": String(fallbackBuf.byteLength),
      });
      res.end(fallbackBuf);
      return;
    }

    const outHeaders: Record<string, string> = {};
    const passHeaders = ["content-length", "content-range", "accept-ranges", "cache-control"];
    for (const h of passHeaders) {
      const val = upstreamRes.headers.get(h);
      if (val) outHeaders[h] = val;
    }

    // Bunny/Testwave disguises MPEG-TS segments as .pdf / binary/octet-stream
    if (
      upstreamRes.ok &&
      isBunnyHost &&
      (pathnameLower.endsWith(".pdf") ||
        upstreamCt.includes("octet-stream") ||
        upstreamCt.includes("application/pdf"))
    ) {
      outHeaders["content-type"] = "video/mp2t";
    } else {
      outHeaders["content-type"] =
        upstreamRes.headers.get("content-type") || "application/octet-stream";
    }

    res.writeHead(upstreamRes.status, outHeaders);

    if (req.method === "HEAD" || !upstreamRes.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstreamRes.body as unknown as import("node:stream/web").ReadableStream);
    await pipeline(nodeStream, res);
  } catch (err: unknown) {
    const errName = err && typeof err === "object" && "name" in err ? String((err as { name?: string }).name) : "";
    const errCode = err && typeof err === "object" && "code" in err ? String((err as { code?: string }).code) : "";
    if (errName === "AbortError" || errCode === "ERR_STREAM_PREMATURE_CLOSE" || res.writableEnded) {
      return;
    }
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          error: "Upstream proxy request failed",
          message: err instanceof Error ? err.message : String(err),
        }),
      );
    } else {
      res.end();
    }
  } finally {
    req.off("close", abortUpstream);
  }
}

function serveStaticDist(req: http.IncomingMessage, res: http.ServerResponse, reqUrl: URL) {
  let relPath = decodeURIComponent(reqUrl.pathname || "/");
  if (relPath === "/") relPath = "/index.html";

  const candidate = path.normalize(path.join(DIST_DIR, relPath));
  if (!candidate.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  let filePath = candidate;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable",
  });
  fs.createReadStream(filePath).pipe(res);
}

async function startServer() {
  let viteMiddlewares: ((req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void) | null =
    null;

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    viteMiddlewares = vite.middlewares;
  }

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || `localhost:${PORT}`}`);

    if (reqUrl.pathname === "/api/bunny-proxy") {
      handleBunnyProxy(req, res, reqUrl);
      return;
    }

    if (viteMiddlewares) {
      viteMiddlewares(req, res, () => {
        res.writeHead(404);
        res.end("Not found");
      });
      return;
    }

    serveStaticDist(req, res, reqUrl);
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? "production" : "development"})`);
  });
}

startServer();
