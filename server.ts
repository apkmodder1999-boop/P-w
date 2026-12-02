import express from 'express';
import { createServer as createViteServer } from 'vite';

async function startServer() {
  const app = express();
  app.use(express.json());

  // Server-side proxy for sign URL API to bypass browser CORS
  app.get('/api/resolve-stream', async (req, res) => {
    try {
      const { batchId, subjectId, childId, lectureId } = req.query;
      const targetId = childId || lectureId;
      const targetUrl = `https://apipw.cc.cd/url1?batchId=${encodeURIComponent(batchId || '')}&subjectId=${encodeURIComponent(subjectId || '')}&childId=${encodeURIComponent(targetId || '')}`;
      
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
