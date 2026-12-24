const API_WORKERS = [
  'https://api.lrnt-api2.workers.dev',
  'https://api.lrnt-api3.workers.dev',
  'https://api.lrnt-api1.workers.dev',
];

const DEFAULT_REFERER = 'https://pw.lrnt.ccwu.cc/';
const DEFAULT_ORIGIN = 'https://pw.lrnt.ccwu.cc';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

export async function handleResolveStreamProxy(request) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const parsedUrl = new URL(request.url, 'http://localhost:3000');
    const apiVer = parsedUrl.searchParams.get('api') === 'url1' ? 'url1' : 'url2';
    parsedUrl.searchParams.delete('api');

    const targetId = parsedUrl.searchParams.get('scheduleId') || parsedUrl.searchParams.get('childId') || '';
    if (targetId) {
      parsedUrl.searchParams.set('scheduleId', targetId);
      parsedUrl.searchParams.set('childId', targetId);
    }

    const queryStr = parsedUrl.searchParams.toString();
    let lastErr = null;

    for (const workerBase of API_WORKERS) {
      try {
        const targetUrl = `${workerBase}/${apiVer}/stream?${queryStr}`;
        // Do NOT pass `cache: 'no-store'` — unsupported in Cloudflare Workers runtime
        const upstreamRes = await fetch(targetUrl, {
          method: 'GET',
          headers: {
            Referer: DEFAULT_REFERER,
            Origin: DEFAULT_ORIGIN,
            Accept: 'application/json, text/plain, */*',
            'cache-control': 'no-cache',
            pragma: 'no-cache',
          },
          signal: AbortSignal.timeout(18000),
        });

        const rawText = (await upstreamRes.text()).trim();
        let parsed = null;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }

        const videoUrl =
          parsed?.video_url ||
          parsed?.url ||
          parsed?.signedUrl ||
          parsed?.data?.video_url ||
          parsed?.data?.url ||
          '';
        const isPromo = typeof videoUrl === 'string' && videoUrl.includes('promovideo/master.m3u8');

        if (upstreamRes.ok && videoUrl && !isPromo) {
          return new Response(rawText, {
            status: 200,
            headers: {
              'Content-Type': 'application/json;charset=utf-8',
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              ...CORS_HEADERS,
            },
          });
        }
        lastErr = new Error(`HTTP ${upstreamRes.status} (invalid/promo video): ${rawText.slice(0, 120)}`);
      } catch (e) {
        lastErr = e;
      }
    }

    return new Response(
      JSON.stringify({
        success: false,
        error: String(lastErr?.message || 'Upstream workers unavailable'),
      }),
      {
        status: 502,
        headers: {
          'Content-Type': 'application/json;charset=utf-8',
          ...CORS_HEADERS,
        },
      },
    );
  } catch (err) {
    return new Response(JSON.stringify({ success: false, error: String(err?.message || err) }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
        ...CORS_HEADERS,
      },
    });
  }
}

// Cloudflare Pages Functions handler (/api/resolve-stream)
export async function onRequest(context) {
  return handleResolveStreamProxy(context.request);
}

// Standalone Cloudflare Worker handler
export default {
  async fetch(request) {
    return handleResolveStreamProxy(request);
  },
};
