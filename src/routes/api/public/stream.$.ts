import { createFileRoute } from "@tanstack/react-router";

const ALLOWED_HOSTS = [
  /\.cloudfront\.net$/,
  /\.pw\.live$/,
  /\.penpencil\.co$/,
  /\.pw\.io$/,
  /(^|\.)pimaxer\.in$/,
  /\.eu\.org$/,
  /pw-api-proxy-v1-dc90b930c4fa\.herokuapp\.com$/,
  /\.herokuapp\.com$/,
];

function isAllowed(host: string) {
  return ALLOWED_HOSTS.some((re) => re.test(host));
}

async function proxy({ request, params }: { request: Request; params: Record<string, string> }) {
  const splat = params["_splat"] ?? "";
  const [host, ...rest] = splat.split("/");
  if (!host || !isAllowed(host)) return new Response("Forbidden host", { status: 403 });

  const incoming = new URL(request.url);
  const target = `https://${host}/${rest.join("/")}${incoming.search}`;

  const forwardHeaders: Record<string, string> = {
    accept: request.headers.get("accept") ?? "*/*",
  };
  const range = request.headers.get("range");
  if (range) {
    forwardHeaders["range"] = range;
  }

  const upstream = await fetch(target, {
    headers: forwardHeaders,
  });

  const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
  const headers = new Headers({
    "content-type": contentType,
    "access-control-allow-origin": "*",
    "access-control-expose-headers": "Content-Range, Content-Length, Accept-Ranges",
    "cache-control": "public, max-age=86400",
  });

  const acceptRanges = upstream.headers.get("accept-ranges");
  if (acceptRanges) headers.set("accept-ranges", acceptRanges);

  const contentRange = upstream.headers.get("content-range");
  if (contentRange) headers.set("content-range", contentRange);

  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("content-length", contentLength);

  return new Response(upstream.body, { status: upstream.status, headers });
}

export const Route = createFileRoute("/api/public/stream/$")({
  server: {
    handlers: {
      GET: proxy,
      HEAD: proxy,
      OPTIONS: () =>
        new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "GET,HEAD,OPTIONS",
          },
        }),
    },
  },
});
