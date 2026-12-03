import express from 'express';
import { createServer as createViteServer } from 'vite';

async function startServer() {
  const app = express();
  app.use(express.json());

  // Server-side proxy for stream APIs (url1 and url2) to bypass browser CORS
  app.get('/api/resolve-stream', async (req, res) => {
    try {
      const { batchId, subjectId, childId, lectureId, scheduleId, api } = req.query;
      const targetId = childId || lectureId || scheduleId;
      const cleanBatch = String(batchId || '');
      const cleanSubject = String(subjectId || '');
      const cleanId = String(targetId || '');

      const isApi2 = api === 'url2' || api === '2';
      const targetUrl = isApi2
        ? `https://apipw.cc.cd/url2/stream?batchId=${encodeURIComponent(cleanBatch)}&subjectId=${encodeURIComponent(cleanSubject)}&scheduleId=${encodeURIComponent(cleanId)}`
        : `https://apipw.cc.cd/url1/stream?batchId=${encodeURIComponent(cleanBatch)}&subjectId=${encodeURIComponent(cleanSubject)}&childId=${encodeURIComponent(cleanId)}`;
      
      const upstream = await fetch(targetUrl, {
        headers: { Accept: 'application/json, text/plain, */*' },
      });
      const text = await upstream.text();
      try {
        const json = JSON.parse(text);
        return res.json(json);
      } catch {
        return res.send(text);
      }
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to resolve stream' });
    }
  });

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  app.listen(3000, '0.0.0.0', () => {
    console.log('Server running on http://0.0.0.0:3000');
  });
}

startServer();
