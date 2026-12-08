import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from './server/db/client.ts';
import { importDatasetIfEmpty } from './server/db/importer.ts';
import { createV1Router } from './server/routes/v1.ts';

export async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Initialize database & ensure initial CSV dataset is imported
  const db = getDb();
  const report = importDatasetIfEmpty(db, false);
  console.log(
    `[DB] Ready (${report.citiesImported} cities, ${report.businessesImported} businesses, ${report.postsImported} posts, ${report.mentionsImported} mentions)`
  );

  // Security headers & body parsing
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Versioned REST API
  app.use('/api/v1', createV1Router());

  // 404 handler for unknown API routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Structured JSON error middleware (handles malformed JSON payloads and uncaught route errors)
  app.use((err: unknown, req: Request, res: Response, next: (err?: unknown) => void) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (req.path.startsWith('/api')) {
      const msg =
        status === 400
          ? 'Invalid JSON request payload.'
          : 'An unexpected server error occurred.';
      res.status(status).json({ error: msg });
      return;
    }
    next(err);
  });

  const isTestEnv =
    process.env.NODE_TEST_CONTEXT !== undefined || process.argv.some((a) => a.includes('test'));
  const isProd = process.env.NODE_ENV === 'production';
  if (!isTestEnv) {
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        const indexFile = path.join(distDir, 'index.html');
        if (fs.existsSync(indexFile)) {
          res.sendFile(indexFile);
        } else {
          res.status(500).send('Production build missing. Run npm run build first.');
        }
      });
    }
  }

  return app;
}

// Start HTTP server unless imported by test runner
const isTestEnv = process.env.NODE_TEST_CONTEXT !== undefined || process.argv.some((a) => a.includes('test'));
if (!isTestEnv) {
  const port = Number(process.env.PORT || 3000);
  createServer()
    .then((app) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`[Server] Tamil Nadu Gazetteer running on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
