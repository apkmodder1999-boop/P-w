import { createFileRoute } from "@tanstack/react-router";

const PIMAXER_HTTPS = "https://a.pimaxer.in";
const PIMAXER_HTTP = "http://a.pimaxer.in";

function buildStreamUrl(url?: string): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/stream/")) {
    return `${PIMAXER_HTTPS}${trimmed}`;
  }
  return trimmed
    .replace(/^http:\/\/a\.pimaxer\.in\//i, "https://a.pimaxer.in/")
    .replace(/^\/\/a\.pimaxer\.in\//i, "https://a.pimaxer.in/")
    .replace(/^https?:\/\/stream\.srv-1\.pimaxer\.in\//i, "https://a.pimaxer.in/stream/");
}

/**
 * Server-side proxy for video details and MP4 stream resolution.
 * Uses official endpoint:
 * https://a.pimaxer.in/v1/video-url-details?parentId={parentId}&childId={childId}
 */
async function handler({ request }: { request: Request }) {
  const url = new URL(request.url);
  const parentId = url.searchParams.get("parentId") || url.searchParams.get("bachhaID") || "";
  const childId =
    url.searchParams.get("childId") ||
    url.searchParams.get("lectureid") ||
    url.searchParams.get("videoId") ||
    "";

  if (!childId) {
    return json({ error: "Missing childId/lectureid" }, 400);
  }

  // Extract client Authorization header or query token if provided
  const authHeader = request.headers.get("authorization") || "";
  const queryToken = url.searchParams.get("token") || "";
  const headers: Record<string, string> = {
    accept: "application/json",
    origin: "https://pw.learntopper.in",
    referer: "https://pw.learntopper.in/",
    "user-agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
  };
  if (authHeader) {
    headers["authorization"] = authHeader;
  } else if (queryToken) {
    headers["authorization"] = queryToken.startsWith("Bearer ")
      ? queryToken
      : `Bearer ${queryToken}`;
  }

  // 1. Primary: Use official endpoint https://a.pimaxer.in/v1/video-url-details?parentId={parentId}&childId={childId}
  if (parentId) {
    const endpoints = [
      `${PIMAXER_HTTPS}/v1/video-url-details?parentId=${parentId}&childId=${childId}`,
      `${PIMAXER_HTTP}/v1/video-url-details?parentId=${parentId}&childId=${childId}`,
    ];

    for (const ep of endpoints) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(ep, {
          signal: controller.signal,
          headers,
        });
        clearTimeout(timeout);
        if (res.ok) {
          const body = (await res.json()) as {
            success?: boolean;
            data?: {
              _id?: string;
              id?: string;
              videoUrl?: string;
              url?: string;
              name?: string;
              image?: string;
              duration?: string;
              types?: string[];
            };
            videoUrl?: string;
            url?: string;
          };
          const rawUrl = body?.data?.videoUrl || body?.data?.url || body?.videoUrl || body?.url;
          if (rawUrl) {
            const streamUrl = buildStreamUrl(rawUrl);
            return json(
              {
                success: true,
                data: {
                  _id: childId,
                  id: childId,
                  ...body.data,
                  videoUrl: streamUrl,
                  url: streamUrl,
                },
              },
              200,
            );
          }
        }
      } catch {
        /* try next */
      }
    }
  }

  // 2. Fallback: Check PiMaxer public cached endpoint /v1/videos/{childId}
  const videoEndpoints = [
    `${PIMAXER_HTTPS}/v1/videos/${childId}`,
    `${PIMAXER_HTTP}/v1/videos/${childId}`,
  ];

  for (const ep of videoEndpoints) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(ep, {
        signal: controller.signal,
        headers,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const body = (await res.json()) as {
          success?: boolean;
          data?: {
            _id?: string;
            id?: string;
            videoUrl?: string;
            url?: string;
            name?: string;
            image?: string;
            duration?: string;
            types?: string[];
          };
        };
        const rawUrl = body?.data?.videoUrl || body?.data?.url;
        if (rawUrl) {
          const streamUrl = buildStreamUrl(rawUrl);
          return json(
            {
              success: true,
              data: {
                ...body.data,
                videoUrl: streamUrl,
                url: streamUrl,
              },
            },
            200,
          );
        }
      }
    } catch {
      /* try next */
    }
  }

  return json({ error: "Upstream video details unavailable" }, 502);
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "cache-control": "no-store",
    },
  });
}

export const Route = createFileRoute("/api/public/video-url")({
  server: {
    handlers: {
      GET: handler,
      OPTIONS: () =>
        new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "GET,OPTIONS",
          },
        }),
    },
  },
});
