import type { Database } from 'sql.js';
import { getDnd5eDb, queryAll, queryOne } from './db.js';
import {
  CHARACTER_DATA_VERSION,
  CHARACTER_EXPORT_FORMAT,
  CHARACTER_MAIN_FIELDS,
  CHARACTER_RELATION_FIELDS,
  type CharacterExportDocument,
  type CharacterPatchDocument,
  type CharacterRecord,
} from '../shared/character-document.js';
import type { CharacterAction } from '../shared/character-action.js';
import { reconcileFeatureResources } from '../shared/character-resources.js';
import { isExpansionRuleSource } from '../src/lib/source-labels.js';
import {
  applyCharacterRuntimeAction,
  characterLifeStatus,
  reconcileHitDicePools,
  type HitDicePools,
  CharacterRuntimeError,
  type CharacterResourceState,
  type CharacterRuntimeAction,
  type CharacterRuntimeState,
} from '../shared/character-runtime.js';

export { CHARACTER_DATA_VERSION, CHARACTER_EXPORT_FORMAT };
export type CharacterPayload = CharacterPatchDocument;

function insertRelations(db: Database, characterId: number, payload: CharacterPayload) {
  const classes = payload._classes;
  if (classes) {
    for (const cls of classes) {
      db.run(`
        INSERT INTO character_classes (
          character_id, class_id, subclass_id, level,
          hit_die_rolls, spellcasting_ability
        ) VALUES (?, ?, ?, ?, ?, ?)
      `, [
        characterId, cls.class_id, cls.subclass_id ?? null, cls.level ?? 1,
        cls.hit_die_rolls ?? null, cls.spellcasting_ability ?? null,
      ]);
    }
  }

  const levelChoices = payload._level_choices;
  if (levelChoices) {
    for (const choice of levelChoices) {
      db.run(`
        INSERT INTO character_level_choices (
          character_id, class_id, level, choice_type,
          ability_scores_json, feat_id, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, choice.class_id, choice.level, choice.choice_type,
        choice.ability_scores_json ?? null, choice.feat_id ?? null,
        choice.notes ?? null,
      ]);
    }
  }

  const spells = payload._spells;
  if (spells) {
    for (const spell of spells) {
      db.run(`
        INSERT INTO character_spells (
          character_id, spell_id, is_prepared, is_always_prepared,
          casting_origin, spellcasting_source, grant_owner_type, grant_owner_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, spell.spell_id, spell.is_prepared ?? 0,
        spell.is_always_prepared ?? 0,
        spell.casting_origin ?? null, spell.spellcasting_source ?? null,
        spell.grant_owner_type ?? null, spell.grant_owner_id ?? null,
      ]);
    }
  }

  const inventory = payload._inventory;
  if (inventory) {
    for (const item of inventory) {
      db.run(`
        INSERT INTO character_inventory (
          character_id, equipment_id, custom_name, quantity,
          is_equipped, notes, custom_weight
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, item.equipment_id ?? null, item.custom_name ?? null,
        item.quantity ?? 1, item.is_equipped ?? 0, item.notes ?? null, item.custom_weight ?? null,
      ]);
    }
  }

  const features = payload._features;
  if (features) {
    for (const feature of features) {
      db.run(`
        INSERT INTO character_features (
          character_id, feature_id, name, description,
          source_type, is_custom, level_gained
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, feature.feature_id ?? null, feature.name ?? '',
        feature.description ?? null, feature.source_type ?? null,
        feature.is_custom ?? 0, feature.level_gained ?? null,
      ]);
    }
  }

  const ruleChoices = payload._rule_choices;
  if (ruleChoices) {
    for (const choice of ruleChoices) {
      db.run(`
        INSERT INTO character_rule_choices (
          character_id, choice_id, option_type, option_id,
          owner_type, owner_id, class_id, level, name, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, choice.choice_id, choice.option_type, choice.option_id,
        choice.owner_type ?? null, choice.owner_id ?? null,
        choice.class_id ?? null, choice.level ?? 0, choice.name ?? null,
        choice.metadata_json ?? null,
      ]);
    }
  }
}

function replaceRelations(db: Database, characterId: number, payload: CharacterPayload) {
  let hasRelations = false;
  for (const [field, table] of CHARACTER_RELATION_FIELDS) {
    if (!Object.hasOwn(payload, field)) continue;
    hasRelations = true;
    db.run(`DELETE FROM ${table} WHERE character_id = ?`, [characterId]);
  }
  if (hasRelations) insertRelations(db, characterId, payload);
}

export function createCharacterRecord(
  db: Database,
  payload: CharacterPayload,
): number {
  const now = new Date().toISOString();
  const defaults: CharacterPayload = {
    name: '未命名角色',
    rule_version: 'phb2014',
    level: 1,
    ability_scores_json: '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}',
    gold: 0,
    silver: 0,
    copper: 0,
    temp_hp: 0,
    death_save_successes: 0,
    death_save_failures: 0,
    life_status: characterLifeStatus(payload.current_hp ?? payload.max_hp ?? 0, payload.death_save_failures ?? 0),
    hit_dice_used: 0,
    pact_slots_used: 0,
    feature_resources_json: '{}',
    data_version: CHARACTER_DATA_VERSION,
  };
  const values = CHARACTER_MAIN_FIELDS.map(
    (field) => payload[field] ?? defaults[field] ?? null,
  );

  db.run('BEGIN');
  try {
    db.run(`
      INSERT INTO characters (${CHARACTER_MAIN_FIELDS.join(', ')}, created_at, updated_at)
      VALUES (${CHARACTER_MAIN_FIELDS.map(() => '?').join(', ')}, ?, ?)
    `, [...values, now, now]);
    const id = Number(queryOne(db, 'SELECT last_insert_rowid() AS id')?.id);
    insertRelations(db, id, payload);
    persistConstructionResources(db, id);
    db.run('COMMIT');
    return id;
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

export class CharacterActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CharacterActionError';
  }
}

export class CharacterConflictError extends Error {}

function armorSlot(equipmentId: unknown): string | null {
  if (!equipmentId || !getDnd5eDb()) return null;
  const rule = queryOne(getDnd5eDb(), 'SELECT category, subcategory FROM equipment WHERE id = ?', [equipmentId]);
  if (!rule || rule.category !== 'armor') return null;
  return equipmentId === 'shield' || rule.subcategory === 'shield' ? 'shield' : 'armor';
}

export function normalizeArmor(db: Database, characterId: number) {
  const occupied = new Map<string, number>();
  for (const item of queryAll(db, 'SELECT id, equipment_id FROM character_inventory WHERE character_id = ? AND is_equipped = 1 ORDER BY id', [characterId])) {
    const slot = armorSlot(item.equipment_id);
    if (!slot) continue;
    const previous = occupied.get(slot);
    if (previous) db.run('UPDATE character_inventory SET is_equipped = 0 WHERE id = ? AND character_id = ?', [previous, characterId]);
    occupied.set(slot, Number(item.id));
  }
}

function persistConstructionResources(db: Database, characterId: number) {
  normalizeArmor(db, characterId);
  const character = loadCharacterRecord(db, characterId, false);
  if (!character) return;
  db.run('UPDATE characters SET hit_dice_used = ?, hit_dice_pools_json = ?, feature_resources_json = ? WHERE id = ?', [
    character.hit_dice_used, character.hit_dice_pools_json ?? null, character.feature_resources_json, characterId,
  ]);
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try {
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function runtimeAction(action: CharacterAction): action is CharacterRuntimeAction {
  return [
    'takeDamage', 'heal', 'gainTempHp', 'recordDeathSave', 'resetDeathSaves',
    'spendSpellSlot', 'spendHitDie', 'useFeatureResource', 'shortRest', 'longRest',
    'stabilize', 'revive', 'clearTempHp',
    'returnSpellSlot', 'returnFeatureResource',
    'allocateHitDice',
  ].includes(action.type);
}

function runtimeStateFromRecord(character: CharacterRecord): CharacterRuntimeState {
  const snapshot = parseJson<{
    spellSlots?: number[];
    pactSlots?: number;
  }>(character.computed_snapshot_json, {});
  const spellSlotsTotal = parseJson<number[]>(
    character.spell_slots_total_json,
    snapshot.spellSlots ?? [],
  );
  const spellSlotsUsed = parseJson<number[]>(character.spell_slots_used_json, []);
  while (spellSlotsUsed.length < spellSlotsTotal.length) spellSlotsUsed.push(0);
  const maxHp = Math.max(0, character.max_hp ?? 0);
  const abilities = parseJson<Record<string, number>>(character.ability_scores_json, {});
  return {
    maxHp,
    currentHp: Math.min(maxHp, Math.max(0, character.current_hp ?? maxHp)),
    lifeStatus: character.life_status,
    tempHp: Math.max(0, character.temp_hp ?? 0),
    deathSaveSuccesses: Math.max(0, character.death_save_successes ?? 0),
    deathSaveFailures: Math.max(0, character.death_save_failures ?? 0),
    hitDiceTotal: Math.max(1, character.level),
    hitDiceUsed: Math.max(0, character.hit_dice_used ?? 0),
    hitDicePools: parseJson<HitDicePools | undefined>(character.hit_dice_pools_json, undefined),
    constitutionModifier: Math.floor(((abilities.con ?? 10) - 10) / 2),
    spellSlotsTotal,
    spellSlotsUsed,
    pactSlotsTotal: Math.max(0, snapshot.pactSlots ?? 0),
    pactSlotsUsed: Math.max(0, character.pact_slots_used ?? 0),
    featureResources: parseJson<Record<string, CharacterResourceState>>(
      character.feature_resources_json,
      {},
    ),
  };
}

function persistRuntimeState(db: Database, id: number, state: CharacterRuntimeState) {
  db.run(`
    UPDATE characters SET
      current_hp = ?, temp_hp = ?, death_save_successes = ?, death_save_failures = ?, life_status = ?,
      hit_dice_used = ?, spell_slots_used_json = ?, pact_slots_used = ?,
      feature_resources_json = ?, hit_dice_pools_json = ?, updated_at = ?
    WHERE id = ?
  `, [
    state.currentHp, state.tempHp, state.deathSaveSuccesses, state.deathSaveFailures, state.lifeStatus ?? 'alive',
    state.hitDiceUsed, JSON.stringify(state.spellSlotsUsed), state.pactSlotsUsed,
    JSON.stringify(state.featureResources), state.hitDicePools ? JSON.stringify(state.hitDicePools) : null, new Date().toISOString(), id,
  ]);
}

function requireInventoryItem(db: Database, characterId: number, itemId: number) {
  const item = queryOne(
    db,
    'SELECT * FROM character_inventory WHERE id = ? AND character_id = ?',
    [itemId, characterId],
  );
  if (!item) throw new CharacterActionError('Inventory item not found');
  return item;
}

function applyNonRuntimeAction(
  db: Database,
  character: CharacterRecord,
  action: Exclude<CharacterAction, CharacterRuntimeAction>,
) {
  switch (action.type) {
    case 'configureResource': {
      const resources = parseJson<Record<string, CharacterResourceState>>(
        character.feature_resources_json,
        {},
      );
      const existing = resources[action.resourceId];
      if (existing?.sourceId || action.resourceId.startsWith('rule:')) throw new CharacterActionError('Automatic resources follow their class rules');
      resources[action.resourceId] = {
        name: action.name,
        max: action.max,
        used: Math.min(existing?.used ?? 0, action.max),
        reset: action.reset,
      };
      db.run('UPDATE characters SET feature_resources_json = ?, updated_at = ? WHERE id = ?', [
        JSON.stringify(resources), new Date().toISOString(), character.id,
      ]);
      return;
    }
    case 'removeResource': {
      const resources = parseJson<Record<string, CharacterResourceState>>(
        character.feature_resources_json,
        {},
      );
      if (resources[action.resourceId]?.sourceId) throw new CharacterActionError('Automatic resources follow their class rules');
      delete resources[action.resourceId];
      db.run('UPDATE characters SET feature_resources_json = ?, updated_at = ? WHERE id = ?', [
        JSON.stringify(resources), new Date().toISOString(), character.id,
      ]);
      return;
    }
    case 'adjustCurrency': {
      const amount = action.gold * 100 + action.silver * 10 + action.copper;
      const balance = character.gold * 100 + character.silver * 10 + character.copper;
      const total = balance + (action.direction === 'income' ? amount : -amount);
      if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(balance) || !Number.isSafeInteger(total)) throw new CharacterActionError('Invalid currency amount');
      if (total < 0) throw new CharacterActionError('Insufficient currency');
      db.run('UPDATE characters SET gold = ?, silver = ?, copper = ?, updated_at = ? WHERE id = ?', [
        Math.floor(total / 100), Math.floor(total % 100 / 10), total % 10, new Date().toISOString(), character.id,
      ]);
      return;
    }
    case 'setCurrency':
      if (!Number.isSafeInteger(action.gold * 100 + action.silver * 10 + action.copper)) throw new CharacterActionError('Invalid currency amount');
      db.run(`
        UPDATE characters SET gold = ?, silver = ?, copper = ?, updated_at = ? WHERE id = ?
      `, [action.gold, action.silver, action.copper, new Date().toISOString(), character.id]);
      return;
    case 'addInventory':
      if (action.equipmentId) {
        const equipment = queryOne(getDnd5eDb(), 'SELECT source FROM equipment WHERE id = ?', [action.equipmentId]);
        if (!equipment) throw new CharacterActionError('Equipment not found');
        const settings = parseJson<{ enabledExpansionSources?: string[] }>(character.input_json, {});
        if (isExpansionRuleSource(String(equipment.source)) && !settings.enabledExpansionSources?.includes(String(equipment.source))) throw new CharacterActionError('Equipment source is not enabled');
      }
      db.run(`
        INSERT INTO character_inventory (
          character_id, equipment_id, custom_name, quantity, is_equipped, notes, custom_weight
        ) VALUES (?, ?, ?, ?, 0, ?, ?)
      `, [
        character.id, action.equipmentId ?? null, action.customName ?? null,
        action.quantity, action.notes ?? null, action.customWeight ?? null,
      ]);
      return;
    case 'updateInventory': {
      const item = requireInventoryItem(db, character.id, action.itemId);
      const assignments: string[] = [];
      const values: unknown[] = [];
      if (action.customName !== undefined) {
        if (!action.customName && !item.equipment_id) throw new CharacterActionError('A custom item needs a name');
        assignments.push('custom_name = ?'); values.push(action.customName);
      }
      if (action.customWeight !== undefined) {
        assignments.push('custom_weight = ?'); values.push(action.customWeight);
      }
      if (action.quantity !== undefined) {
        assignments.push('quantity = ?');
        values.push(action.quantity);
      }
      if (action.isEquipped !== undefined) {
        const slot = action.isEquipped ? armorSlot(item.equipment_id) : null;
        if (slot) {
          for (const other of character.inventory) {
            if (other.id !== action.itemId && other.is_equipped && armorSlot(other.equipment_id) === slot) {
              db.run('UPDATE character_inventory SET is_equipped = 0 WHERE id = ? AND character_id = ?', [other.id, character.id]);
            }
          }
        }
        assignments.push('is_equipped = ?');
        values.push(action.isEquipped ? 1 : 0);
      }
      if (action.notes !== undefined) {
        assignments.push('notes = ?');
        values.push(action.notes);
      }
      if (assignments.length === 0) throw new CharacterActionError('No inventory changes supplied');
      values.push(action.itemId, character.id);
      db.run(`
        UPDATE character_inventory SET ${assignments.join(', ')}
        WHERE id = ? AND character_id = ?
      `, values);
      return;
    }
    case 'removeInventory':
      requireInventoryItem(db, character.id, action.itemId);
      db.run('DELETE FROM character_inventory WHERE id = ? AND character_id = ?', [
        action.itemId, character.id,
      ]);
      return;
    case 'setOverride': {
      if (action.key !== 'initiative' && action.value < 0) {
        throw new CharacterActionError(`${action.key} cannot be negative`);
      }
      if (action.key === 'maxHp' && action.value < 1) {
        throw new CharacterActionError('maxHp must be at least 1');
      }
      const overrides = parseJson<Record<string, number>>(character.custom_overrides_json, {});
      overrides[action.key] = action.value;
      if (action.key === 'maxHp') {
        db.run(`
          UPDATE characters SET custom_overrides_json = ?, max_hp = ?,
            current_hp = MIN(COALESCE(current_hp, ?), ?), updated_at = ? WHERE id = ?
        `, [
          JSON.stringify(overrides), action.value, action.value, action.value,
          new Date().toISOString(), character.id,
        ]);
      } else {
        db.run('UPDATE characters SET custom_overrides_json = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(overrides), new Date().toISOString(), character.id,
        ]);
      }
      return;
    }
    case 'resetOverride': {
      if (action.key === 'proficiencyBonus') db.run('UPDATE characters SET custom_proficiency_bonus = NULL WHERE id = ?', [character.id]);
      const overrides = parseJson<Record<string, number>>(character.custom_overrides_json, {});
      delete overrides[action.key];
      if (action.key === 'maxHp') {
        const snapshot = parseJson<{ maxHp?: number }>(character.computed_snapshot_json, {});
        if (!snapshot.maxHp || snapshot.maxHp < 1) {
          throw new CharacterActionError('Computed max HP is unavailable');
        }
        db.run(`
          UPDATE characters SET custom_overrides_json = ?, max_hp = ?,
            current_hp = MIN(COALESCE(current_hp, ?), ?), updated_at = ? WHERE id = ?
        `, [
          JSON.stringify(overrides), snapshot.maxHp, snapshot.maxHp, snapshot.maxHp,
          new Date().toISOString(), character.id,
        ]);
      } else {
        db.run('UPDATE characters SET custom_overrides_json = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(overrides), new Date().toISOString(), character.id,
        ]);
      }
    }
  }
}

export function applyCharacterAction(
  db: Database,
  characterId: number,
  action: CharacterAction,
) {
  db.run('BEGIN');
  try {
    const character = loadCharacterRecord(db, characterId, false);
    if (!character) throw new CharacterActionError('Character not found');
    if (runtimeAction(action)) {
      const state = applyCharacterRuntimeAction(runtimeStateFromRecord(character), action);
      persistRuntimeState(db, characterId, state);
    } else {
      applyNonRuntimeAction(db, character, action);
    }
    db.run('UPDATE characters SET revision = revision + 1, updated_at = ? WHERE id = ?', [new Date().toISOString(), characterId]);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    if (error instanceof CharacterActionError) throw error;
    if (error instanceof CharacterRuntimeError) {
      throw new CharacterActionError(error.message);
    }
    throw new CharacterActionError(error instanceof Error ? error.message : 'Character action failed');
  }
}

export function updateCharacterRecord(
  db: Database,
  characterId: number,
  payload: CharacterPayload,
  expected: { revision?: number; buildRevision?: number } = {},
) {
  const assignments: string[] = [];
  const values: unknown[] = [];
  for (const field of CHARACTER_MAIN_FIELDS) {
    if (Object.hasOwn(payload, field)) {
      assignments.push(`${field} = ?`);
      values.push(payload[field] ?? null);
    }
  }

  db.run('BEGIN');
  try {
    const current = queryOne(db, 'SELECT revision, build_revision FROM characters WHERE id = ?', [characterId]);
    if ((expected.revision !== undefined && expected.revision !== current?.revision)
      || (expected.buildRevision !== undefined && expected.buildRevision !== current?.build_revision)) {
      throw new CharacterConflictError('Character changed; reload or merge before saving');
    }
    if (assignments.length > 0) {
      assignments.push('updated_at = ?');
      values.push(new Date().toISOString(), characterId);
      db.run(
        `UPDATE characters SET ${assignments.join(', ')} WHERE id = ?`,
        values,
      );
    }
    replaceRelations(db, characterId, payload);
    persistConstructionResources(db, characterId);
    const buildChanged = ['input_json', '_classes', '_level_choices', '_rule_choices', '_features', '_spells', 'ability_scores_json', 'custom_ability_scores_json', 'race_id', 'subrace_id', 'class_id', 'subclass_id', 'background_id', 'level'].some((field) => Object.hasOwn(payload, field));
    db.run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + ? WHERE id = ?', [buildChanged ? 1 : 0, characterId]);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

export function loadCharacterRecord(
  db: Database,
  characterId: number,
  enrich = true,
): CharacterRecord | null {
  const row = queryOne(db, 'SELECT * FROM characters WHERE id = ?', [characterId]);
  if (!row) return null;
  const character = row as unknown as CharacterRecord;

  character.classes = queryAll(
    db,
    'SELECT * FROM character_classes WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['classes'];
  character.levelChoices = queryAll(
    db,
    `SELECT * FROM character_level_choices
     WHERE character_id = ? ORDER BY level, id`,
    [characterId],
  ) as unknown as CharacterRecord['levelChoices'];
  character.features = queryAll(
    db,
    `SELECT * FROM character_features
     WHERE character_id = ? ORDER BY level_gained, id`,
    [characterId],
  ) as unknown as CharacterRecord['features'];
  character.ruleChoices = queryAll(
    db,
    `SELECT * FROM character_rule_choices
     WHERE character_id = ? ORDER BY level, choice_id, id`,
    [characterId],
  ) as unknown as CharacterRecord['ruleChoices'];
  character.spells = queryAll(
    db,
    'SELECT * FROM character_spells WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['spells'];
  character.inventory = queryAll(
    db,
    'SELECT * FROM character_inventory WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['inventory'];

  const abilities = parseJson<Record<string, number>>(character.ability_scores_json, {});
  character.feature_resources_json = JSON.stringify(reconcileFeatureResources(
    character.classes, character.features.flatMap((feature) => feature.feature_id && !feature.is_custom ? [feature.feature_id] : []),
    Math.floor(((abilities.cha ?? 10) - 10) / 2),
    parseJson<Record<string, CharacterResourceState>>(character.feature_resources_json, {}),
  ));

  const ruleDb = getDnd5eDb();
  if (ruleDb) {
    const diceClasses = character.classes.flatMap((cls) => {
      const data = queryOne(ruleDb, 'SELECT hit_die FROM classes WHERE id = ?', [cls.class_id]);
      if (!data) return [];
      cls.hit_die = Number(data.hit_die);
      return [{ id: cls.class_id, level: cls.level, hitDie: cls.hit_die }];
    });
    if (diceClasses.length === character.classes.length && diceClasses.length) {
      const previous = parseJson<HitDicePools | null>(character.hit_dice_pools_json, null);
      const pools = reconcileHitDicePools(diceClasses, previous, character.hit_dice_used);
      if (previous) {
        const unassigned = Math.max(0, character.hit_dice_used - Object.values(previous).reduce((sum, pool) => sum + pool.used, 0));
        character.hit_dice_used = Math.min(character.level, unassigned + Object.values(pools).reduce((sum, pool) => sum + pool.used, 0));
      }
      character.hit_dice_pools_json = JSON.stringify(pools);
    }
  }
  if (!enrich) return character;
  if (character.race_id) {
    const race = queryOne(ruleDb, 'SELECT name_en, name_zh FROM races WHERE id = ?', [character.race_id]);
    if (race) {
      character.race_name_en = String(race.name_en ?? '');
      character.race_name_zh = race.name_zh ? String(race.name_zh) : null;
    }
  }
  if (character.subrace_id) {
    const subrace = queryOne(ruleDb, 'SELECT name_en, name_zh FROM subraces WHERE id = ?', [character.subrace_id]);
    if (subrace) {
      character.subrace_name_en = String(subrace.name_en ?? '');
      character.subrace_name_zh = subrace.name_zh ? String(subrace.name_zh) : null;
    }
  }
  if (character.background_id) {
    const background = queryOne(ruleDb, 'SELECT name_en, name_zh FROM backgrounds WHERE id = ?', [character.background_id]);
    if (background) {
      character.background_name_en = String(background.name_en ?? '');
      character.background_name_zh = background.name_zh ? String(background.name_zh) : null;
    }
  }
  for (const cls of character.classes) {
    const classRule = queryOne(ruleDb, 'SELECT name_en, name_zh FROM classes WHERE id = ?', [cls.class_id]);
    if (classRule) {
      cls.class_name_en = String(classRule.name_en ?? '');
      cls.class_name_zh = classRule.name_zh ? String(classRule.name_zh) : null;
    }
    if (cls.subclass_id) {
      const subclassRule = queryOne(ruleDb, 'SELECT name_en, name_zh FROM subclasses WHERE id = ?', [cls.subclass_id]);
      if (subclassRule) {
        cls.subclass_name_en = String(subclassRule.name_en ?? '');
        cls.subclass_name_zh = subclassRule.name_zh ? String(subclassRule.name_zh) : null;
      }
    }
  }
  for (const feature of character.features) {
    if (!feature.feature_id || feature.is_custom === 1) continue;
    const rule = queryOne(ruleDb, `
      SELECT name_en, name_zh, description_en, description_zh
      FROM class_features WHERE id = ?
      UNION ALL
      SELECT name_en, name_zh, description_en, description_zh
      FROM feats WHERE id = ?
      LIMIT 1
    `, [feature.feature_id, feature.feature_id]);
    if (rule) Object.assign(feature, rule);
  }
  for (const spell of character.spells) {
    const rule = queryOne(ruleDb, `
      SELECT name_en, name_zh, level, school_id, casting_time, range,
             components, material, duration, concentration, ritual, desc_zh, desc_en
      FROM spells WHERE id = ?
    `, [spell.spell_id]);
    if (rule) Object.assign(spell, rule);
  }
  for (const item of character.inventory) {
    if (!item.equipment_id) continue;
    const rule = queryOne(ruleDb, `
      SELECT name_en, name_zh, category, subcategory, weight, cost_cp,
             damage_dice, damage_type_id, properties_json, armor_class,
             weapon_range_json, dex_bonus_max, stealth_disadvantage, str_minimum
      FROM equipment WHERE id = ?
    `, [item.equipment_id]);
    if (rule) Object.assign(item, rule);
  }
  return character;
}

export function toPortablePayload(character: CharacterRecord): CharacterPayload {
  const payload = Object.fromEntries(
    CHARACTER_MAIN_FIELDS
      .filter((field) => Object.hasOwn(character, field))
      .map((field) => [field, character[field]]),
  ) as CharacterPayload;
  payload._classes = character.classes.map((row) => ({
    class_id: row.class_id,
    subclass_id: row.subclass_id,
    level: row.level,
    hit_die_rolls: row.hit_die_rolls,
    spellcasting_ability: row.spellcasting_ability,
  }));
  payload._level_choices = character.levelChoices.map((row) => ({
    class_id: row.class_id,
    level: row.level,
    choice_type: row.choice_type,
    ability_scores_json: row.ability_scores_json,
    feat_id: row.feat_id,
    notes: row.notes,
  }));
  payload._features = character.features.map((row) => ({
    feature_id: row.feature_id,
    name: row.name,
    description: row.description,
    source_type: row.source_type,
    is_custom: row.is_custom,
    level_gained: row.level_gained,
  }));
  payload._rule_choices = character.ruleChoices.map((row) => ({
    choice_id: row.choice_id,
    option_type: row.option_type,
    option_id: row.option_id,
    owner_type: row.owner_type,
    owner_id: row.owner_id,
    class_id: row.class_id,
    level: row.level,
    name: row.name,
    metadata_json: row.metadata_json,
  }));
  payload._spells = character.spells.map((row) => ({
    spell_id: row.spell_id,
    is_prepared: row.is_prepared,
    is_always_prepared: row.is_always_prepared,
    casting_origin: row.casting_origin,
    spellcasting_source: row.spellcasting_source,
    grant_owner_type: row.grant_owner_type,
    grant_owner_id: row.grant_owner_id,
  }));
  payload._inventory = character.inventory.map((row) => ({
    equipment_id: row.equipment_id,
    custom_name: row.custom_name,
    custom_weight: row.custom_weight,
    quantity: row.quantity,
    is_equipped: row.is_equipped,
    notes: row.notes,
  }));
  return payload;
}

export function makeExportDocument(character: CharacterRecord): CharacterExportDocument {
  return {
    format: CHARACTER_EXPORT_FORMAT,
    version: CHARACTER_DATA_VERSION,
    exportedAt: new Date().toISOString(),
    character: toPortablePayload(character),
  };
}
