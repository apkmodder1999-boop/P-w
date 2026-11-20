import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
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

interface QualityProfile {
  height: number;
  width: number;
  bandwidth: number;
  videoBitrate: string;
  maxrate: string;
  bufsize: string;
  passthrough?: boolean;
}

const BUNNY_QUALITY_PROFILES: QualityProfile[] = [
  { height: 1080, width: 1920, bandwidth: 2500000, videoBitrate: "2100k", maxrate: "2600k", bufsize: "5200k" },
  { height: 720, width: 1280, bandwidth: 1400000, videoBitrate: "1100k", maxrate: "1450k", bufsize: "2900k" },
  { height: 480, width: 854, bandwidth: 850000, videoBitrate: "700k", maxrate: "900k", bufsize: "1800k", passthrough: true },
  { height: 360, width: 640, bandwidth: 500000, videoBitrate: "420k", maxrate: "560k", bufsize: "1120k" },
  { height: 240, width: 426, bandwidth: 290000, videoBitrate: "240k", maxrate: "320k", bufsize: "640k" },
  { height: 144, width: 256, bandwidth: 170000, videoBitrate: "130k", maxrate: "180k", bufsize: "360k" },
];

const QUALITY_BY_HEIGHT = new Map<number, QualityProfile>(
  BUNNY_QUALITY_PROFILES.map((p) => [p.height, p]),
);

interface CachedPlaylist {
  text: string;
  finalUrl: string;
  contentType: string;
  status: number;
  ts: number;
}

const PLAYLIST_CACHE_TTL_MS = 5 * 60 * 1000;
const PLAYLIST_CACHE_MAX_ENTRIES = 200;
const playlistCache = new Map<string, CachedPlaylist>();
const inFlightPlaylistFetches = new Map<string, Promise<CachedPlaylist>>();

function getCachedPlaylist(cacheKey: string): CachedPlaylist | null {
  const entry = playlistCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.ts > PLAYLIST_CACHE_TTL_MS) {
    playlistCache.delete(cacheKey);
    return null;
  }
  return entry;
}

function setCachedPlaylist(cacheKey: string, entry: CachedPlaylist) {
  if (playlistCache.size >= PLAYLIST_CACHE_MAX_ENTRIES) {
    const oldestKey = playlistCache.keys().next().value;
    if (oldestKey) playlistCache.delete(oldestKey);
  }
  playlistCache.set(cacheKey, entry);
}

const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function buildStealthHeaders(
  refererInput: string,
  extra: Record<string, string> = {},
  profile: "chrome-cors" | "referer-only" | "minimal" = "chrome-cors",
): Headers {
  const headers = new Headers();
  headers.set("User-Agent", DEFAULT_UA);
  headers.set("Accept", "*/*");

  const referer = (refererInput || "").trim();
  if (profile === "referer-only" && referer) {
    headers.set("Referer", referer);
  } else if (profile === "chrome-cors") {
    headers.set("Accept-Language", "en-US,en;q=0.9");
    if (referer) {
      headers.set("Referer", referer);
      try {
        headers.set("Origin", new URL(referer).origin);
      } catch {
        // ignore invalid origin
      }
    }
    headers.set("Sec-Fetch-Dest", "empty");
    headers.set("Sec-Fetch-Mode", "cors");
    headers.set("Sec-Fetch-Site", "cross-site");
  }

  for (const [k, v] of Object.entries(extra)) {
    if (v) headers.set(k, v);
  }
  return headers;
}

async function fetchWithStealth(
  targetUrl: string,
  referer: string,
  extra: Record<string, string> = {},
  method = "GET",
  signal?: AbortSignal,
): Promise<Response> {
  const profiles: Array<"chrome-cors" | "referer-only" | "minimal"> = [
    "chrome-cors",
    "referer-only",
    "minimal",
  ];
  let lastResp!: Response;

  for (const profile of profiles) {
    const resp = await fetch(targetUrl, {
      method,
      headers: buildStealthHeaders(referer, extra, profile),
      redirect: "follow",
      signal,
    });
    lastResp = resp;
    if (resp.ok || resp.status === 206) return resp;
    if (resp.status !== 403 && resp.status !== 401 && resp.status !== 400) break;
    try {
      await resp.body?.cancel();
    } catch {
      // ignore
    }
  }

  return lastResp;
}

