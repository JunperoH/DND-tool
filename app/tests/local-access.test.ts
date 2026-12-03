import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import { once } from 'node:events';
import { request } from 'node:http';
import { isLocalOrigin, localAccess } from '../server/local-access.js';

const app = express();
app.use(localAccess);
app.use(cors({ origin: (origin, done) => done(null, !!origin && isLocalOrigin(origin)) }));
let writes = 0;
app.post('/write', (_req, res) => { writes++; res.json({ ok: true }); });
const server = app.listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  assert.equal(address.address, '127.0.0.1');
  const url = `http://127.0.0.1:${address.port}/write`;
  for (const origin of ['https://untrusted.example', 'null', 'http://localhost.attacker.example', 'http://user@localhost']) {
    assert.equal((await fetch(url, { method: 'POST', headers: { Origin: origin } })).status, 403);
    assert.equal((await fetch(url, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' } })).status, 403);
  }
  const badHostStatus = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(url, { method: 'POST', headers: { Host: 'untrusted.example' } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.end();
  });
  assert.equal(badHostStatus, 403);
  assert.equal(writes, 0, 'rejected origins and Host headers never reach mutation routes');
  for (const origin of ['http://127.0.0.1:5173', 'http://localhost:5192']) {
    const res = await fetch(url, { method: 'POST', headers: { Origin: origin } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), origin);
  }
  assert.equal((await fetch(url, { method: 'POST' })).status, 200, 'local scripts remain supported');
  assert.equal(writes, 3);
  console.log('PASS local access: loopback binding, rejected cross-origin writes and preflights, Host validation and allowed loopback origins');
} finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
