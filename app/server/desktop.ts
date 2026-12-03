import express from 'express';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { z } from 'zod';
import { apiRouter } from './api-router.js';
import { initDatabases, closeDatabases } from './db.js';
import { dispatchDesktopCall } from './desktop-transport.js';
import { desktopRouter } from './desktop-routes.js';
import { actionDice, actionHighlight } from './action-dice.js';
import { isRequestTooLarge, useJsonRequestBodies } from './request-json.js';

const requestSchema = z.object({
  id: z.number().int().nonnegative(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE']),
  path: z.string().startsWith('/api/').max(8192).refine(path => !/[\r\n]/.test(path)),
  body: z.unknown().optional(),
  revision: z.number().int().positive().optional(),
  buildRevision: z.number().int().positive().optional(),
});

async function write(value: unknown) {
  if (!process.stdout.write(`${JSON.stringify(value)}\n`)) await once(process.stdout, 'drain');
}

async function main() {
  console.log = console.error;
  const app = express();
  app.locals.tabletopResults = true;
  app.disable('x-powered-by');
  useJsonRequestBodies(app);
  app.use('/api/desktop', desktopRouter);
  app.use('/api', apiRouter());
  app.use((_req, res) => { res.status(404).json({ error: 'Route not found' }); });
  app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) { next(err); return; }
    res.status(isRequestTooLarge(err) ? 413 : 500).json({ error: err.message });
  });

  await initDatabases();
  try {
    await write({ ready: true });
    const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
    for await (const line of lines) {
      let id: number | null = null;
      try {
        const input: unknown = JSON.parse(line);
        const call = requestSchema.parse(input);
        id = call.id;
        const roll = { dice: [] };
        const response = await actionDice.run(roll, () => dispatchDesktopCall(app, call));
        if (response.status < 300) {
          const rollHighlight = actionHighlight(roll);
          await write({ id, ...response, dice: roll.dice.length ? roll.dice : undefined, rollHighlight });
        } else {
          await write({ id, ...response });
        }
      } catch (error) {
        await write({ id, status: 400, body: { error: error instanceof Error ? error.message : String(error) } });
      }
    }
  } finally {
    closeDatabases();
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
