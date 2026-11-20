/**
 * Cloudflare Pages Catch-All Function for Bunny CDN / Testwave HLS URLs
 * Mounted automatically at /api/bunny-proxy/*
 *
 * Routes:
 *   GET /api/bunny-proxy/stream.m3u8?dnurl=<encoded_cdn_url>  -> Rewritten HLS playlist
 *   GET /api/bunny-proxy/stream.ts?dnurl=<encoded_cdn_url>    -> Continuous MPEG-TS stream
 *   GET /api/bunny-proxy/segment?dnurl=<encoded_segment_url>  -> Streaming segment proxy (Range + stealth)
 *   GET /api/bunny-proxy/key?dnurl=<encoded_key_url>          -> AES-128 key proxy (stealth)
 *   GET /api/bunny-proxy?url=<encoded_cdn_url>                -> Legacy alias for /stream.m3u8
 */

const DEFAULT_REFERER = "https://vidcloud.eu.org/";
const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function buildCorsHeaders(request) {
  const headers = new Headers();
  const origin = request.headers.get("origin") || "";
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  } else {
    headers.set("Access-Control-Allow-Origin", "*");
  }
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Range, Content-Type, Accept, Origin");
  headers.set(
    "Access-Control-Expose-Headers",
    "Content-Length, Content-Range, Accept-Ranges, Content-Type",
  );
  return headers;
}

function isBlockedHostname(hostname) {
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

function validateTargetUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { error: "Invalid target URL", status: 400 };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: "Only http/https URLs are supported", status: 400 };
  }
  if (isBlockedHostname(parsed.hostname)) {
    return { error: "Target host is not allowed", status: 403 };
  }
  return { url: parsed };
}

function buildHeaders(refererInput, extra = {}, profile = "chrome-cors") {
  const referer = (refererInput || DEFAULT_REFERER).trim();
  let origin = "https://vidcloud.eu.org";
  try {
    origin = new URL(referer).origin;
  } catch {
    // keep default origin
  }

  if (profile === "minimal") {
    return {
      "User-Agent": DEFAULT_UA,
      Accept: "*/*",
      ...extra,
    };
  }

  if (profile === "referer-only") {
    return {
      "User-Agent": DEFAULT_UA,
      Accept: "*/*",
      Referer: referer,
      ...extra,
    };
  }

  // Exact Chrome CORS fetch-metadata profile required by Bunny / Testwave CDN
  return {
    "User-Agent": DEFAULT_UA,
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: referer,
    Origin: origin,
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "cross-site",
    ...extra,
  };
}

