import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { isLocalOrigin, localAccess } from './local-access.js';
import { initDatabases, closeDatabases } from './db.js';
import { apiRouter } from './api-router.js';
import { isRequestTooLarge, useJsonRequestBodies } from './request-json.js';

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);

app.use(localAccess);
app.use(cors({ origin: (origin, done) => done(null, origin !== undefined && isLocalOrigin(origin)) }));
useJsonRequestBodies(app);

app.use('/api', apiRouter());

// ---- Error handler ----
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  void _next;
  console.error('[Error]', err.message);
  res.status(isRequestTooLarge(err) ? 413 : 500).json({ error: err.message });
});

// ---- Start ----
async function main() {
  try {
    await initDatabases();
    const server = createServer(app);
    server.on('error', (error: NodeJS.ErrnoException) => {
      console.error(error.message); closeDatabases(); process.exit(1);
    });
    server.once('listening', () => {
      const address = server.address();
      if (address && typeof address !== 'string') {
        console.log(`\n  ⚔  D&D 5e API server running on http://localhost:${address.port}\n`);
      }
    });
    server.listen(PORT, '127.0.0.1');
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

// ---- Graceful shutdown ----
const shutdown = () => {
  console.log('\n[Server] Shutting down...');
  closeDatabases();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main();
