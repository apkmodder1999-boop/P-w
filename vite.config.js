import { defineConfig } from 'vite';
import { handlePenPencilProxy } from './functions/api-penpencil/[[path]].js';
import { handleDeltaGetPdfProxy } from './functions/api/get-pdf.js';
import { handleLoginProxy } from './functions/login-proxy/[[path]].js';
import { handleResolveStreamProxy } from './functions/api/resolve-stream.js';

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

    try {
      const fullUrl = new URL(req.url, 'http://localhost:3000').toString();
      const webReq = new Request(fullUrl, { method: (req.method || 'GET').toUpperCase() });
      const webRes = await handleResolveStreamProxy(webReq);

      const resHeaders = {};
      webRes.headers.forEach((v, k) => {
        resHeaders[k] = v;
      });
      res.writeHead(webRes.status, resHeaders);
      res.end(await webRes.text());
      return;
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
