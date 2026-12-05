import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { env, REPO_ROOT } from './env';
import { errorHandler, HttpError } from './lib/errors';
import { readSession, type SessionUser } from './auth/session';
import { registerRoutes } from './routes';

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

/** Routes reachable without a session. */
const PUBLIC_PREFIXES = ['/api/health', '/api/auth/login', '/api/auth/me', '/api/setup/', '/api/print/'];
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'billing-app';

export async function buildApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? !env.isTest,
    trustProxy: '127.0.0.1',
    bodyLimit: 5 * 1024 * 1024,
  });

  app.setErrorHandler(errorHandler);

  await app.register(cookie, { secret: env.SESSION_SECRET });
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 1024 * 1024, files: 1 } });

  app.decorateRequest('user', null);

  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/')) return;
    // CSRF: every mutating API request must carry X-Requested-With: billing-app (with SameSite=Strict cookies).
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers[CSRF_HEADER] !== CSRF_VALUE) {
      throw new HttpError(403, 'Missing X-Requested-With header');
    }
    req.user = await readSession(req);
    const isPublic = PUBLIC_PREFIXES.some((p) => req.url === p || req.url.startsWith(p));
    if (!isPublic && !req.user) throw new HttpError(401, 'Please log in');
  });

  await registerRoutes(app);

  // Production: serve the built frontend from Fastify (single origin).
  const webDist = path.join(REPO_ROOT, 'apps/web/dist');
  if (env.isProd && fs.existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.status(404).send({ error: 'Not found' });
      return reply.sendFile('index.html');
    });
  }

  return app;
}