function fetchPlaylistWithCache(
  targetUrl: string,
  referer: string,
  cacheKey: string,
): Promise<CachedPlaylist> {
  const cached = getCachedPlaylist(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = inFlightPlaylistFetches.get(cacheKey);
  if (existing) return existing;

  const p = (async () => {
    const res = await fetchWithStealth(targetUrl, referer, {}, "GET");
    const text = await res.text();
    const entry: CachedPlaylist = {
      text,
      finalUrl: res.url || targetUrl,
      contentType: res.headers.get("content-type") || "text/plain; charset=utf-8",
      status: res.status,
      ts: Date.now(),
    };
    if (res.ok && text.trimStart().startsWith("#EXTM3U")) {
      setCachedPlaylist(cacheKey, entry);
    }
    return entry;
  })().finally(() => {
    inFlightPlaylistFetches.delete(cacheKey);
  });

  inFlightPlaylistFetches.set(cacheKey, p);
  return p;
}

function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse) {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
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
  return h.includes("testwave.cc") || h.includes("bunny-cdn") || h.includes("b-cdn.net");
}

function resolveChildUrl(childRef: string, parentUrl: string): string {
  const resolved = new URL(childRef.trim(), parentUrl);
  try {
    const parent = new URL(parentUrl);
    if (!resolved.search && parent.search) {
      for (const key of ["Policy", "Signature", "Key-Pair-Id", "token", "expires"]) {
        const val = parent.searchParams.get(key);
        if (val) resolved.searchParams.set(key, val);
      }
    }
  } catch {
    // ignore URL parse error
  }
  return resolved.toString();
}

function buildProxyHref(
  subPath: "/stream.m3u8" | "/segment" | "/key",
  targetUrl: string,
  explicitReferer: string,
  qualityParam = "",
  extra: Record<string, string> = {},
): string {
  const params = new URLSearchParams();
  params.set("dnurl", targetUrl);
  if (explicitReferer && explicitReferer !== DEFAULT_BUNNY_REFERER) {
    params.set("referer", explicitReferer);
  }
  if (qualityParam) {
    params.set("q", qualityParam);
  }
  for (const [k, v] of Object.entries(extra)) {
    params.set(k, v);
  }
  return `/api/bunny-proxy${subPath}?${params.toString()}`;
}

