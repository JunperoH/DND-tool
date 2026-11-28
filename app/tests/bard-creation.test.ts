import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne } from '../server/db.js';
import { resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { MOTE, CREATE, ANIMATE, CRESCENDO, creationLimits } from '../shared/bard-creation.js';
import { dancingCannotMove } from '../shared/creation-state.js';
import { bardCombatStats } from '../shared/bard-weapons.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classId: string, level: number, features: string[], charisma = 18) {
  const id = createCharacterRecord(db, { name: 'Effects rules', class_id: classId, level,
    max_hp: 100, current_hp: 100, ability_scores_json: JSON.stringify({ str: 14, dex: 18, con: 14, int: 10, wis: 16, cha: charisma }),
    proficiency_bonus: 2 + Math.floor((level - 1) / 4), weapon_prof_json: '["simple","martial"]',
    _classes: [{ class_id: classId, level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1 }],
    _spells: ['mage-armor', 'light', 'shield', 'healing-word', 'bless'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: level, hitDiceUsed: 0, spellSlotsTotal: [2, 2, 2], spellSlotsUsed: [], pactSlotsTotal: 1, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return { get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2) {
      const command = { type: 'resolveClassAction' as const, selection, expectedRevision: character.revision!, requestId: crypto.randomUUID() };
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failed effect, roll or cure leaves all state unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, temp_hp: runtime.tempHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), feature_resources_json: JSON.stringify(runtime.featureResources) };
      return command.requestId;
    },
  };
}

const features = ['bardic-inspiration-d6', MOTE, CREATE, ANIMATE, CRESCENDO];
const makeItem = (name = 'Chair', size: 'tiny' | 'small' | 'medium' | 'large' | 'huge' = 'small', value = 10) => ({ name, size, value });
const create = (items = [makeItem()], payment: { pool: 'free' } | { pool: 'regular'; level: number } | { pool: 'pact' } = { pool: 'free' }): ClassCombatSelection => ({ ability: 'performance-of-creation', items, payment, supportedSpaceWithin10: true });
const animate = (name = 'Chair'): ClassCombatSelection => ({ ability: 'animating-performance', name, size: 'small', eligibleItemWithin30: true, payment: { pool: 'free' } });
for (const [level, size, count] of [[3,'medium',1],[5,'medium',1],[6,'large',1],[13,'large',1],[14,'huge',4],[20,'huge',4]] as const) {
  const bard = fixture('bard', level, features);
  assert.deepEqual([creationLimits(bard.character).size, creationLimits(bard.character).count], [size,count]);
  bard.resolve(create([makeItem('Sized', size, level >= 14 ? 10000000000 : 20 * level)]));
  assert.equal(bard.combat.classState.bard.creation.items[0].secondsLeft, (2 + Math.floor((level - 1) / 4)) * 3600);
  assert.equal(bard.runtime.featureResources['rule:bard:performance-of-creation'].used,1);
}
const low = fixture('bard', 3, features);
assert.throws(() => low.resolve(create([makeItem('Costly','small',61)])), /limit/);
assert.throws(() => low.resolve(create([makeItem('Large','large')])), /limit/);
low.resolve(create());
assert.throws(() => low.resolve(create()), /resource|remaining|enough|available|exhaust/i);
assert.throws(() => low.resolve(create([makeItem('Other')],{pool:'regular',level:1})), /level 2/);
low.resolve(create([makeItem('Replacement')],{pool:'regular',level:2}));
assert.deepEqual(low.combat.classState.bard.creation.items.map((item)=>item.name),['Replacement']);
assert.equal(low.runtime.spellSlotsUsed[1],1);
assert.throws(() => low.resolve(animate()),/does not have/);
const high = fixture('bard',14,features);
high.resolve(create([makeItem('Stage','huge',1000000),makeItem('Gem','tiny',50000),makeItem('Tool'),makeItem('Food')]));
const items=high.combat.classState.bard.creation.items;
assert.throws(()=>high.resolve(create([makeItem('Excess')],{pool:'regular',level:2})),/previous items/);
assert.throws(()=>high.resolve({...create([makeItem('Another stage','large')],{pool:'regular',level:2}),removeIds:[items[1].id]} as ClassCombatSelection),/larger than Small/);
high.resolve({...create([makeItem('Another stage','medium')],{pool:'regular',level:2}),removeIds:[items[0].id]} as ClassCombatSelection);
assert.equal(high.combat.classState.bard.creation.items.length,4);
assert.equal(creationLimits(fixture('bard',14,features,6).character).count,2);
assert.equal(creationLimits(fixture('bard',14,[CREATE]).character).value,280,'level alone does not grant Creative Crescendo');

