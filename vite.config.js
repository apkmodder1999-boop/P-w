import { defineConfig } from 'vite';
import { handlePenPencilProxy } from './functions/api-penpencil/[[path]].js';
import { handleDeltaGetPdfProxy } from './functions/api/get-pdf.js';
import { handleLoginProxy } from './functions/login-proxy/[[path]].js';

const API_WORKERS = [
  'https://api.lrnt-api2.workers.dev',
  'https://api.lrnt-api3.workers.dev',
  'https://api.lrnt-api1.workers.dev',
];

async function readNodeRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function streamResolverProxyPlugin() {
  const handler = async (req, res, next) => {
    if (
      req.url &&
      (req.url.startsWith('/api-penpencil/') ||
        req.url === '/api-penpencil' ||
        req.url.startsWith('/api/penpencil-proxy'))
    ) {
      try {
        const method = (req.method || 'GET').toUpperCase();
        const fullUrl = new URL(req.url, 'http://localhost:3000').toString();
        const headers = new Headers();
        for (const [key, val] of Object.entries(req.headers || {})) {
          if (val !== undefined) {
            headers.set(key, Array.isArray(val) ? val.join(', ') : String(val));
          }
        }
        const requestInit = { method, headers };
        if (method !== 'GET' && method !== 'HEAD') {
          requestInit.body = await readNodeRequestBody(req);
        }
        const webReq = new Request(fullUrl, requestInit);
        const webRes = await handlePenPencilProxy(webReq, process.env);

        const resHeaders = {};
        webRes.headers.forEach((v, k) => {
          resHeaders[k] = v;
        });
        res.writeHead(webRes.status, resHeaders);
        res.end(await webRes.text());
        return;
      } catch (err) {
        res.writeHead(502, {
          'Content-Type': 'application/json;charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(JSON.stringify({ success: false, error: err.message }));
        return;
      }
    }

    if (req.url && req.url.startsWith('/api/get-pdf')) {
      try {
        const fullUrl = new URL(req.url, 'http://localhost:3000').toString();
        const webReq = new Request(fullUrl, { method: (req.method || 'GET').toUpperCase() });
        const webRes = await handleDeltaGetPdfProxy(webReq);

        const resHeaders = {};
        webRes.headers.forEach((v, k) => {
          resHeaders[k] = v;
        });
        res.writeHead(webRes.status, resHeaders);
        res.end(await webRes.text());
        return;
      } catch (err) {
        res.writeHead(502, {
          'Content-Type': 'application/json;charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(JSON.stringify({ success: false, error: err.message }));
        return;
      }
    }

    if (req.url && (req.url.startsWith('/login-proxy/') || req.url === '/login-proxy')) {
      try {
        const method = (req.method || 'GET').toUpperCase();
        const fullUrl = new URL(req.url, 'http://localhost:3000').toString();
        const headers = new Headers();
        for (const [key, val] of Object.entries(req.headers || {})) {
          if (val !== undefined) {
            headers.set(key, Array.isArray(val) ? val.join(', ') : String(val));
          }
        }
        const requestInit = { method, headers };
        if (method !== 'GET' && method !== 'HEAD') {
          requestInit.body = await readNodeRequestBody(req);
        }
        const webReq = new Request(fullUrl, requestInit);
        const webRes = await handleLoginProxy(webReq, '', process.env);

        const resHeaders = {};
        webRes.headers.forEach((v, k) => {
          resHeaders[k] = v;
        });
        res.writeHead(webRes.status, resHeaders);
        res.end(await webRes.text());
        return;
      } catch (err) {
        res.writeHead(502, {
          'Content-Type': 'application/json;charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(JSON.stringify({ success: false, error: err.message }));
        return;
      }
    }

    if (!req.url || !req.url.startsWith('/api/resolve-stream')) {
      return next();
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      });
      res.end();
      return;
    }

    try {
      const parsedUrl = new URL(req.url, 'http://localhost:3000');
      const apiVer = parsedUrl.searchParams.get('api') === 'url1' ? 'url1' : 'url2';
      parsedUrl.searchParams.delete('api');

      // Ensure both scheduleId and childId are present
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
            res.writeHead(200, {
              'Content-Type': 'application/json;charset=utf-8',
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'no-cache, no-store, must-revalidate',
            });
            res.end(rawText);
            return;
          }
          lastErr = new Error(`HTTP ${upstreamRes.status} (invalid/promo video): ${rawText.slice(0, 120)}`);
        } catch (e) {
          lastErr = e;
        }
      }

      res.writeHead(502, {
        'Content-Type': 'application/json;charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(
        JSON.stringify({
          success: false,
          error: String(lastErr?.message || 'Upstream workers unavailable'),
        }),
      );
    } catch (err) {
      res.writeHead(500, {
        'Content-Type': 'application/json;charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
  };

  return {
    name: 'stream-resolver-proxy',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  plugins: [streamResolverProxyPlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    hmr: false,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
});
