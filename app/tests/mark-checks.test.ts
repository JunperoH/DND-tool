import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { MAGICAL_GUIDANCE } from '../shared/ability-checks.js';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import initSqlJs from 'sql.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const fixtureDir = mkdtempSync(join(tmpdir(), 'dnd-mark-checks-'));
const priorDatabasePath = process.env.CHARACTERS_DB_PATH;
process.env.CHARACTERS_DB_PATH = join(fixtureDir, 'characters.db');
const { initDatabases, closeDatabases, queryOne, queryAll } = await import('../server/db.js');
try {
await initDatabases();
const { loadCharacterRecord, updateCharacterRecord, toPortablePayload } = await import('../server/character-store.js');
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


const latest = (c: Actor) => c.combat.classState.abilityChecks.at(-1)!;
const search = (c: Actor, extra = {}): ClassCombatSelection => ({ ability:'roll-ability-check', attribute:'wis', skill:'perception',
  markSearch:{castId:mark(c).cast.id,target:mark(c).target,findingTarget:true},rolls:[3,17],...extra });
const hunter=actor();cast(hunter,'hunters-mark');
const paid=[...hunter.runtime.spellSlotsUsed];
hunter.resolve(search(hunter));
assert.equal(latest(hunter).mode,'advantage');assert.equal(latest(hunter).original.total,19);
assert.equal(latest(hunter).markEvidence?.target,'Guard');
assert.equal(hunter.combat.history[0].markCheck?.castId,mark(hunter).cast.id);
assert.deepEqual(hunter.runtime.spellSlotsUsed,paid,'tracking does not spend another slot');
hunter.resolve(search(hunter,{skill:'survival'}));assert.equal(latest(hunter).mode,'advantage');
hunter.resolve(search(hunter,{markSearch:undefined,rolls:[3]}));assert.equal(latest(hunter).mode,'normal','generic perception gains no automatic advantage');
assert.throws(()=>hunter.resolve(search(hunter,{skill:'insight'})),/only helps Wisdom/);
assert.throws(()=>hunter.resolve(search(hunter,{attribute:'int'})),/only helps Wisdom/);
assert.throws(()=>hunter.resolve(search(hunter,{markSearch:{castId:mark(hunter).cast.id,target:'Other',findingTarget:true}})),/current target/);
assert.throws(()=>hunter.resolve(search(hunter,{markSearch:{castId:crypto.randomUUID(),target:'Guard',findingTarget:true}})),/current target/);
hunter.resolve({ability:'apply-self-effect',name:'Poisoned',kind:'other',conditions:['poisoned']});
hunter.resolve(search(hunter,{rolls:[8]}));assert.equal(latest(hunter).mode,'normal','tracking advantage cancels poisoned disadvantage');
assert.throws(()=>hunter.resolve(search(hunter)),/correct number/);
hunter.resolve({ability:'mark-target-down',castId:mark(hunter).cast.id,target:'Guard',actualZeroHp:true});
hunter.resolve(search(hunter,{rolls:[8]}));assert.equal(latest(hunter).mode,'normal','an unconscious target can still be found while the spell persists');
const oldSearch=search(hunter,{rolls:[8]});next(hunter);
hunter.resolve({ability:'transfer-target-mark',castId:mark(hunter).cast.id,choice:{target:'Other',eligibleCreature:true}});
assert.throws(()=>hunter.resolve(oldSearch),/current target/);
hunter.resolve(search(hunter,{rolls:[8]}));assert.equal(latest(hunter).markEvidence?.target,'Other');
hunter.resolve({ability:'end-target-mark',castId:mark(hunter).cast.id,reason:'voluntary'});
assert.throws(()=>hunter.resolve(search(hunter,{rolls:[8]})),/current target/);

const hex=fixture([{class_id:'warlock',level:3},{class_id:'sorcerer',level:5},{class_id:'rogue',level:11}], ['font-of-magic',MAGICAL_GUIDANCE,'reliable-talent']);
cast(hex,'hex',1,{targetMark:{target:'Guard',eligibleCreature:true,hexAbility:'wis'}});
const cursed = (extra = {}): ClassCombatSelection => ({ability:'roll-hex-target-check',castId:mark(hex).cast.id,target:'Guard',attribute:'wis',targetModifier:3,targetCanCheck:true,dc:20,rolls:[2,17],...extra});
hex.resolve({ability:'roll-ability-check',attribute:'wis',rolls:[12]});assert.equal(latest(hex).mode,'normal','casting Hex does not curse the caster’s own checks');
hex.resolve({ability:'roll-saving-throw',save:'wis',rolls:[12]});assert.equal(hex.combat.history[0].mode,'normal','Hex never modifies saving throws');
hex.resolve({ability:'weapon-roll',weaponId:'rapier',kind:'attack',options:{},context:{attackTarget:{target:'Guard',creature:true}}});assert.equal(hex.combat.history[0].mode,'normal','Hex damage does not change attack advantage');
hex.resolve({ability:'apply-self-effect',name:'Poisoned',kind:'other',conditions:['poisoned']});
hex.resolve(cursed());const entry=latest(hex);
assert.equal(entry.subject,'target');assert.equal(entry.mode,'disadvantage');assert.equal(entry.floor,1);
assert.equal(entry.original.total,5,'target modifier and raw dice do not inherit caster bonuses or Reliable Talent');
assert.equal(entry.outcome,'failed');assert.equal(entry.opportunity,false);
assert.throws(()=>hex.resolve({ability:'magical-guidance',checkId:entry.id,resultId:entry.original.id,dieIndex:0,stillResolving:true,roll:20}),/another creature/);
for(const attribute of ['str','dex','con','int','cha'] as const){hex.resolve(cursed({attribute,rolls:[13]}));assert.equal(latest(hex).mode,'normal');assert.equal(latest(hex).markEvidence?.effect,'none');}
hex.resolve(cursed({otherMode:'advantage',rolls:[12]}));assert.equal(latest(hex).mode,'normal');
hex.resolve(cursed({otherMode:'both',rolls:[12]}));assert.equal(latest(hex).mode,'normal');
hex.resolve(cursed({otherMode:'disadvantage'}));assert.equal(latest(hex).original.dice.length,2,'multiple disadvantage sources never add more dice');
assert.throws(()=>hex.resolve(cursed({rolls:[12]})),/correct raw/);
assert.throws(()=>hex.resolve(cursed({target:'Other'})),/current target/);
hex.resolve(cursed({dc:undefined}));const pending=latest(hex);
hex.resolve({ability:'ability-check-outcome',checkId:pending.id,resultId:pending.original.id,outcome:'passed',adjudicated:true});assert.equal(latest(hex).outcome,'passed');
const imported=createCharacterRecord(db,toPortablePayload(hex.character));
const reload=readCombatState(loadCharacterRecord(db,imported,false)!.combat_state_json);
assert.equal(reload.classState.abilityChecks.at(-1)!.subject,'target');
assert.equal(reload.history[0].markCheck?.spellId,'hex');
reload.classState.abilityChecks.at(-1)!.subject='self';reload.history[0].markCheck!.target='Forged';
updateCharacterRecord(db,imported,{combat_state_json:JSON.stringify(reload)});
const protectedState=readCombatState(loadCharacterRecord(db,imported,false)!.combat_state_json);
assert.equal(protectedState.classState.abilityChecks.at(-1)!.subject,'target');assert.equal(protectedState.history[0].markCheck?.target,'Guard');
hex.resolve({ability:'end-target-mark',castId:mark(hex).cast.id,reason:'dispelled'});
assert.throws(()=>hex.resolve(cursed()),/current target/);
assert.equal(latest(hex).original.total,pending.original.total,'ending the mark never rewrites recorded checks');
const unmarked=actor();assert.throws(()=>unmarked.resolve({ability:'roll-hex-target-check',castId:crypto.randomUUID(),target:'Guard',attribute:'wis',targetModifier:0,targetCanCheck:true}),/current target/);
console.log('PASS mark checks: explicit tracking, target/source identity, six abilities, target modifiers, advantage cancellation, no caster rerolls, rollback, transfer, expiry, import and immutable evidence');
db.close();ruleDb.close();

} finally {
  closeDatabases();
  if (priorDatabasePath === undefined) delete process.env.CHARACTERS_DB_PATH;
  else process.env.CHARACTERS_DB_PATH = priorDatabasePath;
  const cleanupPath = resolve(fixtureDir);
  assert.ok(dirname(cleanupPath) === resolve(tmpdir()) && basename(cleanupPath).startsWith('dnd-mark-checks-'), 'Unsafe test cleanup path');
  rmSync(cleanupPath, { recursive: true, force: true });
}
