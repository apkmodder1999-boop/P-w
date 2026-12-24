const PENPENCIL_BASE_URL = 'https://api.penpencil.co';
const DEFAULT_AUTH_WORKER_URL = 'https://pw-auth-worker.learn-topper.workers.dev';

// Fallback Bearer token if env.PENPENCIL_TOKEN and pw-auth-worker /random are unavailable
const DEFAULT_PENPENCIL_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJkYXRhIjp7Il9pZCI6IjY4ZGZlNmEzMDU5MTFhN2Q1OThjODMzZiIsImNvdW50cnlHcm91cCI6IklOIiwib3JnYW5pemF0aW9uIjp7Il9pZCI6IjVlYjM5M2VlOTVmYWI3NDY4YTc5ZDE4OSJ9LCJyb2xlcyI6WyI1YjI3YmQ5NjU4NDJmOTUwYTc3OGM2ZWYiXSwidHlwZSI6IlVTRVIiLCJ1c2VybmFtZSI6IjczNTQ1MDAwMjEifSwiZXhwIjoxNzk4MjA5NDkwLjg2OCwiaWF0IjoxNzk3NjA0NjkwLCJqdGkiOiJiRHhvWDJHTFJiLUpURzd0eVl3cUtnXzY4ZGZlNmEzMDU5MTFhN2Q1OThjODMzZiJ9.45ZbiL-VU9JT7g0k3aw3FI3Ry2O6Yx6uPMrsAAKDCd0';

