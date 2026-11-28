import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCombatState } from '../shared/combat.js';
import { polymorphStateSchema } from '../shared/polymorph-state.js';
import { surgeSheepForm } from '../shared/polymorph-form.js';

const scratch = mkdtempSync(join(tmpdir(), 'equipment-consistency-'));
process.env.CHARACTERS_DB_PATH = join(scratch, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { createCharacterRecord, loadCharacterRecord, applyCharacterAction, normalizeArmor } = await import('../server/character-store.js');
const { getWildShapeForm } = await import('../server/wild-shape-catalog.js');
try {
  const { charactersDb: db, dnd5eDb: rules } = await initDatabases();
  const id = createCharacterRecord(db, { name: 'Equipment consistency', max_hp: 20, current_hp: 20, _inventory: [
    { equipment_id: 'plate-armor', quantity: 1, is_equipped: 1 },
    { equipment_id: 'enhanced:shield:3', quantity: 1, is_equipped: 1 },
    { equipment_id: 'longsword', quantity: 1, is_equipped: 1, custom_name: 'Keepsake', notes: 'Keep these notes', item_details_json: '{"charges":{"current":2,"max":3}}' },
    { equipment_id: 'dagger', quantity: 1, is_equipped: 0 },
  ] }, rules);
  const read = () => loadCharacterRecord(db, id)!;
  const [armor, oldShield, sword, spare] = read().inventory;
  applyCharacterAction(db, id, { type: 'updateInventory', itemId: sword.id!, equipmentId: 'enhanced:shield:1' });
  let items = read().inventory;
  assert.equal(items.find(i => i.id === armor.id)!.is_equipped, 1, 'changing a shield preserves armor');
  assert.equal(items.find(i => i.id === oldShield.id)!.is_equipped, 0);
  const changed = items.find(i => i.id === sword.id)!;
  for (const field of ['instance_id', 'custom_name', 'notes', 'item_details_json'] as const) assert.equal(changed[field], sword[field], field);
  applyCharacterAction(db, id, { type: 'updateInventory', itemId: spare.id!, equipmentId: 'shield' });
  items = read().inventory;
  assert.equal(items.find(i => i.id === spare.id)!.is_equipped, 0, 'editing an unequipped item does not equip it');
  assert.equal(items.find(i => i.id === sword.id)!.is_equipped, 1);
  const combat = readCombatState(read().combat_state_json);
  combat.classState.polymorph = polymorphStateSchema.parse({ id: crypto.randomUUID(), sourceId: crypto.randomUUID(), form: surgeSheepForm(getWildShapeForm(rules, 'goat')!), currentHp: 3, hitDiceUsed: 0, remainingSeconds: 3600 });
  db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), id]);
  applyCharacterAction(db, id, { type: 'updateInventory', itemId: sword.id!, equipmentId: 'enhanced:shield:1', notes: 'Updated while transformed' });
  assert.equal(read().inventory.find(i => i.id === sword.id)!.notes, 'Updated while transformed');
  const before = JSON.stringify(loadCharacterRecord(db, id, false));
  assert.throws(() => applyCharacterAction(db, id, { type: 'updateInventory', itemId: sword.id!, equipmentId: 'plate-armor' }), /Polymorph/);
  assert.equal(JSON.stringify(loadCharacterRecord(db, id, false)), before, 'rejected type changes roll back');
  db.run('UPDATE character_inventory SET quantity=0 WHERE id=?', [sword.id!]);
  normalizeArmor(db, id);
  assert.equal(read().inventory.find(i => i.id === sword.id)!.is_equipped, 0, 'zero quantity legacy items cannot occupy a slot');
  console.log('PASS equipment consistency: armor/shield slots, unequipped edits, identity/notes/charges, transformed edits and rollback');
} finally { closeDatabases(); rmSync(scratch, { recursive: true, force: true }); }
