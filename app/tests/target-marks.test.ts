import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import {projectPolymorphCharacter} from '../shared/polymorph-view.js';
import {surgeSheepForm} from '../shared/polymorph-form.js';
import {reconcileTargetMark} from '../shared/target-marks.js';
import { markCastSeconds } from '../shared/target-mark-state.js';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import initSqlJs from 'sql.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const fixtureDir = mkdtempSync(join(tmpdir(), 'dnd-target-marks-'));
const priorDatabasePath = process.env.CHARACTERS_DB_PATH;
process.env.CHARACTERS_DB_PATH = join(fixtureDir, 'characters.db');
const { initDatabases, closeDatabases, queryOne, queryAll } = await import('../server/db.js');
const {getWildShapeForm}=await import('../server/wild-shape-catalog.js');
try {
await initDatabases();
const { loadCharacterRecord, updateCharacterRecord, toPortablePayload, applyCharacterAction } = await import('../server/character-store.js');
const { createTrackedCharacterRecord: createCharacterRecord } = await import('./tracked-fixture.js');
const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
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
    _spells: ['hunters-mark','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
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
const transformed=actor();cast(transformed);
const sheep=surgeSheepForm(getWildShapeForm(ruleDb,'goat')!),focused=transformed.combat;
reconcileTargetMark(projectPolymorphCharacter(transformed.character,sheep,3),focused);
assert.equal(focused.classState.targetMark!.state,'active','Polymorph does not remove the original spell source or concentration');
reconcileTargetMark(projectPolymorphCharacter({...transformed.character,spells:[]},sheep,3),focused);
assert.equal(focused.classState.targetMark!.endedReason,'source-removed','actually removing the original spell still ends the mark');

for (const spell of ['hex', 'hunters-mark']) {
  for (const [level, seconds] of [[1, 3600], [2, 3600], [3, 28800], [4, 28800], [5, 86400]]) {
    const c = actor(); cast(c, spell, level);
    assert.equal(mark(c).remainingSeconds, seconds);
    assert.equal(c.runtime.spellSlotsUsed[level - 1], 1);
    assert.equal(c.combat.concentrationCastId, mark(c).cast.id);
    assert.equal(c.combat.classState.events[0].summaryEn.includes('marked Guard'), true);
    assert.match(mark(c).cast.effective.duration, new RegExp(String(seconds / 3600)));
  }
}
const c = actor(); cast(c);
const castId = mark(c).cast.id;
assert.throws(() => c.resolve({ ability: 'transfer-target-mark', castId, choice: choice('hex', 'Other') }), /subsequent turn/);
assert.throws(() => c.resolve({ ability: 'mark-target-down', castId, target: 'Wrong', actualZeroHp: true }), /current marked target/);
c.resolve({ ability: 'mark-target-down', castId, target: 'Guard', actualZeroHp: true });
assert.throws(() => c.resolve({ ability: 'transfer-target-mark', castId, choice: choice('hex', 'Other') }), /subsequent turn/);
next(c);
assert.throws(() => c.resolve({ ability: 'transfer-target-mark', castId, choice: { ...choice('hex', 'Other'), hexAbility: 'wis' } }), /preserves the chosen ability/);
c.resolve({ ability: 'transfer-target-mark', castId, choice: choice('hex', 'Other') });
assert.equal(mark(c).target, 'Other');
assert.equal(mark(c).remainingSeconds, 3594, 'transfer does not reset duration');
assert.deepEqual(c.runtime.spellSlotsUsed, [1, 0, 0, 0, 0], 'transfer never spends a second spell slot');
assert.equal(c.combat.classState.attacks.bonusUsed, true);
assert.equal(c.combat.classState.spellTiming.bonus, false, 'transfer is not another casting for the bonus-spell restriction');
assert.throws(() => cast(c), /bonus action was already used/i);
c.resolve({ ability: 'end-target-mark', castId, reason: 'dispelled' });
assert.equal(mark(c).state, 'ended');
assert.equal(c.combat.concentration, '');
assert.equal(c.combat.classState.spellCasts[0].id, castId, 'ending an effect retains its paid historical receipt');

const expired = actor(); cast(expired);
expired.resolve({ ability: 'cleric-time', minutes: 60 });
assert.equal(mark(expired).endedReason, 'duration-expired');
assert.equal(expired.combat.concentration, '');
const late = actor(); cast(late, 'hex', 1, { targetMark: undefined });
const lateId = late.combat.concentrationCastId!;
late.resolve({ ability: 'cleric-time', minutes: 20 });
late.resolve({ ability: 'bind-target-mark', castId: lateId, choice: choice('hex') });
assert.equal(mark(late).remainingSeconds, 2400, 'attaching an already-paid current cast preserves elapsed time');
assert.throws(() => late.resolve({ ability: 'bind-target-mark', castId: lateId, choice: choice('hex') }), /already has/);
assert.deepEqual(late.runtime.spellSlotsUsed, [1, 0, 0, 0, 0]);
const lateExpired = actor(); cast(lateExpired, 'hex', 1, { targetMark: undefined });
const expiredCastId = lateExpired.combat.concentrationCastId!;
lateExpired.resolve({ ability: 'cleric-time', minutes: 60 });
assert.equal(lateExpired.combat.concentration, '', 'even an unbound casting ends when its recorded duration expires');
assert.equal(lateExpired.combat.concentrationCastId, null);
assert.throws(() => lateExpired.resolve({ ability: 'bind-target-mark', castId: expiredCastId, choice: choice('hex') }), /still-active/);

const extended = actor(); cast(extended, 'hex', 3, { metamagic: 'extended' });
assert.equal(mark(extended).remainingSeconds, 57600);
assert.equal(mark(extended).cast.effective.duration, 'Up to 16 hours');
assert.equal(extended.runtime.featureResources['rule:sorcerer:font-of-magic'].used, 1);
assert.equal(markCastSeconds(5, true), 86400, 'duration never exceeds the 24-hour cap');
const pact = actor(); cast(pact, 'hex', 5, { pool: 'pact' });
assert.equal(pact.runtime.pactSlotsUsed, 1);
assert.deepEqual(pact.runtime.spellSlotsUsed, [0, 0, 0, 0, 0]);

const bad = actor();
assert.throws(() => cast(bad, 'hex', 1, { targetMark: { target: 'Guard', eligibleCreature: true } }), /Choose the ability/);
assert.deepEqual(bad.runtime.spellSlotsUsed, [0, 0, 0, 0, 0], 'invalid target details roll back payment and concentration');
assert.equal(bad.combat.concentration, '');
assert.throws(() => cast(bad, 'hunters-mark', 1, { targetMark: choice('hex') }), /does not impose/);
const replaced = actor(); cast(replaced); const oldId = mark(replaced).cast.id; next(replaced); cast(replaced);
assert.notEqual(mark(replaced).cast.id, oldId);
assert.throws(() => replaced.resolve({ ability: 'end-target-mark', castId: oldId, reason: 'voluntary' }), /no longer active/);

// Use real persistence to verify stale UI saves cannot manufacture or revive a
// mark, while export/import, reload and the rest path preserve legitimate state.
const durable = actor(); cast(durable, 'hex', 3);
const copied = createCharacterRecord(db, toPortablePayload(durable.character));
const read = () => loadCharacterRecord(db, copied, false)!;
const saved = () => readCombatState(read().combat_state_json);
assert.equal(saved().classState.targetMark?.cast.id, mark(durable).cast.id);
applyCharacterAction(db, copied, { type: 'shortRest' });
assert.equal(saved().classState.targetMark?.remainingSeconds, 25200);
const stop = saved(); stop.concentration = '';
updateCharacterRecord(db, copied, { combat_state_json: JSON.stringify(stop) });
assert.equal(saved().classState.targetMark?.state, 'ended');
const restore = saved(); restore.concentration = 'hex';
restore.classState.targetMark!.state = 'active';
restore.concentrationCastId = restore.classState.targetMark!.cast.id;
updateCharacterRecord(db, copied, { combat_state_json: JSON.stringify(restore) });
assert.equal(saved().classState.targetMark?.state, 'ended', 'manual same-name concentration cannot restore an ended mark');
assert.equal(saved().concentrationCastId, null);
const removed = createCharacterRecord(db, toPortablePayload(durable.character));
updateCharacterRecord(db, removed, { _spells: [] });
assert.equal(readCombatState(loadCharacterRecord(db, removed, false)!.combat_state_json).classState.targetMark?.endedReason, 'source-removed');

const dropped = actor(); cast(dropped);
dropped.resolve({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.equal(mark(dropped).state, 'ended');
assert.equal(dropped.combat.concentrationCastId, null);
console.log('PASS target mark lifecycle: paid casting identity, upcast/Extended duration, slot pools, target/down/transfer, bonus action, rollback, expiry, late attachment, rest, import, manual concentration and source removal');
db.close(); ruleDb.close();



} finally {
  closeDatabases();
  if (priorDatabasePath === undefined) delete process.env.CHARACTERS_DB_PATH;
  else process.env.CHARACTERS_DB_PATH = priorDatabasePath;
  const cleanupPath = resolve(fixtureDir);
  assert.ok(dirname(cleanupPath) === resolve(tmpdir()) && basename(cleanupPath).startsWith('dnd-target-marks-'), 'Unsafe test cleanup path');
  rmSync(cleanupPath, { recursive: true, force: true });
}