async function fetchWithStealth(targetUrl, referer, extra = {}, method = "GET") {
  const profiles = ["chrome-cors", "referer-only", "minimal"];
  let lastResp;

  for (const profile of profiles) {
    const req = new Request(targetUrl, {
      method,
      headers: buildHeaders(referer, extra, profile),
      redirect: "follow",
    });
    const resp = await fetch(req, {
      cf: {
        cacheTtl: 0,
        cacheEverything: false,
      },
    });
    lastResp = resp;
    if (resp.ok || resp.status === 206) return resp;
    if (resp.status !== 403 && resp.status !== 401 && resp.status !== 400) break;
    try {
      await resp.body?.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  return lastResp;
}

function resolveChildUrl(childRef, parentUrl) {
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

function makeProxyUrl(proxyBase, subPath, targetUrl, referer, extra = {}) {
  const params = new URLSearchParams();
  params.set("dnurl", targetUrl);
  if (referer && referer !== DEFAULT_REFERER) {
    params.set("referer", referer);
  }
  for (const [k, v] of Object.entries(extra)) {
    params.set(k, v);
  }
  return `${proxyBase}${subPath}?${params.toString()}`;
}

function rewriteManifest(manifestText, baseUrl, proxyBase, referer) {
  const lines = manifestText.split(/\r?\n/);
  const isMaster = lines.some((l) => l.trim().startsWith("#EXT-X-STREAM-INF"));
  let nextIsVariant = false;

  return lines
    .map((rawLine) => {
      const line = rawLine.trim();
      if (!line) return rawLine;

      if (line.startsWith("#EXT-X-STREAM-INF:")) {
        nextIsVariant = true;
        return line;
      }

      if (line.startsWith("#EXT-X-KEY:")) {
        return line.replace(/URI="([^"]+)"/i, (_, uri) => {
          const abs = resolveChildUrl(uri, baseUrl);
          return `URI="${makeProxyUrl(proxyBase, "/key", abs, referer)}"`;
        });
      }

      if (line.startsWith("#EXT-X-MAP:")) {
        return line.replace(/URI="([^"]+)"/i, (_, uri) => {
          const abs = resolveChildUrl(uri, baseUrl);
          return `URI="${makeProxyUrl(proxyBase, "/segment", abs, referer, { init: "1" })}"`;
        });
      }

      if (line.startsWith("#EXT-X-MEDIA:")) {
        return line.replace(/URI="([^"]+)"/i, (_, uri) => {
          const abs = resolveChildUrl(uri, baseUrl);
          return `URI="${makeProxyUrl(proxyBase, "/stream.m3u8", abs, referer)}"`;
        });
      }

      if (line.startsWith("#")) return line;

      const abs = resolveChildUrl(line, baseUrl);
      if (isMaster || nextIsVariant || /\.m3u8(\?|$)/i.test(abs)) {
        nextIsVariant = false;
        return makeProxyUrl(proxyBase, "/stream.m3u8", abs, referer);
      }

      return makeProxyUrl(proxyBase, "/segment", abs, referer);
    })
    .join("\n");
}

function extractSegmentUrls(manifestText, baseUrl) {
  const urls = [];
  for (const rawLine of manifestText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    urls.push(resolveChildUrl(line, baseUrl));
  }
  return urls;
}

function jsonError(request, status, payload) {
  const headers = buildCorsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(payload), { status, headers });
}

