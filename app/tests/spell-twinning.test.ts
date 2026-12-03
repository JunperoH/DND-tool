const advanceTestTurn=(actor:{resolve:(selection:{ability:'next-turn'|'start-own-turn'})=>unknown})=>{actor.resolve({ability:'next-turn'});actor.resolve({ability:'start-own-turn'});};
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

import { twinEligibility } from '../shared/spell-twin-choice.js';
import { prepareCastMetamagic } from '../shared/spell-metamagic.js';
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




const c = (cls = 'warlock', level = 5, spells = ['arms-of-hadar'], extra = {}) => fixture([{ class_id: cls, level }], [], {
  _spells: spells.map(spell_id => ({ spell_id, spellcasting_source: cls, is_prepared: 1 })), ...extra });
const session = (f: ReturnType<typeof c>) => f.combat.classState.spellRolls.at(-1)!;
const cast = (f: ReturnType<typeof c>, spellId: string, level: number, extra = {}) => {
  f.runtime.spellSlotsTotal = [4,3,3,3,3,3,3,3,3]; f.runtime.spellSlotsUsed = Array(9).fill(0);
  return f.resolve({ ability: 'cast-spell', spellId, ...(level ? { pool: 'regular' as const, slotLevel: level } : {}), ...extra });
};
const damage = (f: ReturnType<typeof c>, rolls: number[][], index = 0) => f.resolve({ ability: 'spell-roll-damage', castId: session(f).cast.id, index, rolls });

const twin = { targets: ['Alpha', 'Beta'] as [string, string], eligibleCreatures: true as const };
const font = 'rule:sorcerer:font-of-magic';
const sorcerer = (level=20, spells=['haste','chromatic-orb','mind-spike','hold-person','eldritch-blast'], extra={}) => c('sorcerer',level,spells,{
  _features: ['font-of-magic','metamagic-1','metamagic-2','metamagic-twinned-spell','metamagic-empowered-spell','tcoe2020--sorcerer-metamagic-seeking-spell'].map(feature_id=>({feature_id,name:feature_id})),
  _rule_choices: ['metamagic-twinned-spell','metamagic-empowered-spell','tcoe2020--sorcerer-metamagic-seeking-spell'].map((option_id,i)=>({choice_id:`choice--core--metamagic--${i<2?3:10}`,owner_type:'class_feature',owner_id:i<2?'metamagic-1':'metamagic-2',class_id:'sorcerer',option_type:'class_feature',option_id,level:i<2?3:10})),
  feature_resources_json: JSON.stringify({[font]:{name:'Sorcery Points',max:20,used:0,recharge:'long'}}), ...extra,
});
const twinCast = (f:ReturnType<typeof c>,spell:string,level:number,extra={})=>cast(f,spell,level,{metamagic:'twinned',twin,...extra});
const haste=sorcerer(); twinCast(haste,'haste',5);
assert.equal(haste.runtime.featureResources[font].used,5); assert.equal(haste.runtime.spellSlotsUsed[4],1);
assert.equal(haste.combat.concentration,'haste'); assert.deepEqual(haste.combat.classState.spellTwins[0].targets.map(t=>t.name),twin.targets);
assert.equal(haste.combat.classState.spellCasts[0].castLevel,5); assert.equal(haste.combat.classState.spellSaves.length,0);
assert.throws(()=>twinCast(sorcerer(),'haste',3,{twin:{...twin,targets:['Alpha','alpha']}}));
assert.throws(()=>twinCast(sorcerer(),'haste',3,{twin:undefined}),/two different/i);
assert.throws(()=>twinCast(sorcerer(),'haste',3,{metamagic:'subtle'}),/require Twinned/i);
assert.throws(()=>twinCast(sorcerer(20,undefined,{_rule_choices:[]}), 'haste',3),/eligible Metamagic/i);
const empty=sorcerer(); empty.runtime.featureResources[font].used=20;
assert.throws(()=>twinCast(empty,'haste',3)); assert.equal(empty.runtime.spellSlotsUsed[2],0); assert.equal(empty.combat.classState.spellTwins.length,0);

for (const [id,level,error] of [['fire-bolt',0,'twinObject'],['disintegrate',6,'twinObject'],['enlarge-reduce',2,'twinObject'],['shield',1,'twinSelf'],['lightning-lure',0,'twinSelf'],['magic-missile',1,'twinMultiple'],['scorching-ray',2,'twinMultiple'],['dragon-breath',2,'twinMultiple'],['ice-knife',1,'twinMultiple'],['true-strike',0,'twinUnknown']] as const) {
  assert.equal(twinEligibility(rules.spell(id)!,level,20),error,id);
}
for (const id of 'animal-friendship charm-person command heroism longstrider blindness-deafness enhance-ability hold-person invisibility tasha-mind-whip banishment charm-monster elemental-bane hold-monster'.split(' ')) {
  const spell=rules.spell(id)!; assert.ok(spell,id); assert.equal(twinEligibility(spell,spell.level,20),null,id); assert.equal(twinEligibility(spell,spell.level+1,20),'twinMultiple',id);
}
for (const level of [3,4,5,11,17]) assert.equal(twinEligibility(rules.spell('eldritch-blast')!,0,level),level<5?null:'twinMultiple');
const low=sorcerer(3); twinCast(low,'eldritch-blast',0); assert.equal(session(low).instances.length,2); assert.equal(low.runtime.featureResources[font].used,1); assert.equal(low.runtime.spellSlotsUsed.every(v=>v===0),true);
assert.throws(()=>twinCast(sorcerer(5),'eldritch-blast',0),/multiple creatures/i);

