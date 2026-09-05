import express from 'express';
import cors from 'cors';
import { initDatabases, closeDatabases } from './db.js';
import racesRouter from './routes/races.js';
import classesRouter from './routes/classes.js';
import spellsRouter from './routes/spells.js';
import equipmentRouter from './routes/equipment.js';
import backgroundsRouter from './routes/backgrounds.js';
import featsRouter from './routes/feats.js';
import skillsRouter from './routes/skills.js';
import charactersRouter from './routes/characters.js';
import ruleChoicesRouter from './routes/rule-choices.js';
import rulesRouter from './routes/rules.js';

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---- API Routes ----
app.use('/api/races', racesRouter);
app.use('/api/classes', classesRouter);
app.use('/api/spells', spellsRouter);
app.use('/api/equipment', equipmentRouter);
app.use('/api/backgrounds', backgroundsRouter);
app.use('/api/feats', featsRouter);
app.use('/api/skills', skillsRouter);
app.use('/api/characters', charactersRouter);
app.use('/api/rule-choices', ruleChoicesRouter);
app.use('/api/rules', rulesRouter);

// ---- Health check ----
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ---- Error handler ----
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  void _next;
  console.error('[Error]', err.message);
  res.status(500).json({ error: err.message });
});

// ---- Start ----
async function main() {
  try {
    await initDatabases();
    app.listen(PORT, () => {
      console.log(`\n  ⚔  D&D 5e API server running on http://localhost:${PORT}\n`);
    });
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
