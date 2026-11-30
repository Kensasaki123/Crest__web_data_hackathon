import type { FastifyReply, FastifyRequest } from 'fastify';
import { search } from '../services/search.service.js';
import type { Window } from '../types/api.js';

interface SearchQuery { keyword: string; window: Window; refresh?: boolean }
export async function searchController(request: FastifyRequest<{ Querystring: SearchQuery }>, reply: FastifyReply) {
  const keyword = request.query.keyword.trim().replace(/\s+/g, ' ');
  const response = await search(keyword, request.query.window, request.log, request.query.refresh ?? false);
  return reply.code(200).send(response);
}
