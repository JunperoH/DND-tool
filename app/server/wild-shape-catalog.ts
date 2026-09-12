import type { Database } from 'sql.js';
import { queryAll, queryOne } from './db.js';
import { wildShapeFormSchema } from '../shared/wild-shape-forms.js';

export function getWildShapeForms(db: Database) {
  return queryAll(db, 'SELECT form_json FROM wild_shape_forms ORDER BY id')
    .map(row => wildShapeFormSchema.parse(JSON.parse(String(row.form_json))));
}

export function getWildShapeForm(db: Database, id: string) {
  const row = queryOne(db, 'SELECT form_json FROM wild_shape_forms WHERE id = ?', [id]);
  return row ? wildShapeFormSchema.parse(JSON.parse(String(row.form_json))) : null;
}
