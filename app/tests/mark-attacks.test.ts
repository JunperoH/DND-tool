import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { UNARMED_STRIKE } from '../shared/martial-arts.js';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import initSqlJs from 'sql.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

// Rule-backed edit reconciliation needs the actual rule database even in this in-memory test.
const fixtureDir = mkdtempSync(join(tmpdir(), 'dnd-mark-attacks-'));
const priorDatabasePath = process.env.CHARACTERS_DB_PATH;
process.env.CHARACTERS_DB_PATH = join(fixtureDir, 'characters.db');
const { initDatabases, closeDatabases, queryOne, queryAll } = await import('../server/db.js');
try {
await initDatabases();
const { loadCharacterRecord, updateCharacterRecord, toPortablePayload } = await import('../server/character-store.js');
const { createTrackedCharacterRecord: createCharacterRecord } = await import('./tracked-fixture.js');
const { getWildShapeForm } = await import('../server/wild-shape-catalog.js');
const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  form: id => getWildShapeForm(ruleDb, id),
  spellClasses: (id) => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id = ?', [id]).map((row) => String(row.class_id)),
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classes: Array<{ class_id: string; level: number }>, features: string[], extra: Record<string, unknown> = {}) {
  const id = createCharacterRecord(db, { name: 'Weapon rules', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, spellcasting_ability_id: 'wis', ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,3,3,3]', spell_slots_used_json: '[0,0,0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":5}',
    _classes: classes, _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['eldritch-blast','hunters-mark','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 3, 3, 3], spellSlotsUsed: [0, 0, 0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    setHp(hp: number) { runtime.currentHp = hp; character.current_hp = hp; },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2) {
      const command = classCombatCommandSchema.parse({ type: 'resolveClassAction', selection, expectedRevision: character.revision, requestId: crypto.randomUUID() });
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failed resolution leaves its inputs unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), spell_slots_used_json: JSON.stringify(runtime.spellSlotsUsed), pact_slots_used: runtime.pactSlotsUsed,
        feature_resources_json: JSON.stringify(runtime.featureResources) };
      return result;
    },
  };
}

