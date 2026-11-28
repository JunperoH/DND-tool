import { wearsHeavyArmor, rageDamageBonus } from '../shared/combat-character.js';
import { buildRollActions } from '../shared/combat-rolls.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { resolveClassCombat, type ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE } from '../shared/wild-shape-forms.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { SpellData, EquipmentData } from '../src/engine/types.js';
import { martialArtsAvailable } from '../shared/martial-arts.js';
import { projectDruidCharacter, druidMovement } from '../shared/druid-view.js';
import { druidEquipmentMode } from '../shared/druid-equipment.js';
import { inventoryItemKey } from '../shared/inventory-identity.js';
import { toPortablePayload } from '../server/character-store.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
function spell(id: string) {
  const stmt = rules.prepare('SELECT * FROM spells WHERE id = ?');
  try { stmt.bind([id]); return stmt.step() ? stmt.getAsObject() as unknown as SpellData : null; } finally { stmt.free(); }
}
function equipment(id: string) {
  const stmt = rules.prepare('SELECT * FROM equipment WHERE id = ?');
  try { stmt.bind([id]); return stmt.step() ? stmt.getAsObject() as unknown as EquipmentData : null; } finally { stmt.free(); }
}
function fixture() {
  const druidLevel = 10, extras = [{ class_id: 'monk', level: 2 }, { class_id: 'barbarian', level: 5 }];
  const features = ['martial-arts', 'monk-unarmored-defense', 'unarmored-movement-1', 'barbarian-unarmored-defense', 'fast-movement', 'rage'];
  const all = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape, F.beastSpells, F.archdruid, ...features];
  const id = createCharacterRecord(db, { name: 'Form equipment', class_id: 'druid', level: druidLevel + extras.reduce((sum, row) => sum + row.level, 0), max_hp: 30, current_hp: 21,
    proficiency_bonus: 6, armor_prof_json: '["light","medium","shields"]', weapon_prof_json: '["quarterstaff","simple"]',
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1, is_equipped: 1 }, { equipment_id: 'quarterstaff', quantity: 1, is_equipped: 0 }, { equipment_id: 'shield', quantity: 1, is_equipped: 1 }, { equipment_id: 'leather-armor', quantity: 1, is_equipped: 1 }, { equipment_id: 'plate-armor', custom_name: 'DM nonmetal plate', quantity: 1, is_equipped: 0 }, { custom_name: 'Travel pack', custom_weight: 5, quantity: 2 }],
    ability_scores_json: '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":16}',
    _classes: [{ class_id: 'druid', level: druidLevel }, ...extras], _features: all.map(feature_id => ({ feature_id, name: feature_id })),
    _rule_choices: features.includes('metamagic-empowered-spell') ? [{ choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature', owner_id: 'metamagic-1', class_id: 'sorcerer', option_type: 'class_feature', option_id: 'metamagic-empowered-spell', level: 3 }] : [],
    _spells: ['primal-savagery', 'produce-flame', 'thorn-whip', 'fire-bolt', 'shatter', 'hunger-of-hadar'].map(spell_id => ({ spell_id, spellcasting_source: 'druid', is_prepared: 1 })) });
  let character = loadCharacterRecord(db, id, false)!;
  character.inventory = character.inventory.map(item => ({ ...item, ...(item.equipment_id ? equipment(item.equipment_id) ?? {} : {}), id: item.id }));
  let runtime: CharacterRuntimeState = { maxHp: 30, currentHp: 21, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: druidLevel, hitDiceUsed: 0, constitutionModifier: 2, spellSlotsTotal: [4, 3, 3, 3, 2, 1, 1, 1, 1], spellSlotsUsed: Array(9).fill(0),
    pactSlotsTotal: 0, pactSlotsUsed: 0, featureResources: { [WILD_SHAPE_RESOURCE]: { max: 2, used: 0, reset: 'short' }, 'rule:sorcerer:font-of-magic': { max: 3, used: 0, reset: 'long' }, 'rule:monk:ki': { max: 3, used: 0, reset: 'short' } } };
  function act(selection: ClassCombatSelection, dice: number[] = []) {
    const before = structuredClone({ character, runtime });
    let result;
    try { result = resolveClassCombat(character, runtime, { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection }, () => dice.shift() ?? 4,
      { form: id => getWildShapeForm(rules, id), equipment, spell }); }
    finally { assert.deepEqual({ character, runtime }, before, 'failed and successful resolvers leave inputs immutable'); }
    runtime = result.runtime;
    const body = runtime.wildShape?.original ?? runtime;
    character = { ...character, inventory: character.inventory.map(item => result.unequipInventoryKeys?.includes(inventoryItemKey(item)) ? { ...item, is_equipped: 0 } : item), revision: character.revision! + 1, current_hp: body.currentHp, life_status: body.lifeStatus!, combat_state_json: JSON.stringify(result.combat) };
    return result;
  }
  const transform = (formId: string, choices: { index: number; mode: 'retained' | 'dropped' | 'merged'; fitConfirmed?: boolean }[] = []) => act({ ability: 'wild-shape', formId, timing: 'bonus', seen: true, equipmentChoices: choices.map(choice => ({ itemKey: inventoryItemKey(character.inventory[choice.index]), mode: choice.mode, fitConfirmed: choice.fitConfirmed ?? false })) });
  return { act, transform, get character() { return character; }, get state() { return readCombatState(character.combat_state_json); } };
}

