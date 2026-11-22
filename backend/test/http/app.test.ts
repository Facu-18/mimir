import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../support/test-app.js';

describe('app', () => {
  it('reports health when the database answers', async () => {
    const res = await request(createTestApp()).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('reports a degraded status when the database is down', async () => {
    const app = createTestApp({
      checkDatabase: async () => {
        throw new Error('connection refused');
      },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', database: 'down' });
  });

  it('answers unknown routes with a 404 error body', async () => {
    const res = await request(createTestApp()).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('answers malformed JSON with a 400 error body', async () => {
    const router = express.Router();
    router.post('/', (_req, res) => {
      res.status(204).end();
    });
    const app = createTestApp({ modules: [{ path: '/echo', router }] });

    const res = await request(app).post('/api/echo').set('Content-Type', 'application/json').send('{"broken"');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('hides unexpected errors behind a generic 500 body', async () => {
    const router = express.Router();
    router.get('/', () => {
      throw new Error('secret internal detail');
    });
    const app = createTestApp({ modules: [{ path: '/boom', router }] });

    const res = await request(app).get('/api/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' } });
  });
});
