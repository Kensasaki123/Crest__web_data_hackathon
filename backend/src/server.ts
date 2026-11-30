import mongoose from 'mongoose';
import { buildApp } from './app.js';
import { env } from './config/env.js';
import { logError } from './utils/redact.js';

const app = await buildApp();
try {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 3000 });
  app.log.info('MongoDB connected');
} catch (error) {
  logError(app.log, error, { action: 'mongo_connect' });
  app.log.warn('MongoDB unavailable; searches will bypass the cache until it reconnects');
}
await app.listen({ port: env.port, host: '0.0.0.0' });
