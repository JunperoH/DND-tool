const advanceTestTurn=(actor:{resolve:(selection:{ability:'next-turn'|'start-own-turn'})=>unknown})=>{actor.resolve({ability:'next-turn'});actor.resolve({ability:'start-own-turn'});};
import {castSurgeFireball,castSurgeMissiles} from '../shared/wild-surge-casting.js';
import { bombardmentDice } from '../shared/spell-bombardment.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { SORCERY_POINTS } from '../shared/sorcerer-combat.js';
import { isUnpreparedSpell } from '../shared/spell-source.js';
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
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['scorching-ray', 'eldritch-blast', 'disintegrate', 'dragon-breath', 'illusory-dragon', 'contact-other-plane','tenser-transformation','hold-person','hypnotic-pattern','web','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 2], spellSlotsUsed: [0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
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



const picks = ['metamagic-empowered-spell', 'metamagic-careful-spell'].map(option_id => ({
  choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature', owner_id: 'metamagic-1', class_id: 'sorcerer', option_type: 'class_feature', option_id, level: 3,
}));
const features = ['font-of-magic', 'metamagic-1', 'metamagic-empowered-spell', 'metamagic-careful-spell'];
const c = (extra = {}) => fixture([{ class_id: 'sorcerer', level: 20 }], features, { _rule_choices: picks, custom_ability_scores_json: '{"cha":20}', ...extra });
const session = (f: ReturnType<typeof c>) => f.combat.classState.spellRolls.at(-1)!;
const instance = (f: ReturnType<typeof c>, index = 0) => session(f).instances[index];
const used = (f: ReturnType<typeof c>) => f.runtime.featureResources[SORCERY_POINTS]?.used ?? 0;
const cast = (f: ReturnType<typeof c>, spellId: string, level = 0) => f.resolve({ ability: 'cast-spell', spellId, ...(level ? { pool: 'regular' as const, slotLevel: level } : {}) });
const attack = (f: ReturnType<typeof c>, index = 0, rolls = [12], extra = {}) => f.resolve({ ability: 'spell-roll-attack', castId: session(f).cast.id, index, target: 'Enemy', rolls, ...extra });
const hit = (f: ReturnType<typeof c>, index = 0) => f.resolve({ ability: 'spell-roll-outcome', castId: session(f).cast.id, index, attackId: instance(f, index).attack!.id, outcome: 'hit' });
const hurt = (f: ReturnType<typeof c>, index = 0, rolls = [[1, 2]], extra = {}) => f.resolve({ ability: 'spell-roll-damage', castId: session(f).cast.id, index, rolls, ...extra });
const empower = (f: ReturnType<typeof c>, index = 0, dice = [{ part: 0, die: 0 }], rolls = [6]) => f.resolve({ ability: 'spell-empower', castId: session(f).cast.id, index,
  damageId: instance(f, index).damage!.id, expectedDamageRevision: instance(f, index).damage!.revision, dice, rolls });

{
  const saved = JSON.stringify(readCombatState(null));
  const first = readCombatState(saved);
  first.classState.turn = 4;
  first.classState.sorcerer.createdSlots[0].used = 1;
  const next = readCombatState(saved);
  assert.equal(next.classState.turn, 1);
  assert.equal(next.classState.sorcerer.createdSlots[0].used, 0);
}

// Older applied damage should not stop a new reaction spell on a full sheet.
{
  const warlock = fixture([{ class_id: 'warlock', level: 5 }], [], {
    _spells: ['eldritch-blast', 'hellish-rebuke'].map(spell_id => ({ spell_id, spellcasting_source: 'warlock' })),
  });
  cast(warlock, 'eldritch-blast');
  const pendingId = session(warlock).cast.id;
  advanceTestTurn(warlock);
  cast(warlock, 'eldritch-blast');
  const appliedId = session(warlock).cast.id;
  for (const index of [0, 1]) {
    attack(warlock, index);
    hit(warlock, index);
    hurt(warlock, index, [[4]]);
    const damage = instance(warlock, index).damage!;
    warlock.resolve({ ability: 'spell-roll-applied', castId: appliedId, index, damageId: damage.id, expectedDamageRevision: damage.revision });
  }
  const state = warlock.combat;
  const pending = state.classState.spellRolls[0];
  while (state.classState.spellRolls.length < 40) {
    const extra = structuredClone(pending);
    extra.cast.id = crypto.randomUUID();
    state.classState.spellRolls.push(extra);
  }
  warlock.character.combat_state_json = JSON.stringify(state);
  const rebuke = { ability: 'cast-spell', spellId: 'hellish-rebuke', pool: 'pact', slotLevel: 3 } as const;
  warlock.resolve(rebuke);

  assert.equal(session(warlock).cast.spellId, 'hellish-rebuke');
  assert.equal(warlock.combat.classState.spellRolls.length, 40);
  assert.equal(warlock.runtime.pactSlotsUsed, 1);
  assert.equal(warlock.combat.classState.reactionUsed, true);
  assert.ok(warlock.combat.classState.spellRolls.some(row => row.cast.id === pendingId));
  assert.ok(!warlock.combat.classState.spellRolls.some(row => row.cast.id === appliedId));
  assert.ok(warlock.combat.history.some(row => row.sourceActionId === 'spell:eldritch-blast'));
  assert.equal(warlock.combat.classState.spellCasts.find(row => row.id === appliedId)?.rollsOpened, true);

  advanceTestTurn(warlock);
  warlock.resolve(rebuke);
  assert.equal(warlock.runtime.pactSlotsUsed, 2);
  assert.equal(warlock.combat.classState.reactionUsed, true);
  assert.ok(warlock.combat.classState.spellRolls.some(row => row.cast.id === pendingId));
}

// Surge spell provenance forbids Empowered even for a qualified caster with points.
{
 const fire=c(),state=fire.combat,source=crypto.randomUUID(),id=crypto.randomUUID();
 castSurgeFireball(fire.character,state,source,id,rules.spell('fireball'));
 fire.character.combat_state_json=JSON.stringify(state);
 hurt(fire,0,[[1,2,3,4,5,6,1,2]]);
 assert.throws(()=>empower(fire),/Metamagic cannot affect a Wild Magic Surge/);
 assert.equal(used(fire),0);assert.equal(instance(fire).damage!.total,24);
}

{
 const fire=c(),state=fire.combat,damageSource=crypto.randomUUID(),saveSource=crypto.randomUUID();
 state.classState.sorcerer.surge={records:[],nextDamage:{sourceId:damageSource,seconds:60},nextSave:{sourceId:saveSource,seconds:60}};
 state.concentration='hold-person';
 castSurgeFireball(fire.character,state,crypto.randomUUID(),crypto.randomUUID(),rules.spell('fireball'));
 assert.equal(state.concentration,'hold-person');assert.equal(state.classState.sorcerer.surge.nextDamage!.seconds,0);assert.equal(state.classState.sorcerer.surge.nextSave!.seconds,0);
 fire.character.combat_state_json=JSON.stringify(state);
 assert.equal(session(fire).cast.surgeDamageId,damageSource);assert.equal(session(fire).cast.surgeSaveId,saveSource);
 hurt(fire,0,[[]]);assert.equal(instance(fire).damage!.total,48);
 fire.resolve({ability:'spell-target-save',castId:session(fire).cast.id,index:0,number:1,saveAbility:'dex',result:'roll',rolls:[20,1],bonus:2});
 const save=fire.combat.classState.spellSaves.at(-1)!.targets[0].saves[0];assert.equal(save.mode,'disadvantage');assert.equal(save.result,'failed');assert.equal(save.total,3);
}

// A surge Missile consumes the next damaging spell bonus, but has no saving throw.
{
 const missile=c(),state=missile.combat,maximum=crypto.randomUUID(),saving=crypto.randomUUID(),id=crypto.randomUUID();
 state.classState.sorcerer.surge={records:[],nextDamage:{sourceId:maximum,seconds:60},nextSave:{sourceId:saving,seconds:60}};state.concentration='hold-person';
 castSurgeMissiles(missile.character,state,crypto.randomUUID(),id,rules.spell('magic-missile'));
 assert.equal(state.concentration,'hold-person');assert.equal(state.classState.sorcerer.surge.nextDamage!.seconds,0);assert.equal(state.classState.sorcerer.surge.nextSave!.seconds,60);
 missile.character.combat_state_json=JSON.stringify(state);
 const roll={ability:'surge-missile-roll' as const,castId:id,targets:[{name:'Enemy',darts:7}],targetsVisibleInRange:true as const};
 assert.throws(()=>missile.resolve({...roll,roll:1}),/Maximized missiles/);missile.resolve(roll);
 assert.equal(session(missile).surgeMissiles!.perDart,5);assert.equal(session(missile).surgeMissiles!.targets[0].base,35);
 assert.throws(()=>missile.resolve({ability:'spell-empower',castId:id,index:0,damageId:session(missile).surgeMissiles!.id,expectedDamageRevision:1,dice:[{part:0,die:0}]}),/Metamagic cannot affect a Wild Magic Surge/);
 assert.equal(used(missile),0);
}

for(const [level,maximized,raw] of [[20,true,4],[20,false,3],[17,false,4]] as const){
 const m=c({subclass_id:'wild-magic',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:[...features,'wild-magic--spell-bombardment--lvl18'].map(feature_id=>({feature_id,name:feature_id}))}),state=m.combat,id=crypto.randomUUID();
 if(maximized)state.classState.sorcerer.surge={records:[],nextDamage:{sourceId:crypto.randomUUID(),seconds:60}};
 castSurgeMissiles(m.character,state,crypto.randomUUID(),id,rules.spell('magic-missile'));m.character.combat_state_json=JSON.stringify(state);
 m.resolve({ability:'surge-missile-roll',castId:id,targets:[{name:'Enemy',darts:7}],targetsVisibleInRange:true,roll:maximized?undefined:raw});
 assert.throws(()=>m.resolve({ability:'surge-missile-bombardment',castId:id,damageId:session(m).surgeMissiles!.id,expectedDamageRevision:1,roll:2}),level===17?/requires Wild Magic level 18/:/naturally rolled maximum/);
}

// One maximized cast covers all rays, critical dice and delayed damage, but not Hex.
{
 const pending=readCombatState(null);pending.classState.sorcerer.surge={records:[],nextDamage:{sourceId:crypto.randomUUID(),seconds:60}};
 const maximum=c({combat_state_json:JSON.stringify(pending)});cast(maximum,'scorching-ray',2);
 for(let i=0;i<3;i++){
  attack(maximum,i,i===0?[20]:[12]);if(i!==0)hit(maximum,i);
  maximum.resolve({ability:'spell-roll-damage',castId:session(maximum).cast.id,index:i});
  assert.equal(instance(maximum,i).damage!.total,i===0?24:12);assert.deepEqual(bombardmentDice(instance(maximum,i).damage!),[]);
  if(i===0)maximum.resolve({ability:'wild-surge-time',seconds:60,elapsedInGame:true});
 }
 const mixed=c({combat_state_json:JSON.stringify(pending),_spells:[{spell_id:'ice-storm',spellcasting_source:'sorcerer'}]});mixed.runtime.spellSlotsTotal[3]=1;cast(mixed,'ice-storm',4);mixed.resolve({ability:'spell-roll-damage',castId:session(mixed).cast.id,index:0});assert.deepEqual(instance(mixed).damage!.parts.map(p=>[p.type,p.total,p.maximized]),[['bludgeoning',16,true],['cold',24,true]]);
 const rider=fixture([{class_id:'sorcerer',level:18},{class_id:'warlock',level:2}],features,{_rule_choices:picks,_spells:[{spell_id:'eldritch-blast',spellcasting_source:'warlock'},{spell_id:'hex',spellcasting_source:'warlock'}]});
 rider.resolve({ability:'cast-spell',spellId:'hex',pool:'regular',slotLevel:1,targetMark:{target:'Enemy',eligibleCreature:true,hexAbility:'str'}});rider.resolve({ability:'next-turn'});rider.resolve({ability:'start-own-turn'});
 const state=rider.combat;state.classState.sorcerer.surge=pending.classState.sorcerer.surge;rider.character.combat_state_json=JSON.stringify(state);
 cast(rider,'eldritch-blast');attack(rider,0,[20]);hurt(rider,0,[[],[3,4]],{hex:true});assert.equal(instance(rider).damage!.parts[0].total,20);assert.equal(instance(rider).damage!.parts[1].total,7);assert.equal(instance(rider).damage!.parts[1].maximized,undefined);
}

// The same 1-point Empowered application spans independent Scorching Ray rolls.
const rays = c(); cast(rays, 'scorching-ray', 3); assert.equal(session(rays).instances.length, 4); assert.equal(used(rays), 0);
attack(rays); hit(rays); hurt(rays); const originalHistory = rays.combat.history[0];
assert.equal(instance(rays).damage!.total, 3); empower(rays); assert.equal(instance(rays).damage!.total, 8); assert.equal(used(rays), 1);
assert.equal(instance(rays).damage!.parts[0].dice[0].original, 1);
assert.deepEqual(rays.combat.history.find(entry => entry.id === originalHistory.id), originalHistory, 'the original roll remains immutable');
assert.throws(() => empower(rays, 0, [{ part: 0, die: 1 }]), /together/);
attack(rays, 1); hit(rays, 1); hurt(rays, 1); empower(rays, 1, [{ part: 0, die: 0 }, { part: 0, die: 1 }], [1, 1]);
assert.equal(instance(rays, 1).damage!.total, 2, 'the replacement must be used even when lower');
assert.equal(session(rays).empowered!.used, 3); assert.equal(used(rays), 1); assert.equal(rays.runtime.spellSlotsUsed[2], 1);
attack(rays, 2, [20]); hurt(rays, 2, [[1, 2, 3, 4]]); assert.equal(instance(rays, 2).damage!.parts[0].dice.length, 4);
assert.throws(() => empower(rays, 2, [{ part: 0, die: 0 }, { part: 0, die: 1 }, { part: 0, die: 2 }], [6, 6, 6]), /no remaining/);
empower(rays, 2, [{ part: 0, die: 0 }, { part: 0, die: 1 }], [6, 6]); assert.equal(session(rays).empowered!.used, 5);
attack(rays, 3, [1]); assert.equal(instance(rays, 3).outcome, 'miss'); assert.throws(() => hurt(rays, 3), /hit before/);
assert.throws(() => attack(rays, 3), /already rolled/);

// Eligibility, raw-die validation and resource errors leave the whole transaction unchanged.
for (const extra of [{ _rule_choices: [] }, { _classes: [{ class_id: 'sorcerer', level: 2 }] }]) {
  const fake = c(extra); cast(fake, 'scorching-ray', 2); attack(fake); hit(fake); hurt(fake);
  assert.throws(() => empower(fake), /eligible conscious/);
}
const poor = c(); cast(poor, 'scorching-ray', 2); attack(poor); hit(poor); hurt(poor);
poor.runtime.featureResources[SORCERY_POINTS].used = 20; assert.throws(() => empower(poor), /No feature resource/);
const invalid = c(); cast(invalid, 'scorching-ray', 2); attack(invalid); hit(invalid);
assert.throws(() => hurt(invalid, 0, [[7, 1]]), /raw d6/); hurt(invalid);
assert.throws(() => empower(invalid, 0, [{ part: 0, die: 0 }, { part: 0, die: 0 }], [5, 5]), /each die only once/);
assert.throws(() => empower(invalid, 0, [{ part: 0, die: 0 }], [7]), /valid replacement/);
const weak = c({ custom_ability_scores_json: '{"cha":8}' }); cast(weak, 'scorching-ray', 2); attack(weak); hit(weak); hurt(weak); empower(weak);
assert.equal(session(weak).empowered!.limit, 1);

// A critical doubles all damage dice, while Agonizing Blast's ability bonus is added once.
const blast = c({ _classes: [{ class_id: 'sorcerer', level: 18 }, { class_id: 'warlock', level: 2 }],
  _features: [...features, 'eldritch-invocation-agonizing-blast'].map(feature_id => ({ feature_id, name: feature_id })),
  _spells: [{ spell_id: 'eldritch-blast', spellcasting_source: 'warlock' }, { spell_id: 'hex', spellcasting_source: 'warlock' }] });
blast.resolve({ ability: 'cast-spell', spellId: 'hex', pool: 'regular', slotLevel: 1, targetMark: { target: 'Enemy', eligibleCreature: true, hexAbility: 'str' } }); blast.resolve({ ability: 'next-turn' }); blast.resolve({ ability: 'start-own-turn' }); cast(blast, 'eldritch-blast');
assert.equal(session(blast).instances.length, 4); attack(blast, 0, [20]); hurt(blast, 0, [[1, 2], [3, 4]], { hex: true });
assert.equal(instance(blast).damage!.parts[0].bonus, 5); assert.equal(instance(blast).damage!.total, 15);
assert.throws(() => empower(blast, 0, [{ part: 1, die: 0 }]), /belonging to this spell/);
empower(blast, 0, [{ part: 0, die: 0 }], [10]); assert.equal(instance(blast).damage!.total, 24);

// Cast-level formula and target reductions share the precise final damage revision.
const area = c(); area.resolve({ ability: 'cast-spell', spellId: 'fireball', pool: 'regular', slotLevel: 3, metamagic: 'careful',
  targets: { targets: [{ name: 'Ally', metamagic: true }, { name: 'Other', metamagic: true }], eligibleTargets: true, carefulSavesNow: true, targetNotCharmer: false } });
hurt(area, 0, [[1, 1, 1, 1, 1, 1, 1, 1]]); const oldRevision = instance(area).damage!.revision; empower(area, 0, [{ part: 0, die: 0 }], [6]);
const target = area.combat.classState.spellSaves[0].targets[0].saves[0], roll = instance(area).damage!;
const reduce = { ability: 'spell-save-damage' as const, castId: session(area).cast.id, index: 0, saveId: target.id, mode: 'base' as const,
  groups: [{ type: 'fire' as const, amount: 13, resistant: true }], sourceRoll: { id: roll.id, revision: roll.revision }, damageUsesThisSave: true as const };
assert.throws(() => area.resolve({ ...reduce, sourceRoll: { ...reduce.sourceRoll, revision: oldRevision } }), /current damage/);
assert.throws(() => area.resolve({ ...reduce, groups: [{ type: 'fire', amount: 100 }] }), /exact typed damage/);
area.resolve(reduce); assert.equal(area.combat.classState.spellSaves[0].targets[0].saves[0].damage!.total, 3); assert.equal(instance(area).damage!.locked, true);
assert.equal(used(area), 2, 'Careful and Empowered each cost one point');
assert.throws(() => empower(area, 0, [{ part: 0, die: 1 }]), /used for a target/);
const otherCast = c(); cast(otherCast, 'fireball', 3); hurt(otherCast, 0, [[1,1,1,1,1,1,1,1]]);
const secondTarget = { ...reduce, index: 1, saveId: area.combat.classState.spellSaves[0].targets[1].saves[0].id };
assert.throws(() => area.resolve({ ...secondTarget, sourceRoll: { id: instance(otherCast).damage!.id, revision: 1 } }), /same cast/);
area.resolve(secondTarget); assert.equal(area.runtime.currentHp, 100);

// Upcasting changes the audited formula or number of separate attacks, not both.
const disintegrate = c(); disintegrate.runtime.spellSlotsTotal = [4,3,3,3,2,1,1,1,1]; disintegrate.runtime.spellSlotsUsed = Array(9).fill(0);
cast(disintegrate, 'disintegrate', 7); hurt(disintegrate, 0, [Array(13).fill(2)]);
assert.equal(instance(disintegrate).damage!.total, 66); assert.equal(instance(disintegrate).damage!.parts[0].bonus, 40);
const chromatic = c(); cast(chromatic, 'chromatic-orb', 2); attack(chromatic); hit(chromatic);
assert.throws(() => hurt(chromatic, 0, [[1,2,3,4]]), /Choose this spell/);
hurt(chromatic, 0, [[1,2,3,4]], { damageType: 'thunder' }); assert.equal(instance(chromatic).damage!.parts[0].type, 'thunder');
const full = c(); for (let i = 0; i < 40; i++) {advanceTestTurn(full);cast(full, 'fire-bolt');}
const oldestUntouched = full.combat.classState.spellRolls[0].cast.id;
const mostRecent = session(full).cast.id;
advanceTestTurn(full);
cast(full, 'scorching-ray', 2); assert.equal(full.combat.classState.spellRolls.length, 40);
assert.equal(full.runtime.spellSlotsUsed[1], 1);
assert.ok(!full.combat.classState.spellRolls.some(row => row.cast.id === oldestUntouched));
assert.ok(full.combat.classState.spellRolls.some(row => row.cast.id === mostRecent));

const allPending = c();
const held = allPending.resolve({ability: 'cast-spell', spellId: 'scorching-ray', pool: 'regular', slotLevel: 2}).combat;
attack(allPending);
const live = session(allPending);
held.classState.spellRolls = Array.from({length: 40}, (_, index) => ({...structuredClone(live),
  cast: {...live.cast, id: index === 0 ? live.cast.id : crypto.randomUUID()}}));
allPending.character.combat_state_json = JSON.stringify(held);
advanceTestTurn(allPending);
cast(allPending, 'fire-bolt');
assert.equal(allPending.combat.classState.spellRolls.length, 41);
assert.deepEqual(readCombatState(allPending.character.combat_state_json).classState.spellRolls[0], live);

// Pending dice survive unrelated history trimming, source removal and bookkeeping at zero HP.
const pending = c(); cast(pending, 'scorching-ray', 2); attack(pending); hit(pending); hurt(pending);
const frozen = session(pending); for (let i = 0; i < 70; i++) {advanceTestTurn(pending);cast(pending, 'mage-hand');}
assert.equal(pending.combat.classState.spellCasts.some(entry => entry.id === frozen.cast.id), false); assert.deepEqual(session(pending), frozen);
pending.character.features = []; pending.character.spells = []; pending.setHp(0);
pending.resolve({ ability: 'spell-roll-applied', castId: frozen.cast.id, index: 0, damageId: instance(pending).damage!.id, expectedDamageRevision: 1 });
assert.throws(() => empower(pending), /already applied/);
pending.resolve({ ability: 'close-spell-rolls', castId: frozen.cast.id, resolvedOrCancelled: true }); assert.equal(pending.combat.classState.spellRolls.length, 0);
assert.equal(readCombatState(JSON.stringify({ ...pending.combat, classState: { ...pending.combat.classState, spellRolls: undefined } })).classState.spellRolls.length, 0);

// Organizing completed spell work must not consume another class's pending reaction.
const bookkeeping = c({ _classes: [{ class_id: 'sorcerer', level: 17 }, { class_id: 'monk', level: 3 }],
  _features: [...features, 'deflect-missiles'].map(feature_id => ({ feature_id, name: feature_id })) });
bookkeeping.resolve({ ability: 'cast-spell', spellId: 'fireball', pool: 'regular', slotLevel: 3, metamagic: 'careful',
  targets: { targets: [{ name: 'Ally', metamagic: true }], eligibleTargets: true, carefulSavesNow: true, targetNotCharmer: false } });
hurt(bookkeeping, 0, [[1,1,1,1,1,1,1,1]]);
advanceTestTurn(bookkeeping);
const withMissile = bookkeeping.combat, missileId = crypto.randomUUID();
withMissile.classState.monk.missile = { id: missileId, weaponId: 'dagger', attackId: null, damageId: null, outcome: 'pending' };
bookkeeping.character.combat_state_json = JSON.stringify(withMissile);
const ownCast = session(bookkeeping).cast.id, savedTarget = bookkeeping.combat.classState.spellSaves[0].targets[0].saves[0];
bookkeeping.resolve({ ability: 'spell-save-applied', castId: ownCast, index: 0, saveId: savedTarget.id });
assert.equal(bookkeeping.combat.classState.monk.missile!.id, missileId);
bookkeeping.resolve({ ability: 'spell-roll-applied', castId: ownCast, index: 0, damageId: instance(bookkeeping).damage!.id, expectedDamageRevision: 1 });
assert.equal(bookkeeping.combat.classState.monk.missile!.id, missileId);
bookkeeping.resolve({ ability: 'close-spell-saves', castId: ownCast, resolvedOrCancelled: true });
bookkeeping.resolve({ ability: 'close-spell-rolls', castId: ownCast, resolvedOrCancelled: true });
assert.equal(bookkeeping.combat.classState.monk.missile!.id, missileId);
cast(bookkeeping, 'mage-hand'); assert.equal(bookkeeping.combat.classState.monk.missile, null, 'taking another action still ends the immediate return opportunity');

assert.equal(isUnpreparedSpell({ level: 1, is_prepared: 0, is_always_prepared: 0, spellcasting_source: 'wizard' }), true);
assert.equal(isUnpreparedSpell({ level: 0, is_prepared: 0, is_always_prepared: 0, spellcasting_source: 'wizard' }), false);
assert.equal(isUnpreparedSpell({ level: 1, is_prepared: 0, is_always_prepared: 1, spellcasting_source: 'cleric' }), false);
const wizard = c({ _classes: [{ class_id: 'wizard', level: 20 }], _spells: [{ spell_id: 'fireball', spellcasting_source: 'wizard', is_prepared: 0 }, { spell_id: 'fire-bolt', spellcasting_source: 'wizard', is_prepared: 0 }] });
assert.throws(() => cast(wizard, 'fireball', 3), /not prepared/); cast(wizard, 'fire-bolt');
console.log('Spell rolls: paid cast bindings, independent rays/beams, criticals, raw dice, Empowered ownership/cost/shared limit, original history, typed target reductions and preparation passed');
