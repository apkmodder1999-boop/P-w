const DELTA_GET_PDF_URL = 'https://www.deltastudy.in/api/GetPdf';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

const REQUIRED_PARAMS = ['BatchId', 'SubjectId', 'PdfId', 'AttachmentId'];

export async function handleDeltaGetPdfProxy(request) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const incomingUrl = new URL(request.url, 'http://localhost:3000');
  const targetUrl = new URL(DELTA_GET_PDF_URL);

  for (const key of REQUIRED_PARAMS) {
    const val = (incomingUrl.searchParams.get(key) || '').trim();
    if (!val) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Missing required query parameter: ${key}`,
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
    targetUrl.searchParams.set(key, val);
  }

  try {
    // Do NOT pass `cache: 'no-store'` — unsupported in Cloudflare Workers runtime
    const upstreamRes = await fetch(targetUrl.toString(), {
      method: 'GET',
      headers: {
        accept: 'application/json, text/plain, */*',
        Referer: 'https://pw.lrnt.ccwu.cc/',
        Origin: 'https://pw.lrnt.ccwu.cc',
        'cache-control': 'no-cache',
        pragma: 'no-cache',
      },
      signal: AbortSignal.timeout(20000),
    });

    const bodyText = await upstreamRes.text();

    return new Response(bodyText, {
      status: upstreamRes.status,
      headers: {
        'Content-Type': upstreamRes.headers.get('content-type') || 'application/json;charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        ...CORS_HEADERS,
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: String(err?.message || 'Failed to reach DeltaStudy GetPdf API'),
        endpoint: targetUrl.toString(),
      }),
      {
        status: 502,
        headers: {
          'Content-Type': 'application/json;charset=utf-8',
          ...CORS_HEADERS,
        },
      },
    );
  }
}

// Cloudflare Pages Functions handler (/api/get-pdf)
export async function onRequest(context) {
  return handleDeltaGetPdfProxy(context.request);
}

// Standalone Cloudflare Worker handler
export default {
  async fetch(request) {
    return handleDeltaGetPdfProxy(request);
  },
};
