import Fastify from 'fastify';
import { z } from 'zod';
import { ZenCache } from './cache.js';

const PORT = parseInt(process.env.PORT || '8080', 10);
const MAX_SIZE = parseInt(process.env.MAX_SIZE || '1000', 10);
const DEFAULT_TTL_MS = parseInt(process.env.DEFAULT_TTL_MS || '0', 10);
const SWEEP_MS = parseInt(process.env.SWEEP_MS || '1000', 10);
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

const app = Fastify({ logger: { level: LOG_LEVEL } });
const cache = ZenCache.create({ maxSize: MAX_SIZE, defaultTtlMs: DEFAULT_TTL_MS, sweepIntervalMs: SWEEP_MS });

const setBody = z.object({
  key: z.string().min(1),
  value: z.any(),
  ttlMs: z.number().int().nonnegative().optional(),
});

app.get('/health', async () => ({ ok: true }));

app.post('/cache', async (req, reply) => {
  const parsed = setBody.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: 'BAD_REQUEST', details: parsed.error.flatten() });
  const { key, value, ttlMs } = parsed.data;
  cache.set(key, value, ttlMs);
  return reply.code(201).send({ ok: true });
});

app.get('/cache/:key', async (req, reply) => {
  const { key } = req.params as { key: string };
  const v = cache.get(key);
  if (v === undefined) return reply.code(404).send({ error: 'NOT_FOUND' });
  return { key, value: v };
});

app.delete('/cache/:key', async (req, reply) => {
  const { key } = req.params as { key: string };
  const ok = cache.delete(key);
  return { ok };
});

app.get('/cache', async (req) => {
  const prefix = (req.query as any)?.prefix as string | undefined;
  return { keys: cache.keys(prefix) };
});

app.get('/stats', async () => cache.stats());

app.addHook('onClose', async () => cache.stop());

app.listen({ port: PORT, host: '0.0.0.0' })
  .then(() => app.log.info({ PORT, MAX_SIZE, DEFAULT_TTL_MS, SWEEP_MS }, 'zencache up'))
  .catch((err) => {
    app.log.error(err, 'failed to start');
    process.exit(1);
  });