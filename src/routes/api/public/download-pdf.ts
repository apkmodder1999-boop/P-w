import { createFileRoute } from "@tanstack/react-router";

async function handler({ request }: { request: Request }) {
  const url = new URL(request.url);
  const targetUrl = url.searchParams.get("url");
  const rawName = url.searchParams.get("name") || "document.pdf";
  const filename = rawName.toLowerCase().endsWith(".pdf") ? rawName : `${rawName}.pdf`;

  if (!targetUrl) {
    return new Response("Missing target url parameter", { status: 400 });
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
      },
    });

    if (!upstream.ok) {
      return new Response(`Upstream error: ${upstream.status}`, { status: upstream.status });
    }

    const headers = new Headers();
    headers.set("Content-Type", upstream.headers.get("content-type") || "application/pdf");
    // Force browser to download as file with clean filename
    const asciiName = filename.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
    headers.set(
      "Content-Disposition",
      `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", "public, max-age=86400");

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }

    return new Response(upstream.body, {
      status: 200,
      headers,
    });
  } catch (error) {
    return new Response("Failed to fetch PDF for download", { status: 502 });
  }
}

export const Route = createFileRoute("/api/public/download-pdf")({
  server: {
    handlers: {
      GET: handler,
    },
  },
});
