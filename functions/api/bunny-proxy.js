const DEFAULT_BUNNY_REFERER = "https://vidcloud.eu.org/";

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
    "Content-Length, Content-Range, Content-Type, Accept-Ranges",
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

function isBunnyOrTestwaveHost(hostname) {
  const h = hostname.toLowerCase();
  return h.includes("testwave.cc") || h.includes("bunny-cdn") || h.includes("b-cdn.net");
}

function buildProxyHref(targetUrl, explicitReferer) {
  const params = new URLSearchParams();
  params.set("url", targetUrl);
  if (explicitReferer) {
    params.set("referer", explicitReferer);
  }
  return `/api/bunny-proxy?${params.toString()}`;
}

function rewriteM3u8Playlist(playlistText, baseUrl, explicitReferer) {
  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith("#")) {
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_match, rawUri) => {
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

function jsonError(request, status, payload) {
  const headers = buildCorsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(payload), { status, headers });
}

export async function onRequest(context) {
  const { request } = context;
  const corsHeaders = buildCorsHeaders(request);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonError(request, 405, { error: "Method not allowed" });
  }

  const reqUrl = new URL(request.url);
  const rawTarget = (reqUrl.searchParams.get("url") || "").trim();
  const explicitReferer = (reqUrl.searchParams.get("referer") || "").trim();

  if (!rawTarget) {
    return jsonError(request, 400, { error: "Missing url query parameter" });
  }

  let targetUrl;
  try {
    targetUrl = new URL(rawTarget);
  } catch {
    return jsonError(request, 400, { error: "Invalid target URL" });
  }

  if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
    return jsonError(request, 400, { error: "Only http/https URLs are supported" });
  }

  if (isBlockedHostname(targetUrl.hostname)) {
    return jsonError(request, 403, { error: "Target host is not allowed" });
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

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    upstreamHeaders.set("Range", rangeHeader);
  }

  try {
    const upstreamRes = await fetch(targetUrl.toString(), {
      method: request.method,
      headers: upstreamHeaders,
      redirect: "follow",
    });

    const finalUrl = upstreamRes.url || targetUrl.toString();
    const upstreamCt = (upstreamRes.headers.get("content-type") || "").toLowerCase();
    const pathnameLower = targetUrl.pathname.toLowerCase();
    const looksLikePlaylist =
      upstreamCt.includes("mpegurl") ||
      upstreamCt.includes("m3u8") ||
      pathnameLower.endsWith(".m3u8") ||
      (isBunnyHost && pathnameLower.endsWith(".docx"));

    if (upstreamRes.ok && looksLikePlaylist && request.method === "GET") {
      const text = await upstreamRes.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        const rewritten = rewriteM3u8Playlist(text, finalUrl, explicitReferer);
        const outHeaders = buildCorsHeaders(request);
        outHeaders.set("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
        outHeaders.set("Cache-Control", "no-store");
        return new Response(rewritten, { status: 200, headers: outHeaders });
      }

      const fallbackHeaders = buildCorsHeaders(request);
      fallbackHeaders.set(
        "Content-Type",
        upstreamRes.headers.get("content-type") || "text/plain; charset=utf-8",
      );
      return new Response(text, { status: upstreamRes.status, headers: fallbackHeaders });
    }

    const outHeaders = buildCorsHeaders(request);
    for (const h of ["content-length", "content-range", "accept-ranges", "cache-control"]) {
      const val = upstreamRes.headers.get(h);
      if (val) outHeaders.set(h, val);
    }

    if (
      upstreamRes.ok &&
      isBunnyHost &&
      (pathnameLower.endsWith(".pdf") ||
        upstreamCt.includes("octet-stream") ||
        upstreamCt.includes("application/pdf"))
    ) {
      outHeaders.set("Content-Type", "video/mp2t");
    } else {
      outHeaders.set(
        "Content-Type",
        upstreamRes.headers.get("content-type") || "application/octet-stream",
      );
    }

    return new Response(request.method === "HEAD" ? null : upstreamRes.body, {
      status: upstreamRes.status,
      headers: outHeaders,
    });
  } catch (err) {
    return jsonError(request, 502, {
      error: "Upstream proxy request failed",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
