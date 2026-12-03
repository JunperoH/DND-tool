import express from 'express';
import type { Application } from 'express';

export const MAX_CHARACTER_DOCUMENT_BYTES = 32 * 1024 * 1024;
export const CHARACTER_DOCUMENT_TOO_LARGE = 'Character documents must be 32 MiB or smaller.';

export function useJsonRequestBodies(app: Application) {
  const characterDocument = express.json({limit: MAX_CHARACTER_DOCUMENT_BYTES});
  app.post('/api/characters/import', characterDocument);
  app.put('/api/characters/:id', characterDocument);
  app.use(express.json({limit: '2mb'}));
}

export function isRequestTooLarge(error: Error) {
  return 'type' in error && error.type === 'entity.too.large';
}
