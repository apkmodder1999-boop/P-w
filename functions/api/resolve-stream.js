const API_WORKERS = [
  'https://api.lrnt-api2.workers.dev',
  'https://api.lrnt-api3.workers.dev',
  'https://api.lrnt-api1.workers.dev',
];

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      },
    });
  }

  const apiVer = url.searchParams.get('api') === 'url1' ? 'url1' : 'url2';
  url.searchParams.delete('api');

  const targetId = url.searchParams.get('scheduleId') || url.searchParams.get('childId') || '';
  if (targetId) {
    url.searchParams.set('scheduleId', targetId);
    url.searchParams.set('childId', targetId);
  }

  const queryStr = url.searchParams.toString();
  let lastErr = null;

  for (const workerBase of API_WORKERS) {
    try {
      const targetUrl = `${workerBase}/${apiVer}/stream?${queryStr}`;
      const upstreamRes = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          'Referer': 'https://pw.lrnt.ccwu.cc/',
          'Origin': 'https://pw.lrnt.ccwu.cc',
          'Accept': 'application/json, text/plain, */*',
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
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        });
      }
      lastErr = new Error(`HTTP ${upstreamRes.status}: ${rawText.slice(0, 100)}`);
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
        'Access-Control-Allow-Origin': '*',
      },
    },
  );
}
