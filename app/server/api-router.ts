import { Router } from 'express';
import races from './routes/races.js';
import classes from './routes/classes.js';
import spells from './routes/spells.js';
import equipment from './routes/equipment.js';
import backgrounds from './routes/backgrounds.js';
import feats from './routes/feats.js';
import skills from './routes/skills.js';
import characters from './routes/characters.js';
import ruleChoices from './routes/rule-choices.js';
import rules from './routes/rules.js';

export function apiRouter() {
  const api = Router();
  api.use('/races', races);
  api.use('/classes', classes);
  api.use('/spells', spells);
  api.use('/equipment', equipment);
  api.use('/backgrounds', backgrounds);
  api.use('/feats', feats);
  api.use('/skills', skills);
  api.use('/characters', characters);
  api.use('/rule-choices', ruleChoices);
  api.use('/rules', rules);
  api.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
  return api;
}