function buildMasterM3u8Playlist(sourceUrl: string, explicitReferer: string): string {
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3"];
  for (const profile of BUNNY_QUALITY_PROFILES) {
    const qVal = profile.passthrough ? "original" : String(profile.height);
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${profile.bandwidth},RESOLUTION=${profile.width}x${profile.height},NAME="${profile.height}p"`,
    );
    lines.push(buildProxyHref("/stream.m3u8", sourceUrl, explicitReferer, qVal));
  }
  return `${lines.join("\n")}\n`;
}

function rewriteM3u8Playlist(
  playlistText: string,
  baseUrl: string,
  explicitReferer: string,
  qualityParam: string,
): string {
  const lines = playlistText.split(/\r?\n/);
  const isMaster = lines.some((l) => l.trim().startsWith("#EXT-X-STREAM-INF"));
  let nextIsVariant = false;

  return lines
    .map((rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed) return rawLine;

      if (trimmed.startsWith("#EXT-X-STREAM-INF:")) {
        nextIsVariant = true;
        return trimmed;
      }

      if (trimmed.startsWith("#EXT-X-KEY:")) {
        return trimmed.replace(/URI="([^"]+)"/i, (_match, rawUri: string) => {
          try {
            const abs = resolveChildUrl(rawUri, baseUrl);
            return `URI="${buildProxyHref("/key", abs, explicitReferer)}"`;
          } catch {
            return `URI="${rawUri}"`;
          }
        });
      }

      if (trimmed.startsWith("#EXT-X-MAP:")) {
        return trimmed.replace(/URI="([^"]+)"/i, (_match, rawUri: string) => {
          try {
            const abs = resolveChildUrl(rawUri, baseUrl);
            return `URI="${buildProxyHref("/segment", abs, explicitReferer, qualityParam, { init: "1" })}"`;
          } catch {
            return `URI="${rawUri}"`;
          }
        });
      }

      if (trimmed.startsWith("#EXT-X-MEDIA:")) {
        return trimmed.replace(/URI="([^"]+)"/i, (_match, rawUri: string) => {
          try {
            const abs = resolveChildUrl(rawUri, baseUrl);
            return `URI="${buildProxyHref("/stream.m3u8", abs, explicitReferer, qualityParam)}"`;
          } catch {
            return `URI="${rawUri}"`;
          }
        });
      }

      if (trimmed.startsWith("#")) return trimmed;

      try {
        const abs = resolveChildUrl(trimmed, baseUrl);
        if (isMaster || nextIsVariant || /\.m3u8(\?|$)/i.test(abs)) {
          nextIsVariant = false;
          return buildProxyHref("/stream.m3u8", abs, explicitReferer, qualityParam);
        }
        return buildProxyHref("/segment", abs, explicitReferer, qualityParam);
      } catch {
        return rawLine;
      }
    })
    .join("\n");
}

async function streamTranscodedMpegTs(
  upstreamBody: import("node:stream/web").ReadableStream,
  profile: QualityProfile,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  abortUpstream: () => void,
) {
  const ffArgs = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-fflags",
    "+genpts+discardcorrupt",
    "-i",
    "pipe:0",
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-vf",
    `scale=-2:${profile.height}`,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-tune",
    "zerolatency",
    "-threads",
    "2",
    "-b:v",
    profile.videoBitrate,
    "-maxrate",
    profile.maxrate,
    "-bufsize",
    profile.bufsize,
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "copy",
    "-copyts",
    "-muxdelay",
    "0",
    "-f",
    "mpegts",
    "pipe:1",
  ];

  const ff = spawn("ffmpeg", ffArgs, { stdio: ["pipe", "pipe", "pipe"] });
  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    abortUpstream();
    try {
      if (!ff.killed) ff.kill("SIGKILL");
    } catch {
      // ignore
    }
  };

  req.on("close", cleanup);
  ff.stdin.on("error", () => {
    // Expected EPIPE if client disconnects or ffmpeg closes stdin early
  });
  ff.stderr.on("data", () => {
    // Drain stderr so ffmpeg never blocks on pipe buffer
  });

  res.writeHead(200, {
    "Content-Type": "video/mp2t",
    "Cache-Control": "no-store",
  });

  const nodeUpstream = Readable.fromWeb(upstreamBody);

  const feedPromise = pipeline(nodeUpstream, ff.stdin).catch(() => {
    // Ignore abort/EPIPE on client cancel
  });
  const outPromise = pipeline(ff.stdout, res).catch(() => {
    // Ignore premature close when browser cancels/seeks
  });

  try {
    await Promise.all([feedPromise, outPromise]);
  } finally {
    req.off("close", cleanup);
    cleanup();
  }
}

async function handleBunnyProxy(req: http.IncomingMessage, res: http.ServerResponse, reqUrl: URL) {
  setCorsHeaders(req, res);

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

  const subPath = reqUrl.pathname.startsWith("/api/bunny-proxy")
    ? reqUrl.pathname.slice("/api/bunny-proxy".length) || "/"
    : reqUrl.pathname;

  const rawTarget = (
    reqUrl.searchParams.get("dnurl") ||
    reqUrl.searchParams.get("url") ||
    reqUrl.searchParams.get("sourceUrl") ||
    ""
  ).trim();
  const explicitReferer = (reqUrl.searchParams.get("referer") || "").trim();
  const wantMaster = reqUrl.searchParams.get("master") === "1";
  const rawQuality = (reqUrl.searchParams.get("q") || "").trim().toLowerCase();

  let targetProfile: QualityProfile | null = null;
  let normalizedQualityParam = "";
  if (rawQuality && rawQuality !== "original") {
    const parsedHeight = parseInt(rawQuality, 10);
    const matched = QUALITY_BY_HEIGHT.get(parsedHeight);
    if (matched && !matched.passthrough) {
      targetProfile = matched;
      normalizedQualityParam = String(matched.height);
    } else if (matched?.passthrough) {
      normalizedQualityParam = "original";
    }
  } else if (rawQuality === "original") {
    normalizedQualityParam = "original";
  }

  if (!rawTarget) {
    res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Missing dnurl or url query parameter" }));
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
  const appliedReferer =
    explicitReferer && /^https?:\/\//i.test(explicitReferer)
      ? explicitReferer
      : DEFAULT_BUNNY_REFERER;

  const pathnameLower = targetUrl.pathname.toLowerCase();
  const isSegmentOrKeyRoute = subPath === "/segment" || subPath === "/key";
  const isPlaylistRoute = subPath === "/stream.m3u8" || subPath === "/";
  const urlLooksLikePlaylist =
    !isSegmentOrKeyRoute &&
    (subPath === "/stream.m3u8" ||
      pathnameLower.endsWith(".m3u8") ||
      (isBunnyHost && pathnameLower.endsWith(".docx")));
  const playlistCacheKey = `${targetUrl.toString()}::${appliedReferer}`;

  // Continuous MPEG-TS relay (/api/bunny-proxy/stream.ts?dnurl=...)
  if (subPath === "/stream.ts") {
    if (req.method === "HEAD") {
      res.writeHead(200, { "Content-Type": "video/mp2t" });
      res.end();
      return;
    }

    const controller = new AbortController();
    const abortAll = () => {
      try {
        controller.abort();
      } catch {
        // ignore
      }
    };
    req.on("close", abortAll);

    try {
      const entry = await fetchPlaylistWithCache(
        targetUrl.toString(),
        appliedReferer,
        playlistCacheKey,
      );
      if (entry.status < 200 || entry.status >= 300) {
        res.writeHead(entry.status, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(`Manifest error HTTP ${entry.status}`);
        return;
      }
      const segments = entry.text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"))
        .map((l) => resolveChildUrl(l, entry.finalUrl));

      res.writeHead(200, {
        "Content-Type": "video/mp2t",
        "Cache-Control": "no-cache",
      });

      for (const segUrl of segments) {
        if (controller.signal.aborted || res.writableEnded) break;
        const segResp = await fetchWithStealth(segUrl, appliedReferer, {}, "GET", controller.signal);
        if (!segResp.ok || !segResp.body) continue;
        const nodeStream = Readable.fromWeb(
          segResp.body as unknown as import("node:stream/web").ReadableStream,
        );
        for await (const chunk of nodeStream) {
          if (controller.signal.aborted || res.writableEnded) break;
          if (!res.write(chunk)) {
            await new Promise<void>((resolve) => res.once("drain", resolve));
          }
        }
      }
      if (!res.writableEnded) res.end();
    } catch {
      if (!res.writableEnded) res.end();
    } finally {
      req.off("close", abortAll);
    }
    return;
  }

  // Fast path: Bunny .docx playlists are always single-variant HLS media playlists.
  // Return the 6-quality master immediately (<1ms) while pre-warming the real .docx in background
  // so the immediate variant playlist request (q=original) hits memory cache with zero extra round-trip.
  if (
    isPlaylistRoute &&
    wantMaster &&
    req.method === "GET" &&
    isBunnyHost &&
    pathnameLower.endsWith(".docx")
  ) {
    fetchPlaylistWithCache(targetUrl.toString(), appliedReferer, playlistCacheKey).catch(() => {});
    const masterBody = Buffer.from(
      buildMasterM3u8Playlist(targetUrl.toString(), explicitReferer),
      "utf-8",
    );
    res.writeHead(200, {
      "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
      "Content-Length": String(masterBody.byteLength),
      "Cache-Control": "no-store",
    });
    res.end(masterBody);
    return;
  }

  // Serve media/variant playlists from cache or deduplicated in-flight stealth fetch
  if (isPlaylistRoute && req.method === "GET" && (urlLooksLikePlaylist || wantMaster)) {
    try {
      const entry = await fetchPlaylistWithCache(
        targetUrl.toString(),
        appliedReferer,
        playlistCacheKey,
      );
      if (entry.status >= 200 && entry.status < 300 && entry.text.trimStart().startsWith("#EXTM3U")) {
        const rawFlag =
          reqUrl.searchParams.get("raw") === "true" || reqUrl.searchParams.get("raw") === "1";
        const isAlreadyMaster = entry.text.includes("#EXT-X-STREAM-INF");
        const bodyText = rawFlag
          ? entry.text
          : wantMaster && !isAlreadyMaster
            ? buildMasterM3u8Playlist(entry.finalUrl, explicitReferer)
            : rewriteM3u8Playlist(
                entry.text,
                entry.finalUrl,
                explicitReferer,
                normalizedQualityParam,
              );
        const bodyBuf = Buffer.from(bodyText, "utf-8");
        res.writeHead(200, {
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
          "Content-Length": String(bodyBuf.byteLength),
          "Cache-Control": "no-store",
        });
        res.end(bodyBuf);
        return;
      }

      const fallbackBuf = Buffer.from(entry.text, "utf-8");
      res.writeHead(entry.status, {
        "Content-Type": entry.contentType,
        "Content-Length": String(fallbackBuf.byteLength),
      });
      res.end(fallbackBuf);
      return;
    } catch (err: unknown) {
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({
            error: "Upstream playlist request failed",
            message: err instanceof Error ? err.message : String(err),
          }),
        );
      }
      return;
    }
  }

  // Only forward Range header on passthrough (transcoded stream must decode from chunk start)
  const extraHeaders: Record<string, string> = {};
  if (!targetProfile && typeof req.headers.range === "string" && req.headers.range) {
    extraHeaders.Range = req.headers.range;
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
    const upstreamRes = await fetchWithStealth(
      targetUrl.toString(),
      appliedReferer,
      extraHeaders,
      req.method || "GET",
      controller.signal,
    );

    const finalUrl = upstreamRes.url || targetUrl.toString();
    const upstreamCt = (upstreamRes.headers.get("content-type") || "").toLowerCase();
    const looksLikePlaylist =
      !isSegmentOrKeyRoute &&
      (upstreamCt.includes("mpegurl") ||
        upstreamCt.includes("m3u8") ||
        urlLooksLikePlaylist);

    if (upstreamRes.ok && looksLikePlaylist && req.method === "GET") {
      const text = await upstreamRes.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        setCachedPlaylist(playlistCacheKey, {
          text,
          finalUrl,
          contentType: upstreamRes.headers.get("content-type") || "application/vnd.apple.mpegurl",
          status: upstreamRes.status,
          ts: Date.now(),
        });
        const isAlreadyMaster = text.includes("#EXT-X-STREAM-INF");
        const bodyText =
          wantMaster && !isAlreadyMaster
            ? buildMasterM3u8Playlist(finalUrl, explicitReferer)
            : rewriteM3u8Playlist(text, finalUrl, explicitReferer, normalizedQualityParam);
        const bodyBuf = Buffer.from(bodyText, "utf-8");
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

    if (
      upstreamRes.ok &&
      subPath !== "/key" &&
      targetProfile &&
      req.method === "GET" &&
      upstreamRes.body
    ) {
      await streamTranscodedMpegTs(
        upstreamRes.body as unknown as import("node:stream/web").ReadableStream,
        targetProfile,
        req,
        res,
        abortUpstream,
      );
      return;
    }

    const outHeaders: Record<string, string> = {};
    const passHeaders = ["content-length", "content-range", "accept-ranges", "cache-control"];
    for (const h of passHeaders) {
      const val = upstreamRes.headers.get(h);
      if (val) outHeaders[h] = val;
    }

    if (subPath === "/key") {
      outHeaders["content-type"] = "application/octet-stream";
    } else if (
      reqUrl.searchParams.get("init") === "1" ||
      /\.(m4s|mp4)(\?|$)/i.test(targetUrl.toString())
    ) {
      outHeaders["content-type"] = "video/mp4";
    } else if (
      upstreamRes.ok &&
      (subPath === "/segment" ||
        (isBunnyHost &&
          (pathnameLower.endsWith(".pdf") ||
            upstreamCt.includes("octet-stream") ||
            upstreamCt.includes("application/pdf"))))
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

    const nodeStream = Readable.fromWeb(
      upstreamRes.body as unknown as import("node:stream/web").ReadableStream,
    );
    await pipeline(nodeStream, res);
  } catch (err: unknown) {
    const errName =
      err && typeof err === "object" && "name" in err
        ? String((err as { name?: string }).name)
        : "";
    const errCode =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: string }).code)
        : "";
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
  let viteMiddlewares:
    | ((req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void)
    | null = null;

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

    if (
      reqUrl.pathname === "/api/bunny-proxy" ||
      reqUrl.pathname.startsWith("/api/bunny-proxy/")
    ) {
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
    console.log(
      `Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? "production" : "development"})`,
    );
  });
}

startServer();
