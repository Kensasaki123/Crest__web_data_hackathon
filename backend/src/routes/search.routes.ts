import type { FastifyInstance } from 'fastify';
import { searchController } from '../controllers/search.controller.js';

export async function searchRoutes(app: FastifyInstance) {
  app.get('/api/search', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        required: ['keyword', 'window'],
        properties: { keyword: { type: 'string', minLength: 1, maxLength: 100 }, window: { type: 'string', enum: ['24h', '1w', '1m'] }, refresh: { type: 'boolean' } },
      },
    },
    preValidation: async (request) => {
      const query = request.query as { keyword?: string };
      if (typeof query.keyword === 'string') query.keyword = query.keyword.trim().replace(/\s+/g, ' ');
      if (typeof query.keyword === 'string' && /[\u0000-\u001f\u007f]/.test(query.keyword)) throw Object.assign(new Error('Keyword cannot contain control characters.'), { statusCode: 400 });
    },
  }, searchController);
}
