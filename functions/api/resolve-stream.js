const NEXTSTUDY_API_URL = 'https://stream-next.ai.studio/api/nextstudy.json';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

function extractPlayableStreamUrl(parsed) {
  if (!parsed || typeof parsed !== 'object') return '';
  const candidates = [
    parsed.video_url,
    parsed.streamUrl,
    parsed.m3u8Url,
    parsed.directPlayUrl,
    parsed.url,
    parsed.data?.video_url,
    parsed.data?.url,
  ];
  for (const val of candidates) {
    const s = typeof val === 'string' ? val.trim() : '';
    if (s && /^https?:\/\//i.test(s) && !s.includes('promovideo/master.m3u8')) {
      return s;
    }
  }
  return '';
}

export async function handleResolveStreamProxy(request) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const parsedUrl = new URL(request.url, 'http://localhost:3000');
    const batchId = (parsedUrl.searchParams.get('batchId') || '').trim();
    const subjectId = (parsedUrl.searchParams.get('subjectId') || '').trim();
    const targetId = (
      parsedUrl.searchParams.get('scheduleId') ||
      parsedUrl.searchParams.get('childId') ||
      ''
    ).trim();

    if (!batchId || !subjectId || !targetId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required query parameter(s): batchId, subjectId, scheduleId',
        }),
        {
          status: 400,
          headers: {
            'Content-Type': 'application/json;charset=utf-8',
            ...CORS_HEADERS,
          },
        },
      );
    }

    const nextUrl = new URL(NEXTSTUDY_API_URL);
    nextUrl.searchParams.set('batchId', batchId);
    nextUrl.searchParams.set('subjectId', subjectId);
    nextUrl.searchParams.set('scheduleId', targetId);

    // NO custom headers sent upstream
    const nextRes = await fetch(nextUrl.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(18000),
    });

    const rawText = (await nextRes.text()).trim();
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    const playableUrl = extractPlayableStreamUrl(parsed);
    if (nextRes.ok && parsed && parsed.success !== false && playableUrl) {
      return new Response(rawText, {
        status: 200,
        headers: {
          'Content-Type': 'application/json;charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          ...CORS_HEADERS,
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: false,
        error: `NextStudy HTTP ${nextRes.status} (no playable URL): ${rawText.slice(0, 200)}`,
      }),
      {
        status: nextRes.ok ? 502 : nextRes.status,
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
