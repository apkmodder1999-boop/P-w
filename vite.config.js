import { defineConfig } from 'vite';

const API_WORKERS = [
  'https://api.lrnt-api2.workers.dev',
  'https://api.lrnt-api3.workers.dev',
  'https://api.lrnt-api1.workers.dev',
];

function streamResolverProxyPlugin() {
  const handler = async (req, res, next) => {
    if (req.url && req.url.startsWith('/api/penpencil-proxy')) {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': '*',
        });
        res.end();
        return;
      }

      try {
        const parsedUrl = new URL(req.url, 'http://localhost:3000');
        const targetQuery = parsedUrl.searchParams.get('path') || 'v1/videos/video-url-details';
        parsedUrl.searchParams.delete('path');
        const searchStr = parsedUrl.searchParams.toString();
        const targetPenpencilUrl = `https://api.penpencil.co/${targetQuery}${searchStr ? '?' + searchStr : ''}`;

        const bearerToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJkYXRhIjp7Il9pZCI6IjY2MzIwMTE1Njg4Y2MwMTg0MDFmMWU0ZiIsImNvdW50cnlHcm91cCI6IklOIiwib3JnYW5pemF0aW9uIjp7Il9pZCI6IjVlYjM5M2VlOTVmYWI3NDY4YTc5ZDE4OSJ9LCJyb2xlcyI6WyI1YjI3YmQ5NjU4NDJmOTUwYTc3OGM2ZWYiXSwidHlwZSI6IlVTRVIiLCJ1c2VybmFtZSI6Ijk1ODA3NjAxNjcifSwiZXhwIjoxNzk4NjkxMjA4LjIwNywiaWF0IjoxNzk4MDg2NDA4LCJqdGkiOiJpQW5GZm1mMlQyVzRKYnlLVnBGdTlnXzY2MzIwMTE1Njg4Y2MwMTg0MDFmMWU0ZiJ9.0-p_F098dLZVVacnTI3lMIW8Wq0_yLb4MGBZzoYPJjs";

        const upstreamRes = await fetch(targetPenpencilUrl, {
          method: req.method || 'GET',
          headers: {
            'accept': '*/*',
            'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8',
            'audiocodeccapability': '{"AAC-LC":{"isSupported":true,"Profile":[{"container":"audio/mp4","supported":true},{"container":"audio/webm","supported":false},{"container":"audio/ogg","supported":false}]},"HE-AAC v1":{"isSupported":true,"Profile":[{"container":"audio/mp4","supported":true},{"container":"audio/webm","supported":false},{"container":"audio/ogg","supported":false}]},"HE-AAC v2":{"isSupported":true,"Profile":[{"container":"audio/mp4","supported":true},{"container":"audio/webm","supported":false},{"container":"audio/ogg","supported":false}]}}',
            'authorization': `Bearer ${bearerToken}`,
            'cache-control': 'no-cache',
            'client-id': '5eb393ee95fab7468a79d189',
            'client-type': 'WEB',
            'client-version': '201',
            'content-type': 'application/json',
            'devicememory': '8192',
            'devicestreamingtechnology': '{"dash":{"isSupported":true,"formats":["mp4","m4a"],"codecs":["avc1","aac"]},"hls":{"isSupported":false,"formats":[],"codecs":[]}}',
            'devicetype': 'desktop',
            'drmcapability': '{"aesSupport":"yes","fairPlayDrmSupport":"no","playreadyDrmSupport":"no","widevineDRMSupport":"yes"}',
            'frameratecapability': '{"videoQuality":"720p (HD)"}',
            'networktype': '4g',
            'origin': 'https://www.pw.live',
            'pragma': 'no-cache',
            'priority': 'u=1, i',
            'randomid': '511b10b6-5a6e-4045-a22a-76c781d003bb',
            'referer': 'https://www.pw.live/',
            'screenresolution': '1470 x 956',
            'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
            'videocodeccapability': '{"Hevc":{"isSupported":"true","Profile":[{"name":"Main"},{"name":"Main 10"},{"name":"Main 12"},{"name":"Main 4:2:2 10"},{"name":"Main 4:2:2 12"},{"name":"Main 4:4:4"},{"name":"Main 4:4:4 10"},{"name":"Main 4:4:4 12"},{"name":"Main 4:4:4 16 Intra"}]},"AV1":{"isSupported":"true","Profile":[{"name":"Main"},{"name":"High"},{"name":"Professional"}]}}',
            'x-sdk-version': '0.0.20'
          },
          signal: AbortSignal.timeout(20000),
        });

        const rawText = await upstreamRes.text();
        res.writeHead(upstreamRes.status, {
          'Content-Type': upstreamRes.headers.get('content-type') || 'application/json;charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        });
        res.end(rawText);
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
