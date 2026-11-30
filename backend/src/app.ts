import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { searchRoutes } from './routes/search.routes.js';
import { logError } from './utils/redact.js';

export async function buildApp() {
  const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });
  const corsOrigin = env.frontendOrigins.includes('*') ? '*' : env.frontendOrigins;
  await app.register(cors, { origin: corsOrigin });
  await app.register(rateLimit, { max: 20, timeWindow: '1 minute' });
  app.get('/api/health', async () => ({ status: 'ok' }));
  await app.register(searchRoutes);
  app.setErrorHandler((error, request, reply) => {
    logError(request.log, error, { requestId: request.id, route: request.url });
    const details = error && typeof error === 'object' ? error as { statusCode?: number; message?: string } : {};
    const status = details.statusCode && details.statusCode >= 400 && details.statusCode < 600 ? details.statusCode : 500;
    const message = status === 429 ? 'Too many searches, try again shortly.' : status === 400 ? details.message ?? 'Invalid request.' : 'Something went wrong. Please try again.';
    reply.code(status).send({ error: { message } });
  });
  return app;
}
