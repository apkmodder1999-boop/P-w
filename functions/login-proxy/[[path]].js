const LOGIN_API_BASE_URL = 'https://pwlogin.nexttoppers.qzz.io';
const DEFAULT_AUTH_WORKER_URL = 'https://pw-auth-worker.learn-topper.workers.dev';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': 'x-pw-token-saved',
};

function sanitizeProxySubpath(rawPath) {
  const cleaned = String(rawPath || '').replace(/^\/+/, '');
  if (!cleaned) return null;
  if (cleaned.includes('..') || cleaned.includes('\\') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function resolveLoginTargetUrl(requestUrl, explicitSubpath = '') {
  const incomingUrl = new URL(requestUrl, 'http://localhost:3000');
  let subpath = explicitSubpath;

  if (!subpath) {
    const marker = '/login-proxy/';
    const idx = incomingUrl.pathname.indexOf(marker);
    if (idx !== -1) {
      subpath = incomingUrl.pathname.slice(idx + marker.length);
    }
  }

  const safeSubpath = sanitizeProxySubpath(subpath);
  if (!safeSubpath) return null;

  const targetUrl = new URL(`${LOGIN_API_BASE_URL}/${safeSubpath}`);
  if (targetUrl.origin !== LOGIN_API_BASE_URL) return null;
  targetUrl.search = incomingUrl.search;
  return targetUrl;
}

async function autoSaveVerifyToken(bodyText, env = {}) {
  try {
    const parsed = JSON.parse(bodyText);
    const rawData = parsed?.raw?.data || parsed?.data || {};
    const hasAccess = Boolean(parsed?.token || parsed?.access_token || rawData?.access_token || rawData?.token);
    const hasRefresh = Boolean(parsed?.refreshToken || parsed?.refresh_token || rawData?.refresh_token || rawData?.refreshToken);
    if (!hasAccess || !hasRefresh) return false;

    const workerBase = String(env?.AUTH_WORKER_URL || DEFAULT_AUTH_WORKER_URL).replace(/\/+$/, '');
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (env?.AUTH_WORKER_API_KEY) {
      headers['x-api-key'] = String(env.AUTH_WORKER_API_KEY).trim();
    }

    const saveRes = await fetch(`${workerBase}/save`, {
      method: 'POST',
      headers,
      body: bodyText,
      signal: AbortSignal.timeout(6000),
    });
    if (!saveRes.ok) return false;
    const saveJson = await saveRes.json().catch(() => null);
    return Boolean(saveJson?.saved === true);
  } catch {
    return false;
  }
}

export async function handleLoginProxy(request, explicitSubpath = '', env = {}) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const targetUrl = resolveLoginTargetUrl(request.url, explicitSubpath);
  if (!targetUrl) {
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Invalid or missing endpoint path after /login-proxy/',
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
    const method = (request.method || 'GET').toUpperCase();
    // Do NOT pass `cache: 'no-store'` — unsupported in Cloudflare Workers runtime
    const fetchOptions = {
      method,
      headers: {
        accept: 'application/json, text/plain, */*',
        'content-type': request.headers.get('content-type') || 'application/json',
        'cache-control': 'no-cache',
        pragma: 'no-cache',
      },
      signal: AbortSignal.timeout(20000),
    };

    if (method !== 'GET' && method !== 'HEAD') {
      fetchOptions.body = await request.arrayBuffer();
    }

    const upstreamRes = await fetch(targetUrl.toString(), fetchOptions);
    const bodyText = await upstreamRes.text();

    const responseHeaders = {
      'Content-Type': upstreamRes.headers.get('content-type') || 'application/json;charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      ...CORS_HEADERS,
    };

    if (upstreamRes.ok && /\/api\/verify$/i.test(targetUrl.pathname)) {
      const saved = await autoSaveVerifyToken(bodyText, env);
      responseHeaders['x-pw-token-saved'] = saved ? 'true' : 'false';
    }

    return new Response(bodyText, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: String(err?.message || 'Failed to reach Login API'),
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

// Cloudflare Pages Functions handler (/login-proxy/*)
export async function onRequest(context) {
  const pathParam = context?.params?.path;
  const subpath = Array.isArray(pathParam) ? pathParam.join('/') : String(pathParam || '');
  return handleLoginProxy(context.request, subpath, context.env);
}

// Standalone Cloudflare Worker handler
export default {
  async fetch(request, env) {
    return handleLoginProxy(request, '', env);
  },
};
