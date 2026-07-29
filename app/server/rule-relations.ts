import type { Database } from 'sql.js';
import { queryAll } from './db.js';

export function attachRuleRelations(
  db: Database,
  entity: Record<string, unknown>,
  ownerType: string,
): Record<string, unknown> {
  const ownerId = String(entity.id);
  const choices = queryAll(db, `
    SELECT * FROM feature_choices
    WHERE owner_type = ? AND owner_id = ?
    ORDER BY level, id
  `, [ownerType, ownerId]);

  for (const choice of choices) {
    choice.options = queryAll(db, `
      SELECT * FROM feature_choice_options
      WHERE choice_id = ?
      ORDER BY sort_order, option_id
    `, [choice.id]);
  }

  entity.choices = choices;
  entity.grants = queryAll(db, `
    SELECT * FROM feature_grants
    WHERE owner_type = ? AND owner_id = ?
    ORDER BY level, id
  `, [ownerType, ownerId]);
  entity.effects = queryAll(db, `
    SELECT * FROM rule_effects
    WHERE owner_type = ? AND owner_id = ?
    ORDER BY level, priority DESC, id
  `, [ownerType, ownerId]);
  return entity;
}

export function attachRuleRelationsToAll(
  db: Database,
  entities: Record<string, unknown>[],
  ownerType: string,
): Record<string, unknown>[] {
  return entities.map((entity) => attachRuleRelations(db, entity, ownerType));
}