const bard=fixture('bard',6,features);
bard.resolve(create());
const created=bard.combat.classState.bard.creation.items[0];
bard.resolve({...animate(),sourceItemId:created.id} as ClassCombatSelection);
assert.equal(bard.combat.classState.bard.creation.dancing!.maxHp,40);
assert.throws(()=>bard.resolve({ability:'dancing-turn',phase:'start'}),/immediately after/);
bard.resolve({ability:'next-turn'});bard.resolve({ability:'dancing-turn',phase:'start'});
assert.throws(()=>bard.resolve({ability:'dancing-attack',target:'Ogre',visibleWithin5:true,rolls:[12]}),/not commanded/);
bard.resolve({ability:'dancing-action',action:'dodge'});
assert.equal(bard.combat.classState.bard.creation.dancing!.dodging,true);
assert.throws(()=>bard.resolve({ability:'dancing-action',action:'dodge'}),/available action/);
bard.resolve({ability:'dancing-turn',phase:'end'});bard.resolve({ability:'start-own-turn'});
const grant=bard.resolve({ability:'bardic-inspiration',target:'Ally',eligibleTarget:true,dancingCommand:{action:'slam'}});
assert.equal(bard.combat.classState.bard.creation.dancing!.order.action,'slam');
assert.equal(bard.runtime.featureResources['rule:bard:bardic-inspiration'].used,1);
assert.equal(bard.combat.classState.bard.grants[0].mote,true);
bard.resolve({ability:'next-turn'});bard.resolve({ability:'dancing-turn',phase:'start'});
const attack=bard.resolve({ability:'dancing-attack',target:'Ogre',visibleWithin5:true,rolls:[20]});
assert.equal(bard.combat.history[0].total,27);
assert.throws(()=>bard.resolve({ability:'dancing-damage',attackId:attack,outcome:'hit',rolls:[4]}),/natural 20/);
bard.resolve({ability:'dancing-damage',attackId:attack,outcome:'critical',rolls:[8,6]});
assert.equal(bard.combat.history[0].total,17,'critical doubles d10, not proficiency');
assert.throws(()=>bard.resolve({ability:'dancing-damage',attackId:attack,outcome:'critical',rolls:[8,6]}),/unresolved/);
const reaction=bard.resolve({ability:'dancing-attack',target:'Ogre',visibleWithin5:true,reaction:true,opportunityConfirmed:true,rolls:[1]});
bard.resolve({ability:'dancing-damage',attackId:reaction,outcome:'miss'});
assert.equal(bard.combat.classState.reactionUsed,false);
assert.throws(()=>bard.resolve({ability:'dancing-attack',target:'Ogre',visibleWithin5:true,reaction:true,opportunityConfirmed:true,rolls:[12]}),/reaction/);
bard.resolve({ability:'dancing-hp',change:'damage',amount:50,damageType:'psychic'});
assert.equal(bard.combat.classState.bard.creation.dancing!.hp,40);
bard.resolve({ability:'dancing-hp',change:'damage',amount:5,damageType:'other'});
assert.equal(bard.runtime.currentHp,100);
bard.resolve({ability:'dancing-condition',condition:'petrified',active:true});
assert.deepEqual(bard.combat.classState.bard.creation.dancing!.conditions,[]);
bard.resolve({ability:'dancing-condition',condition:'stunned',active:true});
assert.equal(bard.combat.classState.bard.creation.dancing!.dodging,false);
assert.throws(()=>bard.resolve({ability:'dancing-speed',target:'Chair',item:true,delta:10,startsTurnWithin10:true}),/incapacitated/);
bard.resolve({ability:'dancing-condition',condition:'stunned',active:false});
bard.resolve({ability:'dancing-turn',phase:'end'});bard.resolve({ability:'start-own-turn'});
bard.character.custom_overrides_json='{"speed":30}';
bard.resolve({ability:'dancing-speed',target:bard.character.name,self:true,delta:10,startsTurnWithin10:true});
assert.equal(bardCombatStats(bard.character,bard.combat).speed,40);
assert.throws(()=>bard.resolve({ability:'dancing-speed',target:bard.character.name,self:true,delta:-10,startsTurnWithin10:true}),/already has/);
bard.resolve({ability:'next-turn'}); assert.equal(bardCombatStats(bard.character,bard.combat).speed,30);
bard.resolve({ability:'apply-self-effect',name:'Stunned bard',kind:'other',conditions:['stunned']});
bard.resolve({ability:'dancing-turn',phase:'start'});
const independent=bard.resolve({ability:'dancing-attack',target:'Ogre',visibleWithin5:true,rolls:[12]});
bard.resolve({ability:'dancing-damage',attackId:independent,outcome:'hit',rolls:[5]});
assert.equal(bard.combat.history[0].total,8,'incapacitated bard does not restrict item to Dodge');
bard.resolve({ability:'use-inspiration',grantId:grant,purpose:'check',base:10,roll:2,secondRoll:7,moteReroll:true,timingConfirmed:true});
assert.equal(bard.combat.history[0].total,17);
assert.deepEqual(bard.combat.history[0].rows[0].dice,[2,7]);
assert.equal(bard.combat.classState.bard.grants.length,0);
bard.resolve({ability:'end-created-item',itemId:created.id,reason:'consumed'});
assert.equal(bard.combat.classState.bard.creation.dancing,null,'removing the created source also removes its animation');