// Independent attacks retain one cast's target/type choices and shared followup budgets.
const orb=sorcerer(); twinCast(orb,'chromatic-orb',1); const orbId=session(orb).cast.id;
assert.deepEqual(session(orb).instances.map(i=>i.target),twin.targets);
assert.throws(()=>orb.resolve({ability:'spell-roll-attack',castId:orbId,index:0,target:'Third',rolls:[20]}),/original twin/);
orb.resolve({ability:'spell-roll-attack',castId:orbId,index:0,target:'Alpha',rolls:[20]});
orb.resolve({ability:'spell-roll-damage',castId:orbId,index:0,damageType:'cold',rolls:[Array(6).fill(2)]});
orb.resolve({ability:'spell-roll-attack',castId:orbId,index:1,target:'Beta',rolls:[1]});
let second=session(orb).instances[1].attack!;
orb.resolve({ability:'spell-seek',castId:orbId,index:1,attackId:second.id,dieIndex:0,roll:15}); second=session(orb).instances[1].attack!;
orb.resolve({ability:'spell-roll-outcome',castId:orbId,index:1,attackId:second.id,outcome:'hit'});
assert.throws(()=>orb.resolve({ability:'spell-roll-damage',castId:orbId,index:1,damageType:'fire',rolls:[[1,2,3]]}),/same chosen/);
orb.resolve({ability:'spell-roll-damage',castId:orbId,index:1,damageType:'cold',rolls:[[1,2,3]]});
const firstDamage=session(orb).instances[0].damage!;
orb.resolve({ability:'spell-empower',castId:orbId,index:0,damageId:firstDamage.id,expectedDamageRevision:1,dice:[{part:0,die:0}],rolls:[5]});
assert.equal(session(orb).instances[0].damage!.total,15); assert.equal(session(orb).instances[1].damage!.total,6);
assert.equal(orb.runtime.featureResources[font].used,4); assert.equal(orb.runtime.spellSlotsUsed[0],1);

// Saving-throw damage uses one shared roll, then each target's own save and reductions.
const mind=sorcerer(); twinCast(mind,'mind-spike',4); const mindId=session(mind).cast.id;
assert.equal(session(mind).instances.length,1); assert.equal(mind.combat.classState.spellSaves[0].targets.length,2);
damage(mind,[Array(5).fill(2)]);
assert.throws(()=>mind.resolve({ability:'spell-save-add-target',castId:mindId,name:'Third',eligibleTarget:true}),/two original/);
for (const index of [0,1]) {
  mind.resolve({ability:'spell-target-save',castId:mindId,index,number:1,saveAbility:'wis',result:index?'failed':'passed',resolvedWithRequiredMode:true});
  const save=mind.combat.classState.spellSaves[0].targets[index].saves[0], roll=session(mind).instances[0].damage!;
  mind.resolve({ability:'spell-save-damage',castId:mindId,index,saveId:save.id,mode:'base',groups:[{type:'psychic',amount:10}],sourceRoll:{id:roll.id,revision:1},damageUsesThisSave:true});
  assert.equal(mind.combat.classState.spellSaves[0].targets[index].saves[0].damage!.total,index?10:5);
}
const held=sorcerer(); twinCast(held,'hold-person',2); assert.equal(held.combat.classState.spellSaves[0].targets.length,2);
assert.throws(()=>twinCast(sorcerer(),'hold-person',3),/multiple creatures/);

// Receipts remain usable after source removal or incapacitation, without restoring effects or charging again.
const paid=haste.combat.classState.spellTwins[0].cast.id; haste.setHp(0); haste.character.features=[];
haste.resolve({ability:'spell-twin-effect',castId:paid,index:0,note:'Speed doubled and +2 AC recorded',appliedOnTarget:true});
assert.throws(()=>haste.resolve({ability:'spell-twin-effect',castId:paid,index:0,note:'Again',appliedOnTarget:true}),/already recorded/);
assert.equal(haste.runtime.featureResources[font].used,5); assert.equal(haste.runtime.currentHp,0);
haste.resolve({ability:'spell-twin-effect',castId:paid,index:1,note:'Target declined the spell',appliedOnTarget:true});
assert.equal(combatStateSchema.parse(haste.combat).classState.spellTwins[0].targets[1].note,'Target declined the spell');
haste.resolve({ability:'close-spell-twin',castId:paid,resolvedOrCancelled:true}); assert.equal(haste.combat.classState.spellTwins.length,0);
assert.equal(haste.combat.concentration,'');
assert.equal(prepareCastMetamagic(sorcerer().character,rules.spell('haste')!,'twinned',{castLevel:7,twin}).cost,7);