const turn = (f: ReturnType<typeof fixture>) => { f.act({ ability: 'next-turn' }); f.act({ ability: 'start-own-turn' }); };
const view = (f: ReturnType<typeof fixture>) => projectDruidCharacter(f.character, equipment);
const stats = (f: ReturnType<typeof fixture>) => JSON.parse(view(f).computed_snapshot_json!);
try {
  assert.ok(equipment('leather-armor')); assert.ok(equipment('plate-armor'));
  const equipped = fixture();
  assert.throws(() => equipped.transform('wolf', [{ index: 0, mode: 'retained' }]), /DM/);
  equipped.transform('wolf', [0, 2, 3].map(index => ({ index, mode: 'retained', fitConfirmed: true })));
  assert.equal(view(equipped).inventory[0].quantity, 1);
  assert.equal(view(equipped).inventory[1].quantity, 0, 'same-named second staff remains merged');
  assert.equal(martialArtsAvailable(view(equipped), equipment), false);
  assert.equal(stats(equipped).armorClass, 15);
  assert.equal(druidMovement(equipped.character, equipment)!.walk, 50, 'shield/armor suppress Monk movement, not Barbarian fast movement');
  const staffProfile = stats(equipped).weaponAttacks[0];
  assert.equal(staffProfile.ability, 'str'); assert.equal(staffProfile.attackBonus, 7);
  equipped.act({ ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {}, context: { formTarget: { target: 'Guard' } } }, [10]);
  assert.equal(equipped.state.history[0].total, 17);
  const hit = equipped.state.classState.druid.weaponHits[0];
  assert.throws(() => equipped.act({ ability: 'drop-form-equipment', itemKey: inventoryItemKey(equipped.character.inventory[0]), shapeId: equipped.state.classState.druid.shape!.id, interactionConfirmed: true }), /Finish or skip/);
  equipped.act({ ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'damage', options: {}, hit: true, context: { formAttackId: hit.id } }, [4]);
  assert.equal(equipped.state.history[0].total, 5);

  const monk = fixture(); monk.transform('wolf', [{ index: 0, mode: 'retained', fitConfirmed: true }]);
  assert.equal(martialArtsAvailable(view(monk), equipment), true);
  assert.equal(stats(monk).armorClass, 16); assert.equal(druidMovement(monk.character, equipment)!.walk, 60);
  assert.equal(stats(monk).weaponAttacks[0].ability, 'dex'); assert.equal(stats(monk).weaponAttacks[0].attackBonus, 8);
  assert.equal(stats(monk).totalWeight, equipment('quarterstaff')!.weight);
  assert.equal(stats(monk).carryingCapacity, 180);

  const heavy = fixture(); heavy.character.inventory[4].is_equipped = 1;
  heavy.transform('wolf', [{ index: 4, mode: 'retained', fitConfirmed: true }]);
  assert.equal(stats(heavy).armorClass, 18); assert.equal(druidMovement(heavy.character, equipment)!.walk, 30);
  const raging = structuredClone(heavy.state); raging.classState.effects.rage = { roundsLeft: 10, sustained: true };
  const ragingBody = { ...heavy.character, combat_state_json: JSON.stringify(raging) };
  assert.equal(wearsHeavyArmor(ragingBody, equipment), true); assert.equal(rageDamageBonus(ragingBody, raging, equipment), 0);
  const mergedRage = structuredClone(monk.state); mergedRage.classState.effects.rage = { roundsLeft: 10, sustained: true };
  const mergedBody = { ...monk.character, inventory: monk.character.inventory.map((item,index) => index === 4 ? { ...item,is_equipped:1 } : item), combat_state_json: JSON.stringify(mergedRage) };
  assert.equal(wearsHeavyArmor(mergedBody, equipment), false); assert.equal(rageDamageBonus(mergedBody, mergedRage, equipment), 2);
  const duplicates = fixture(); duplicates.transform('wolf', [0,1].map(index => ({ index, mode: 'retained', fitConfirmed: true })));
  assert.equal(stats(duplicates).weaponAttacks.length, 2);
  assert.equal(buildRollActions(view(duplicates)).filter(action => action.id === 'weapon:quarterstaff').length, 1);

  const earth = fixture(); earth.transform('earth-elemental', [{ index: 2, mode: 'retained', fitConfirmed: true }]);
  assert.equal(stats(earth).armorClass, 19, 'natural armor and shield combine without Monk shield defense');

  const dropped = fixture(); const key = inventoryItemKey(dropped.character.inventory[0]);
  dropped.transform('wolf', [{ index: 0, mode: 'dropped' }]);
  assert.equal(dropped.character.inventory[0].is_equipped, 0); assert.equal(druidEquipmentMode(dropped.character, key), 'dropped');
  assert.throws(() => dropped.act({ ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {}, context: { formTarget: { target: 'Guard' } } }), /owned weapon/);
  turn(dropped); dropped.act({ ability: 'end-wild-shape' });
  assert.equal(druidEquipmentMode(dropped.character, key), 'dropped'); assert.equal(view(dropped).inventory[0].quantity, 0);
  const copyId = createCharacterRecord(db, toPortablePayload(dropped.character));
  const copied = loadCharacterRecord(db, copyId, false)!;
  assert.notEqual(copied.inventory[0].id, dropped.character.inventory[0].id);
  assert.equal(inventoryItemKey(copied.inventory[0]), key); assert.equal(druidEquipmentMode(copied, key), 'dropped');
  dropped.act({ ability: 'recover-form-equipment', itemKey: key, shapeId: null, interactionConfirmed: true });
  assert.equal(view(dropped).inventory[0].quantity, 1); assert.equal(dropped.character.inventory[0].is_equipped, 0);
  assert.throws(() => dropped.act({ ability: 'recover-form-equipment', itemKey: key, shapeId: null, interactionConfirmed: true }), /already carried/);

  const legacy = fixture(); legacy.character.inventory[0].instance_id = null;
  const oldKey = inventoryItemKey(legacy.character.inventory[0]); assert.match(oldKey, /^legacy:/);
  legacy.transform('wolf', [{ index: 0, mode: 'retained', fitConfirmed: true }]);
  const legacyCopy = loadCharacterRecord(db, createCharacterRecord(db, toPortablePayload(legacy.character)), false)!;
  assert.equal(inventoryItemKey(legacyCopy.inventory[0]), oldKey); assert.equal(druidEquipmentMode(legacyCopy, oldKey), 'retained');
  assert.throws(() => createCharacterRecord(db, { ...toPortablePayload(legacy.character), _inventory: [toPortablePayload(legacy.character)._inventory![0], toPortablePayload(legacy.character)._inventory![0]] }), /unique/);

  const newItem = fixture(); newItem.transform('wolf');
  newItem.character.inventory.push({ equipment_id: 'dagger', instance_id: crypto.randomUUID(), quantity: 1, is_equipped: 0 });
  const newKey = inventoryItemKey(newItem.character.inventory.at(-1)!);
  assert.equal(druidEquipmentMode(newItem.character, newKey), 'unconfirmed');
  assert.throws(() => newItem.act({ ability: 'recover-form-equipment', itemKey: newKey, shapeId: newItem.state.classState.druid.shape!.id, interactionConfirmed: true }), /DM/);
  newItem.act({ ability: 'recover-form-equipment', itemKey: newKey, shapeId: newItem.state.classState.druid.shape!.id, interactionConfirmed: true, fitConfirmed: true });
  assert.equal(druidEquipmentMode(newItem.character, newKey), 'retained');
  assert.throws(() => newItem.act({ ability: 'recover-form-equipment', itemKey: inventoryItemKey(newItem.character.inventory[0]), shapeId: newItem.state.classState.druid.shape!.id, interactionConfirmed: true, fitConfirmed: true }), /merged/);
  console.log('Form equipment rules passed: per-stack identity, DM fit, retained attacks/AC/Monk/Barbarian movement, carried weight, persistent drops, retrieval, legacy copies and new-item gates');
} finally { db.close(); rules.close(); }
