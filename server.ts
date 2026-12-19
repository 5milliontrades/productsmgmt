import express from 'express';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { mediaRouter } from './server/mediaRoutes.ts';
import { exportRouter } from './server/exportRoutes.ts';
import { backupRouter } from './server/backupRoutes.ts';
import { publicRouter } from './server/publicRoutes.ts';
import { swaggerRouter } from './server/swaggerSpec.ts';
import { erpRouter } from './server/erpRoutes.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Lightweight sliding-window rate limiter per IP for API protection
const rateHits = new Map<string, { count: number; resetAt: number }>();
function rateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const entry = rateHits.get(ip);
  if (!entry || entry.resetAt < now) {
    rateHits.set(ip, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > 240) {
    res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Security headers compatible with Google Sign-In popup & AI Studio iframe
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.use(rateLimiter);
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // Live build version endpoint for instant in-app PWA update detection
  app.get('/api/v1/app-version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const versionFile = path.resolve(process.cwd(), 'dist', 'version.json');
    if (fs.existsSync(versionFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
        res.json(parsed);
        return;
      } catch {
        // fall through to runtime fallback
      }
    }
    res.json({
      version: isProduction ? 'prod' : 'dev',
      builtAt: new Date().toISOString(),
    });
  });

  // Mount versioned REST API routes
  app.use('/api/v1', publicRouter);
  app.use('/api/v1', mediaRouter);
  app.use('/api/v1', exportRouter);
  app.use('/api/v1', backupRouter);
  app.use('/api/v1', erpRouter);
  app.use('/api', swaggerRouter);

  // Sanitized API error handler
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('API route error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  if (!isProduction) {
    const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr,
        ws: enableHmr ? undefined : false,
        watch: enableHmr ? {} : null,
      },
      appType: 'spa',
    });

    if (!enableHmr) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed) {
            next();
            return;
          }
          const patched = transformed.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR disabled in preview: WebSocket connection skipped */',
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return; /* HMR disabled in preview */',
            );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === 'sw.js' || base === 'registerSW.js' || base === 'version.json' || base === 'index.html') {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pietra Atelier server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