const actor = () => fixture([{ class_id: 'ranger', level: 5 }, { class_id: 'warlock', level: 9 }, { class_id: 'sorcerer', level: 6 }],
  ['font-of-magic', 'metamagic-1', 'metamagic-extended-spell'], {
    _rule_choices: [{ choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature', owner_id: 'metamagic-1', class_id: 'sorcerer', option_type: 'class_feature', option_id: 'metamagic-extended-spell', level: 3 }],
  });
type Actor = ReturnType<typeof actor>;
const choice = (spell: string, target = 'Guard') => ({ target, eligibleCreature: true as const, ...(spell === 'hex' ? { hexAbility: 'str' as const } : {}) });
const cast = (c: Actor, spell = 'hex', level = 1, extra = {}) => c.resolve({ ability: 'cast-spell', spellId: spell, castingClass: spell === 'hex' ? 'warlock' : 'ranger',
  pool: 'regular', slotLevel: level, targetMark: choice(spell), ...extra });
const next = (c: Actor) => { c.resolve({ ability: 'next-turn' }); c.resolve({ ability: 'start-own-turn' }); };
const mark = (c: Actor) => c.combat.classState.targetMark!;

const target = (name = 'Guard', creature = true) => ({ attackTarget: { target: name, creature } });
const weapon = (kind: 'attack' | 'damage', extra = {}): ClassCombatSelection => ({ ability: 'weapon-roll', weaponId: 'rapier', kind, options: {}, context: target(), hit: true, ...extra });
for (const spell of ['hex', 'hunters-mark']) {
  const c = actor(); cast(c, spell);
  const paid = [...c.runtime.spellSlotsUsed];
  c.resolve(weapon('damage'));
  assert.equal(c.combat.history[0].rows.length, 2);
  assert.equal(c.combat.history[0].rows[1].damageType, spell === 'hex' ? 'necrotic' : 'piercing');
  assert.equal(c.combat.history[0].target, 'Guard');
  assert.equal(c.combat.history[0].markAttack?.mark?.castId, mark(c).cast.id);
  assert.deepEqual(c.runtime.spellSlotsUsed, paid);
  c.resolve(weapon('damage', { options: { critical: true } }));
  assert.equal(c.combat.history[0].rows[1].dice.length, 2);
  c.resolve(weapon('damage', { context: target('Other') }));
  assert.equal(c.combat.history[0].rows.length, 1);
  c.resolve(weapon('damage', { context: target('Guard', false) }));
  assert.equal(c.combat.history[0].rows.length, 1);
  c.resolve(weapon('damage', { weaponId: UNARMED_STRIKE }));
  assert.equal(c.combat.history[0].rows.length, 2);
  assert.equal(c.combat.history[0].rows[1].damageType, spell === 'hex' ? 'necrotic' : 'bludgeoning');
  assert.throws(() => c.resolve(weapon('damage', { hit: false })), /Confirm a hit/);
}
const known = actor();
assert.throws(() => known.resolve(weapon('damage', { enabledParts: ['hex'] })), /recorded marked target/);
known.resolve(weapon('attack'), () => 12);
const beforeCastAttack = known.combat.history[0].id;
cast(known);
known.resolve(weapon('damage', { attackId: beforeCastAttack }));
assert.equal(known.combat.history[0].rows.length, 1, 'new marks cannot backfill old attacks');
assert.throws(() => known.resolve(weapon('damage', { attackId: beforeCastAttack })), /unresolved standalone attack/);
const frozen = actor(); cast(frozen); frozen.resolve(weapon('attack'), () => 20);
const frozenId = frozen.combat.history[0].id, originalMark = mark(frozen).cast.id;
frozen.resolve({ ability: 'end-target-mark', castId: originalMark, reason: 'voluntary' });
assert.throws(() => frozen.resolve(weapon('damage', { attackId: frozenId, options: { critical: true }, context: target('Other') })), /actual target/);
assert.throws(() => frozen.resolve(weapon('damage', { attackId: frozenId })), /recorded miss or critical hit/);
frozen.resolve(weapon('damage', { attackId: frozenId, options: { critical: true } }));
assert.equal(frozen.combat.history[0].markAttack?.mark?.castId, originalMark);
assert.equal(frozen.combat.history[0].rows[1].dice.length, 2);
const sequence = actor(); cast(sequence);
sequence.resolve({ ability: 'start-attack-action', actionAvailable: true });
const seqId = sequence.combat.classState.attacks.action!.id;
const strike = (kind: 'attack' | 'damage', extra = {}): ClassCombatSelection => ({ ...weapon(kind), ability: 'sequence-strike', sequenceId: seqId, source: 'action', index: 0, kind, weaponId: 'rapier', ...extra });
sequence.resolve(strike('attack'), () => 12);
const seqMark = mark(sequence).cast.id;
sequence.resolve({ ability: 'end-target-mark', castId: seqMark, reason: 'dispelled' });
for (let i = 0; i < 22; i++) sequence.resolve(weapon('attack', { context: target('Other') }));
assert.equal(sequence.combat.history.some(row => row.id === sequence.combat.classState.attacks.action!.strikes[0].attackId), false);
sequence.resolve(strike('damage', { context: undefined }));
assert.equal(sequence.combat.history[0].rows.length, 2);
assert.equal(sequence.combat.history[0].markAttack?.mark?.castId, seqMark);
for (const spell of ['hex', 'hunters-mark']) {
  const c = actor(); cast(c, spell);
  c.resolve({ ability: 'cast-spell', spellId: 'eldritch-blast', castingClass: 'warlock' });
  const sessionId = c.combat.classState.spellRolls.at(-1)!.cast.id;
  for (const [index, name] of ['Guard', 'Other'].entries()) {
    c.resolve({ ability: 'spell-roll-attack', castId: sessionId, index, target: name, rolls: [20] });
    c.resolve({ ability: 'spell-roll-damage', castId: sessionId, index });
    assert.equal(c.combat.history[0].rows.length, spell === 'hex' && index === 0 ? 2 : 1);
    assert.equal(c.combat.history[0].target, name);
  }
}
const rays = actor(); cast(rays);
rays.resolve({ ability: 'cast-spell', spellId: 'eldritch-blast', castingClass: 'warlock' });
const beamCast = rays.combat.classState.spellRolls.at(-1)!.cast.id;
rays.resolve({ ability: 'spell-roll-attack', castId: beamCast, index: 0, target: 'Guard', rolls: [20] });
const oldHex = mark(rays).cast.id;
rays.resolve({ ability: 'end-target-mark', castId: oldHex, reason: 'concentration-failed' });
next(rays); cast(rays, 'hex', 1, { targetMark: choice('hex', 'Other') });
rays.resolve({ ability: 'spell-roll-damage', castId: beamCast, index: 0, rolls: [[2,3], [4,5]] });
assert.equal(rays.combat.history[0].markAttack?.mark?.castId, oldHex);
assert.equal(rays.combat.history[0].rows[1].total, 9);
assert.throws(() => rays.resolve({ ability: 'spell-roll-damage', castId: beamCast, index: 0 }), /already|available/);
const save = actor(); cast(save); next(save);
save.resolve({ ability: 'cast-spell', spellId: 'thunderwave', castingClass: 'sorcerer', pool: 'regular', slotLevel: 1 });
const saveId = save.combat.classState.spellRolls.at(-1)!.cast.id;
assert.throws(() => save.resolve({ ability: 'spell-roll-damage', castId: saveId, index: 0, hex: true }), /recorded marked target/);
save.resolve({ ability: 'spell-roll-damage', castId: saveId, index: 0 });
assert.equal(save.combat.history[0].rows.length, 1);
const shaped = fixture([{class_id:'druid',level:2},{class_id:'ranger',level:5},{class_id:'warlock',level:3}], ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--circle-forms--lvl2']);
cast(shaped); next(shaped);
shaped.resolve({ ability: 'wild-shape', formId: 'wolf', seen: true, timing: 'action', mergeEquipment: true }); next(shaped);
const shape = shaped.combat.classState.druid.shape!, bite = shape.form.actions.find(row => row.nameEn === 'Bite')!;
shaped.resolve({ ability:'wild-shape-roll',shapeId:shape.id,actionId:bite.id,target:'Guard',kind:'attack',rolls:[20] });
const singleId = shaped.combat.classState.druid.singleAttacks.at(-1)!.id;
shaped.resolve({ ability:'wild-shape-roll',shapeId:shape.id,actionId:bite.id,singleId,target:'Guard',kind:'damage',hit:true });
assert.equal(shaped.combat.history[0].rows.at(-1)!.damageType, 'necrotic');
assert.equal(shaped.combat.history[0].rows.at(-1)!.dice.length, 2);
for (const markSpell of ['hex', 'hunters-mark']) {
  const monk = fixture([{class_id:'monk',level:5},{class_id:'warlock',level:3},{class_id:'ranger',level:2}], ['ki', 'martial-arts', 'flurry-of-blows'], { _inventory: [] });
  cast(monk, markSpell); next(monk);
  monk.resolve({ ability: 'flurry-of-blows', afterAttack: true });
  const sequenceId = monk.combat.classState.monk.sequence!.id;
  monk.resolve({ ability:'monk-strike',sequenceId,index:0,kind:'attack',options:{},context:target() }, () => 20);
  monk.resolve({ ability:'end-target-mark',castId:mark(monk).cast.id,reason:'voluntary' });
  monk.resolve({ ability:'monk-strike',sequenceId,index:0,kind:'damage',options:{critical:true},hit:true });
  assert.equal(monk.combat.history[0].rows[1].dice.length,2);
  assert.equal(monk.runtime.featureResources['rule:monk:ki'].used,1);
  monk.resolve({ ability:'monk-strike',sequenceId,index:1,kind:'damage',options:{},hit:true,context:target() });
  assert.equal(monk.combat.history[0].rows.length,1,'a later hit after the mark ends gains no mark dice');
}
const imported = createCharacterRecord(db, toPortablePayload(rays.character));
const reloaded = loadCharacterRecord(db, imported, false)!;
assert.equal(readCombatState(reloaded.combat_state_json).history[0].markAttack?.mark?.castId, oldHex);
const forged = readCombatState(reloaded.combat_state_json);
forged.history[0].markAttack!.mark!.castId = crypto.randomUUID();
updateCharacterRecord(db, imported, { combat_state_json: JSON.stringify(forged) });
assert.equal(readCombatState(loadCharacterRecord(db, imported, false)!.combat_state_json).history[0].markAttack?.mark?.castId, oldHex);
console.log('PASS mark attack integration: target, critical, unarmed, pending sequence/history rollover, beam, recast, save exclusion, natural attack, import, manual edit protection');
db.close(); ruleDb.close();

} finally {
  closeDatabases();
  if (priorDatabasePath === undefined) delete process.env.CHARACTERS_DB_PATH;
  else process.env.CHARACTERS_DB_PATH = priorDatabasePath;
  assert.equal(dirname(resolve(fixtureDir)), resolve(tmpdir()));
  assert.ok(basename(fixtureDir).startsWith('dnd-mark-attacks-'));
  rmSync(fixtureDir, {recursive: true, force: true});
}