const staged=sorcerer(20,['mental-prison']); twinCast(staged,'mental-prison',6); const stagedId=session(staged).cast.id;
assert.equal(session(staged).profile.kind,'manual'); assert.deepEqual(session(staged).instances.map(i=>i.target),twin.targets);
for (const index of [0,1]) staged.resolve({ability:'spell-manual-damage',castId:stagedId,index,effect:'Mental Prison damaged its target',damageTriggered:true,groups:[{type:'psychic',amount:5+index}]});
assert.throws(()=>staged.resolve({ability:'spell-manual-next',castId:stagedId,expectedCount:2}),/which twin/);
staged.resolve({ability:'spell-manual-next',castId:stagedId,expectedCount:2,twinTarget:1}); assert.equal(session(staged).instances[2].target,'Beta');
staged.resolve({ability:'spell-target-save',castId:stagedId,index:0,number:1,saveAbility:'int',result:'failed',resolvedWithRequiredMode:true});
const wrong=session(staged).instances[1].damage!, firstSave=staged.combat.classState.spellSaves[0].targets[0].saves[0];
assert.throws(()=>staged.resolve({ability:'spell-save-damage',castId:stagedId,index:0,saveId:firstSave.id,mode:'base',sourceRoll:{id:wrong.id,revision:1},groups:[{type:'psychic',amount:6}],damageUsesThisSave:true}),/other twin/);
const poison=sorcerer(20,['ray-of-sickness']); twinCast(poison,'ray-of-sickness',1); const poisonId=session(poison).cast.id;
assert.throws(()=>poison.resolve({ability:'spell-target-save',castId:poisonId,index:0,number:1,saveAbility:'con',result:'failed',resolvedWithRequiredMode:true}),/was hit/);
poison.resolve({ability:'spell-roll-attack',castId:poisonId,index:0,target:'Alpha',rolls:[20]});
poison.resolve({ability:'spell-target-save',castId:poisonId,index:0,number:1,saveAbility:'con',result:'failed',resolvedWithRequiredMode:true});
const full=sorcerer(); twinCast(full,'haste',3); const packed=full.combat;
const priorTwin = packed.classState.spellTwins[0];
packed.classState.spellTwins = Array.from({length:40}, () => ({
  ...structuredClone(priorTwin), cast: {...priorTwin.cast, id: crypto.randomUUID()},
}));
full.character.combat_state_json=JSON.stringify(packed);
const paidPoints=full.runtime.featureResources[font].used;
advanceTestTurn(full);
twinCast(full,'haste',3);
assert.equal(full.combat.classState.spellTwins.length, 41);
assert.deepEqual(full.combat.classState.spellTwins.slice(0, 40), packed.classState.spellTwins);
assert.equal(full.runtime.featureResources[font].used, paidPoints + 3);

console.log('Twinned Spell rules: actual-level costs, creature eligibility, upcast/beam exclusions, two bound attacks, shared type and reroll budget, separate saves, source removal and target effect receipts passed');


const seeingTwin=sorcerer(),seeingState=seeingTwin.combat,seeingSource=crypto.randomUUID();
seeingState.classState.sorcerer.surge={records:[],seeInvisible:{sourceId:seeingSource,seconds:60}};
seeingTwin.character.combat_state_json=JSON.stringify(seeingState);
const seenTwin={...twin,surgeSight:[{sourceId:seeingSource,lineOfSight:true},null]};
twinCast(seeingTwin,'hold-person',2,{twin:seenTwin});
assert.deepEqual(seeingTwin.combat.classState.spellCasts[0].twinSightSources,[seeingSource,null]);
assert.equal(seeingTwin.combat.classState.spellSaves[0].targets[0].surgeSightSourceId,seeingSource);assert.equal(seeingTwin.combat.classState.spellSaves[0].targets[1].surgeSightSourceId,undefined);
advanceTestTurn(seeingTwin);twinCast(seeingTwin,'haste',3,{twin:seenTwin});assert.deepEqual(seeingTwin.combat.classState.spellTwins.at(-1)!.cast.twinSightSources,[seeingSource,null]);
const blindTwin=sorcerer();blindTwin.character.combat_state_json=JSON.stringify(seeingState);blindTwin.resolve({ability:'apply-self-effect',name:'Blind',kind:'other',conditions:['blinded']});assert.throws(()=>twinCast(blindTwin,'haste',3,{twin:seenTwin}),/surge sight/i);
const expired=seeingTwin.combat;expired.classState.sorcerer.surge!.seeInvisible!.seconds=0;seeingTwin.character.combat_state_json=JSON.stringify(expired);
assert.throws(()=>twinCast(seeingTwin,'hold-person',2,{twin:seenTwin}),/surge sight/i);
assert.throws(()=>twinCast(sorcerer(),'haste',3,{twin:seenTwin}),/surge sight/i);
assert.deepEqual(readCombatState(seeingTwin.character.combat_state_json).classState.spellCasts[0].twinSightSources,[seeingSource,null]);
console.log('PASS twin sight: per-target source, save propagation, expiry rejection and retained cast evidence');