async function fetchRandomBearerTokens(env = {}) {
  try {
    const workerBase = String(env?.AUTH_WORKER_URL || DEFAULT_AUTH_WORKER_URL).replace(/\/+$/, '');
    const headers = { Accept: 'application/json' };
    if (env?.AUTH_WORKER_API_KEY) {
      headers['x-api-key'] = String(env.AUTH_WORKER_API_KEY).trim();
    }
    const res = await fetch(`${workerBase}/random`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    if (!Array.isArray(data)) return [];
    return data.filter((t) => typeof t === 'string' && t.split('.').length === 3);
  } catch {
    return [];
  }
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

function buildPenPencilHeaders(token, contentType) {
  return {
    accept: '*/*',
    'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8',
    audiocodeccapability:
      '{"AAC-LC":{"isSupported":true,"Profile":[{"container":"audio/mp4","supported":true},{"container":"audio/webm","supported":false},{"container":"audio/ogg","supported":false}]},"HE-AAC v1":{"isSupported":true,"Profile":[{"container":"audio/mp4","supported":true},{"container":"audio/webm","supported":false},{"container":"audio/ogg","supported":false}]},"HE-AAC v2":{"isSupported":true,"Profile":[{"container":"audio/mp4","supported":true},{"container":"audio/webm","supported":false},{"container":"audio/ogg","supported":false}]}}',
    authorization: `Bearer ${token}`,
    'cache-control': 'no-cache',
    'client-id': '5eb393ee95fab7468a79d189',
    'client-type': 'WEB',
    'client-version': '201',
    'content-type': contentType || 'application/json',
    devicememory: '8192',
    devicestreamingtechnology:
      '{"dash":{"isSupported":true,"formats":["mp4","m4a"],"codecs":["avc1","aac"]},"hls":{"isSupported":false,"formats":[],"codecs":[]}}',
    devicetype: 'desktop',
    drmcapability:
      '{"aesSupport":"yes","fairPlayDrmSupport":"no","playreadyDrmSupport":"no","widevineDRMSupport":"yes"}',
    frameratecapability: '{"videoQuality":"720p (HD)"}',
    networktype: '4g',
    origin: 'https://www.pw.live',
    pragma: 'no-cache',
    priority: 'u=1, i',
    randomid: '511b10b6-5a6e-4045-a22a-76c781d003bb',
    referer: 'https://www.pw.live/',
    screenresolution: '1470 x 956',
    'user-agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
    videocodeccapability:
      '{"Hevc":{"isSupported":"true","Profile":[{"name":"Main"},{"name":"Main 10"},{"name":"Main 12"},{"name":"Main 4:2:2 10"},{"name":"Main 4:2:2 12"},{"name":"Main 4:4:4"},{"name":"Main 4:4:4 10"},{"name":"Main 4:4:4 12"},{"name":"Main 4:4:4 16 Intra"}]},"AV1":{"isSupported":"true","Profile":[{"name":"Main"},{"name":"High"},{"name":"Professional"}]}}',
    'x-sdk-version': '0.0.20',
  };
}

function sanitizeProxySubpath(rawPath) {
  const cleaned = String(rawPath || '').replace(/^\/+/, '');
  if (!cleaned) return null;
  if (cleaned.includes('..') || cleaned.includes('\\') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function resolvePenPencilTargetUrl(requestUrl, explicitSubpath = '') {
  const incomingUrl = new URL(requestUrl, 'http://localhost:3000');
  let subpath = explicitSubpath;

  if (!subpath) {
    const marker = '/api-penpencil/';
    const idx = incomingUrl.pathname.indexOf(marker);
    if (idx !== -1) {
      subpath = incomingUrl.pathname.slice(idx + marker.length);
    } else if (incomingUrl.pathname.startsWith('/api/penpencil-proxy')) {
      subpath = incomingUrl.searchParams.get('path') || 'v1/videos/video-url-details';
      incomingUrl.searchParams.delete('path');
    }
  }

  const safeSubpath = sanitizeProxySubpath(subpath);
  if (!safeSubpath) return null;

  const targetUrl = new URL(`${PENPENCIL_BASE_URL}/${safeSubpath}`);
  if (targetUrl.origin !== PENPENCIL_BASE_URL) return null;
  targetUrl.search = incomingUrl.search;
  return targetUrl;
}

export async function handlePenPencilProxy(request, env = {}, explicitSubpath = '') {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const incomingUrl = new URL(request.url, 'http://localhost:3000');
  const rawMarker = '/api-penpencil/';
  const markerIdx = incomingUrl.pathname.indexOf(rawMarker);
  const derivedSubpath =
    explicitSubpath ||
    (markerIdx !== -1 ? incomingUrl.pathname.slice(markerIdx + rawMarker.length) : '');
  const normalizedSubpath = String(derivedSubpath || '').replace(/^\/+|\/+$/g, '').toLowerCase();

  // Route: /api-penpencil/token -> proxies pw-auth-worker /random (JSON array of random Bearer JWTs)
  if (normalizedSubpath === 'token') {
    try {
      const workerBase = String(env?.AUTH_WORKER_URL || DEFAULT_AUTH_WORKER_URL).replace(/\/+$/, '');
      const headers = {
        accept: 'application/json',
        'cache-control': 'no-cache',
        pragma: 'no-cache',
      };
      if (env?.AUTH_WORKER_API_KEY) {
        headers['x-api-key'] = String(env.AUTH_WORKER_API_KEY).trim();
      }
      const tokenRes = await fetch(`${workerBase}/random`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(8000),
      });
      const bodyText = await tokenRes.text();
      return new Response(bodyText, {
        status: tokenRes.status,
        headers: {
          'Content-Type': tokenRes.headers.get('content-type') || 'application/json;charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          ...CORS_HEADERS,
        },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({
          success: false,
          error: String(err?.message || 'Failed to fetch random tokens'),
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

  const targetUrl = resolvePenPencilTargetUrl(request.url, explicitSubpath);
  if (!targetUrl) {
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Invalid or missing PenPencil API endpoint path after /api-penpencil/',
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

  try {
    const envToken =
      env && typeof env.PENPENCIL_TOKEN === 'string' ? env.PENPENCIL_TOKEN.trim() : '';
    const candidateTokens = [];
    if (envToken) {
      candidateTokens.push(envToken);
    } else {
      const poolTokens = await fetchRandomBearerTokens(env);
      for (let i = poolTokens.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [poolTokens[i], poolTokens[j]] = [poolTokens[j], poolTokens[i]];
      }
      for (const t of poolTokens) {
        if (!candidateTokens.includes(t)) candidateTokens.push(t);
      }
      if (!candidateTokens.includes(DEFAULT_PENPENCIL_TOKEN)) {
        candidateTokens.push(DEFAULT_PENPENCIL_TOKEN);
      }
    }

    const method = (request.method || 'GET').toUpperCase();
    const requestContentType = request.headers.get('content-type');
    const requestBody = method !== 'GET' && method !== 'HEAD' ? await request.arrayBuffer() : null;

    let upstreamRes = null;
    let bodyText = '';
    for (let i = 0; i < Math.min(candidateTokens.length, 3); i++) {
      const fetchOptions = {
        method,
        headers: buildPenPencilHeaders(candidateTokens[i], requestContentType),
        signal: AbortSignal.timeout(20000),
      };
      if (requestBody !== null) {
        fetchOptions.body = requestBody.slice(0);
      }
      upstreamRes = await fetch(targetUrl.toString(), fetchOptions);
      bodyText = await upstreamRes.text();
      if (upstreamRes.status !== 401) break;
    }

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
        error: String(err?.message || 'Failed to reach PenPencil API'),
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

// Cloudflare Pages Functions handler (/api-penpencil/*)
export async function onRequest(context) {
  const pathParam = context?.params?.path;
  const subpath = Array.isArray(pathParam) ? pathParam.join('/') : String(pathParam || '');
  return handlePenPencilProxy(context.request, context.env, subpath);
}

// Standalone Cloudflare Worker handler
export default {
  async fetch(request, env) {
    return handlePenPencilProxy(request, env);
  },
};
