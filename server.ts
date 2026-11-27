import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { getDb } from './server/db.ts';
import { attachAuth, securityHeaders } from './server/security.ts';
import { createApiRouter } from './server/routes.ts';

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const db = getDb();

app.use(securityHeaders);
app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));
app.use(attachAuth(db));

// API routes
app.use('/api', createApiRouter(db));

// Clean URL routes matching vercel.json
app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});
app.get('/login', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(PUBLIC_DIR, 'login.html'));
});
app.get('/register', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(PUBLIC_DIR, 'register.html'));
});
app.get('/app', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(PUBLIC_DIR, 'app.html'));
});
app.get('/findwell-project.zip', (_req, res, next) => {
  const zipPath = '/tmp/findwell-project.zip';
  if (!fs.existsSync(zipPath)) {
    next();
    return;
  }
  res.download(zipPath, 'findwell-project.zip');
});

// Static assets from public/
app.use(
  express.static(PUBLIC_DIR, {
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}media${path.sep}`) || filePath.includes(`${path.sep}img${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      } else if (filePath.endsWith('.css') || filePath.endsWith('.js') || filePath.endsWith('.svg')) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      } else if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }),
);

// 404 fallback
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.', fields: {} } });
    return;
  }
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

// Structured JSON error handler
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled server error:', err instanceof Error ? err.message : err);
  if (res.headersSent) return;
  if (req.path.startsWith('/api/')) {
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.', fields: {} } });
    return;
  }
  res.status(500).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Findwell server running on http://0.0.0.0:${PORT}`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  const forceTimer = setTimeout(() => {
    try {
      db.close();
    } catch {
      // ignore close errors during forced exit
    }
    process.exit(1);
  }, 5000);
  forceTimer.unref();

  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