const mote=fixture('bard',3,features);
const die=mote.resolve({ability:'bardic-inspiration',target:'Ally',eligibleTarget:true});
assert.throws(()=>mote.resolve({ability:'use-inspiration',grantId:die,purpose:'attack',base:4,roll:3,timingConfirmed:true}),/attack target/);
assert.throws(()=>mote.resolve({ability:'use-inspiration',grantId:die,purpose:'attack',base:4,roll:3,timingConfirmed:true,moteAttack:{target:'Goblin',nearby:['goblin'],visibleWithin5:true}}),/distinct/);
const thunder=mote.resolve({ability:'use-inspiration',grantId:die,purpose:'attack',base:4,roll:3,timingConfirmed:true,moteAttack:{target:'Goblin',nearby:['Other'],visibleWithin5:true}});
assert.equal(mote.combat.classState.bard.creation.bursts[0].dc,14);
assert.equal(mote.combat.classState.bard.creation.bursts[0].damage,3);
mote.resolve({ability:'mote-thunder-save',burstId:thunder,target:'Goblin',result:'failed'});
assert.throws(()=>mote.resolve({ability:'mote-thunder-save',burstId:thunder,target:'Goblin',result:'passed'}),/pending/);
const save=mote.resolve({ability:'bardic-inspiration',target:'Other ally',eligibleTarget:true});
mote.resolve({ability:'use-inspiration',grantId:save,purpose:'save',base:3,roll:5,timingConfirmed:true});
assert.match(mote.combat.classState.events[0].summaryEn,/9 temporary HP/);
assert.equal(mote.runtime.tempHp,0,'external temporary HP does not change bard HP');
const plain=mote.resolve({ability:'bardic-inspiration',target:'Plain ally',eligibleTarget:true,mote:false});
assert.throws(()=>mote.resolve({ability:'use-inspiration',grantId:plain,purpose:'check',base:4,roll:2,moteReroll:true,secondRoll:5,timingConfirmed:true}),/Only a Mote/);
const choosing=fixture('bard',6,features);
const chosenDie=choosing.resolve({ability:'bardic-inspiration',target:'Ally',eligibleTarget:true});
choosing.resolve({ability:'use-inspiration',grantId:chosenDie,purpose:'check',base:6,roll:8,secondRoll:3,moteReroll:true,moteKeep:'second',timingConfirmed:true});
assert.equal(choosing.combat.history[0].total,9,'the player may intentionally choose either Mote die, including the lower one');
const expiry=fixture('bard',6,features);expiry.resolve(create());expiry.resolve(animate());
expiry.resolve({ability:'bard-social-time',minutes:60});
assert.equal(expiry.combat.classState.bard.creation.dancing,null);
assert.equal(expiry.combat.classState.bard.creation.items[0].secondsLeft,7200);
expiry.resolve({ability:'bard-social-time',minutes:120});assert.equal(expiry.combat.classState.bard.creation.items.length,0);
const lingering = fixture('bard',6,features);
lingering.character.custom_overrides_json = '{"speed":30}';
lingering.resolve(animate());
lingering.resolve({ability:'dancing-speed',target:lingering.character.name,self:true,delta:10,startsTurnWithin10:true});
lingering.resolve({ability:'dancing-condition',condition:'incapacitated',active:true});
assert.equal(dancingCannotMove(lingering.combat.classState.bard.creation.dancing!),false,'incapacitated alone does not reduce movement speed');
lingering.resolve({ability:'dancing-hp',change:'damage',amount:40,damageType:'other'});
assert.equal(lingering.combat.classState.bard.creation.dancing,null);
assert.equal(bardCombatStats(lingering.character,lingering.combat).speed,40,'already-applied turn speed lasts even when its source item ends');
lingering.resolve({ability:'next-turn'});assert.equal(bardCombatStats(lingering.character,lingering.combat).speed,30);
console.log('Creation rules: limits and replacements, resource/slot costs, Mote dice and targets, independent companion turns/reactions, criticals, immunity, speed, source and duration passed');