export async function onRequest(context) {
  const { request } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonError(request, 405, { success: false, error: "Method not allowed" });
  }

  const reqUrl = new URL(request.url);
  const proxyBase = "/api/bunny-proxy";
  const subPath = reqUrl.pathname.startsWith(proxyBase)
    ? reqUrl.pathname.slice(proxyBase.length) || "/"
    : reqUrl.pathname;

  const dnurl = (
    reqUrl.searchParams.get("dnurl") ||
    reqUrl.searchParams.get("url") ||
    reqUrl.searchParams.get("sourceUrl") ||
    ""
  ).trim();
  const referer = (reqUrl.searchParams.get("referer") || DEFAULT_REFERER).trim();

  if (!dnurl) {
    return jsonError(request, 400, {
      success: false,
      error: "Missing ?dnurl=<encoded_cdn_url>",
    });
  }

  const check = validateTargetUrl(dnurl);
  if (check.error) {
    return jsonError(request, check.status, { success: false, error: check.error });
  }

  const targetUrl = check.url.toString();

  try {
    // 1. Segment or AES-128 Key streaming proxy
    if (subPath === "/segment" || subPath === "/key") {
      const extra = {};
      const range = request.headers.get("Range");
      if (range) extra.Range = range;

      const upstream = await fetchWithStealth(targetUrl, referer, extra, request.method);
      if (!upstream.ok && upstream.status !== 206) {
        const errHeaders = buildCorsHeaders(request);
        errHeaders.set("Content-Type", "text/plain; charset=utf-8");
        return new Response(`Upstream error HTTP ${upstream.status}`, {
          status: upstream.status,
          headers: errHeaders,
        });
      }

      const outHeaders = buildCorsHeaders(request);
      const isKey = subPath === "/key";
      const isInit =
        reqUrl.searchParams.get("init") === "1" || /\.(m4s|mp4)(\?|$)/i.test(targetUrl);
      outHeaders.set(
        "Content-Type",
        isKey ? "application/octet-stream" : isInit ? "video/mp4" : "video/mp2t",
      );
      outHeaders.set("Accept-Ranges", upstream.headers.get("Accept-Ranges") || "bytes");
      outHeaders.set("Cache-Control", "public, max-age=3600");

      const contentLength = upstream.headers.get("Content-Length");
      const contentRange = upstream.headers.get("Content-Range");
      if (contentLength) outHeaders.set("Content-Length", contentLength);
      if (contentRange) outHeaders.set("Content-Range", contentRange);

      return new Response(request.method === "HEAD" ? null : upstream.body, {
        status: upstream.status,
        headers: outHeaders,
      });
    }

    // 2. Continuous MPEG-TS relay (/api/bunny-proxy/stream.ts?dnurl=...)
    if (subPath === "/stream.ts") {
      if (request.method === "HEAD") {
        const headHeaders = buildCorsHeaders(request);
        headHeaders.set("Content-Type", "video/mp2t");
        return new Response(null, { status: 200, headers: headHeaders });
      }

      const manifestResp = await fetchWithStealth(targetUrl, referer, {}, "GET");
      if (!manifestResp.ok) {
        const errHeaders = buildCorsHeaders(request);
        errHeaders.set("Content-Type", "text/plain; charset=utf-8");
        return new Response(`Manifest error HTTP ${manifestResp.status}`, {
          status: manifestResp.status,
          headers: errHeaders,
        });
      }

      const text = await manifestResp.text();
      const segments = extractSegmentUrls(text, manifestResp.url || targetUrl);
      const { readable, writable } = new TransformStream();

      (async () => {
        const writer = writable.getWriter();
        try {
          for (const segUrl of segments) {
            const segResp = await fetchWithStealth(segUrl, referer, {}, "GET");
            if (!segResp.ok || !segResp.body) continue;
            const reader = segResp.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              await writer.write(value);
            }
          }
        } catch {
          // client closed or upstream aborted
        } finally {
          try {
            await writer.close();
          } catch {
            // ignore
          }
        }
      })();

      const tsHeaders = buildCorsHeaders(request);
      tsHeaders.set("Content-Type", "video/mp2t");
      tsHeaders.set("Cache-Control", "no-cache");
      return new Response(readable, { status: 200, headers: tsHeaders });
    }

    // 3. Rewritten HLS playlist (/api/bunny-proxy/stream.m3u8?dnurl=... or /api/bunny-proxy?dnurl=...)
    const upstream = await fetchWithStealth(targetUrl, referer, {}, request.method);
    if (!upstream.ok) {
      const errBody = request.method === "HEAD" ? "" : await upstream.text().catch(() => "");
      const errHeaders = buildCorsHeaders(request);
      errHeaders.set("Content-Type", "text/plain; charset=utf-8");
      return new Response(errBody || `Upstream error HTTP ${upstream.status}`, {
        status: upstream.status,
        headers: errHeaders,
      });
    }

    if (request.method === "HEAD") {
      const headHeaders = buildCorsHeaders(request);
      headHeaders.set("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      return new Response(null, { status: 200, headers: headHeaders });
    }

    const rawText = await upstream.text();
    const rawFlag =
      reqUrl.searchParams.get("raw") === "true" || reqUrl.searchParams.get("raw") === "1";

    if (!rawText.trimStart().startsWith("#EXTM3U") && !rawFlag) {
      const passHeaders = buildCorsHeaders(request);
      passHeaders.set(
        "Content-Type",
        upstream.headers.get("Content-Type") || "text/plain; charset=utf-8",
      );
      return new Response(rawText, { status: upstream.status, headers: passHeaders });
    }

    const output = rawFlag
      ? rawText
      : rewriteManifest(rawText, upstream.url || targetUrl, proxyBase, referer);

    const outHeaders = buildCorsHeaders(request);
    outHeaders.set("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
    outHeaders.set("Cache-Control", "no-cache, no-store, must-revalidate");
    return new Response(output, { status: 200, headers: outHeaders });
  } catch (err) {
    return jsonError(request, 502, {
      success: false,
      error: "Upstream proxy request failed",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
