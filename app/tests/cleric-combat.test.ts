import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { clericFeatures, clericProfiles, CHANNEL_RESOURCE, clericSaveDC, destroyUndeadCR, type ClericAbility } from '../shared/cleric-combat.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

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
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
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

type Fixture=ReturnType<typeof fixture>;
const make=(level:number,abilities:ClericAbility[],extra:Record<string,unknown>={},other:Array<{class_id:string;level:number}>=[])=>fixture([{class_id:'cleric',level},...other],['channel-divinity-1-rest',...abilities.map((ability)=>clericFeatures[ability]),...(level>=5?['destroy-undead-cr-1-2-or-below']:[])],extra);
const area=(c:Fixture,ability:'turn-undead'|'radiance-dawn'|'charm-animals'|'orders-demand',targets:Extract<ClassCombatSelection,{ability:'turn-undead'}>['targets'],rolls?:number[])=>{
  c.resolve({ability,eligibleTargets:true,targets,rolls});return c.combat.classState.cleric.areas.at(-1)!;
};
const save=(c:Fixture,effectId:string,index:number,result:'passed'|'failed'|'immune'|'roll',extra={})=>c.resolve({ability:'channel-save',effectId,index,result,...extra});
const current=(c:Fixture)=>c.combat.classState.cleric;
const used=(c:Fixture)=>c.runtime.featureResources[CHANNEL_RESOURCE]?.used??0;
for(const [level,max] of [[1,0],[2,1],[5,1],[6,2],[17,2],[18,3],[20,3]]) {
  const c=make(level,['turn-undead']);assert.equal(c.runtime.featureResources[CHANNEL_RESOURCE]?.max??0,max);
}
const multi=make(6,['turn-undead'],{},[{class_id:'paladin',level:4}]);
assert.equal(multi.runtime.featureResources[CHANNEL_RESOURCE].max,2);
assert.equal(Object.keys(multi.runtime.featureResources).filter((id)=>id.includes('channel-divinity')).length,1);
for(const [key,p] of Object.entries(clericProfiles)) {
  const low=make(p.level-1,[key as ClericAbility]);
  const choice=key==='divine-intervention'?{ability:key,request:'Aid'}:key==='preserve-life'?{ability:key,eligibleTargets:true,targets:[{name:'Ally',amount:1,hp:0,maxHp:10}]}:key==='balm-peace'?{ability:key,eligibleMovement:true,targets:[{name:'Ally'}]}:{ability:key,eligibleTargets:true,targets:[]};
  assert.throws(()=>low.resolve(choice as ClassCombatSelection),/class ability|cleric feature/);
}
for(const [level,threshold] of [[4,null],[5,0.5],[7,0.5],[8,1],[11,2],[14,3],[17,4],[20,4]] as const)assert.equal(destroyUndeadCR(make(level,['turn-undead']).character),threshold);
assert.equal(destroyUndeadCR(make(5,['turn-undead'],{},[{class_id:'fighter',level:12}]).character),0.5);
const turn=make(5,['turn-undead']);
assert.throws(()=>area(turn,'turn-undead',[{name:'Living',creature:'other'}]),/only targets undead/);assert.equal(used(turn),0);
const turned=area(turn,'turn-undead',[{name:'Skeleton',creature:'undead',cr:0.25},{name:'Strong',creature:'undead',cr:1},{name:'Unknown',creature:'undead'},{name:'Immune',creature:'undead'}]);
assert.equal(turned.dc,clericSaveDC(turn.character));assert.equal(used(turn),1);
save(turn,turned.id,0,'failed');save(turn,turned.id,1,'failed');save(turn,turned.id,2,'failed');save(turn,turned.id,3,'immune');
assert.deepEqual(current(turn).areas[0].targets.map((t)=>t.outcome),['destroyed','turned','turned','none']);
turn.resolve({ability:'channel-target-end',effectId:turned.id,index:2,reason:'applied'});
turn.resolve({ability:'channel-target-cr',effectId:turned.id,index:2,cr:0.5});
assert.equal(current(turn).areas[0].targets[2].outcome,'destroyed');assert.equal(current(turn).areas[0].targets[2].applied,false);
assert.throws(()=>save(turn,turned.id,0,'failed'),/no longer pending/);
turn.resolve({ability:'channel-target-end',effectId:turned.id,index:1,reason:'damaged'});assert.equal(current(turn).areas[0].targets[1].outcome,'ended');assert.equal(used(turn),1);
assert.throws(()=>area(turn,'turn-undead',[]),/remaining|exceed|exhaust|available/);

const light=make(6,['radiance-dawn']);
const dawn=area(light,'radiance-dawn',Array.from({length:6},(_,i)=>({name:`Target ${i}`})),[9,10]);assert.equal(dawn.damage,25);
save(light,dawn.id,0,'passed');save(light,dawn.id,1,'passed',{damageModifier:'resistant'});save(light,dawn.id,2,'failed',{damageModifier:'vulnerable'});save(light,dawn.id,3,'immune');
assert.deepEqual(current(light).areas[0].targets.slice(0,4).map((t)=>t.damage),[12,6,50,0]);
assert.throws(()=>save(light,dawn.id,4,'roll',{mode:'advantage',rolls:[1]}),/every die/);
save(light,dawn.id,4,'roll',{rolls:[1],bonus:100});assert.equal(current(light).areas[0].targets[4].save,'passed','natural 1 is not an automatic failed save');
light.setHp(0);light.resolve({ability:'cleric-time',minutes:60});save(light,dawn.id,5,'roll',{mode:'disadvantage',rolls:[20,1],bonus:-100});
assert.equal(current(light).areas[0].targets[5].save,'failed');assert.equal(used(light),1,'resolving saved damage receipts spends no second use');

const nature=make(2,['charm-animals']);
assert.throws(()=>area(nature,'charm-animals',[{name:'Undead',creature:'undead'}]),/beasts or plants/);
assert.throws(()=>area(nature,'charm-animals',[{name:'Wolf',creature:'beast'},{name:'wolf',creature:'beast'}]),/only once/);
const charm=area(nature,'charm-animals',[{name:'Wolf',creature:'beast'},{name:'Tree',creature:'plant'}]);
save(nature,charm.id,0,'failed');nature.setHp(0);save(nature,charm.id,1,'failed');assert.equal(current(nature).areas[0].targets[0].outcome,'charmed','caster incapacitation does not end this charm');
nature.resolve({ability:'cleric-time',minutes:1});assert.ok(current(nature).areas[0].targets.every((t)=>t.outcome==='ended'));
const order=make(2,['orders-demand']);const demand=area(order,'orders-demand',[{name:'Guard'}]);save(order,demand.id,0,'failed',{dropHeld:true});
assert.equal(current(order).areas[0].targets[0].dropped,true);order.resolve({ability:'next-turn'});assert.equal(current(order).areas[0].targets[0].outcome,'charmed');
order.resolve({ability:'start-own-turn'});assert.equal(current(order).areas[0].targets[0].outcome,'charmed');order.resolve({ability:'next-turn'});assert.equal(current(order).areas[0].targets[0].outcome,'ended');

const life=make(6,['preserve-life'],{max_hp:41,current_hp:10});
const allocate=(targets:Extract<ClassCombatSelection,{ability:'preserve-life'}>['targets'])=>life.resolve({ability:'preserve-life',eligibleTargets:true,targets});
assert.throws(()=>allocate([{name:'Self',self:true,amount:11,hp:0,maxHp:1000}]),/half/);assert.equal(life.runtime.currentHp,10);assert.equal(used(life),0);
assert.throws(()=>allocate([{name:'Ally',amount:5,hp:0,maxHp:100,creature:'undead'}]),/undead or constructs/);
assert.throws(()=>allocate([{name:'Ally',amount:20,hp:0,maxHp:100},{name:'Other',amount:20,hp:0,maxHp:100}]),/five times/);
assert.throws(()=>allocate([{name:'A',self:true,amount:1},{name:'B',self:true,amount:1}]),/only once/);
allocate([{name:'Self',self:true,amount:10},{name:'Ally',amount:15,hp:0,maxHp:30}]);
assert.equal(life.runtime.currentHp,20);assert.equal(used(life),1);assert.deepEqual(current(life).healing[0].targets.map((t)=>t.applied),[true,false]);
life.resolve({ability:'channel-healing-applied',effectId:current(life).healing[0].id,index:1});assert.equal(current(life).healing.length,0);
const peace=make(2,['balm-peace'],{ability_scores_json:'{"str":10,"dex":10,"con":10,"int":10,"wis":6,"cha":10}'});
assert.throws(()=>peace.resolve({ability:'balm-peace',eligibleMovement:true,targets:[{name:peace.character.name}]}),/other creatures/);
peace.resolve({ability:'balm-peace',eligibleMovement:true,targets:Array.from({length:40},(_,i)=>({name:`Ally ${i}`,rolls:[1,1]}))});
assert.ok(current(peace).healing[0].targets.every((t)=>t.amount===1));assert.equal(peace.combat.history[0].rows.length,40);assert.equal(used(peace),1);

const failed=make(10,['divine-intervention']);failed.resolve({ability:'divine-intervention',request:'Save the village',roll:11});
assert.equal(current(failed).intervention.waitForRest,true);assert.equal(used(failed),0);
failed.resolve({ability:'cleric-time',minutes:10080});assert.throws(()=>failed.resolve({ability:'divine-intervention',request:'Again',roll:1}),/not recovered/);
const success=make(10,['divine-intervention']);success.resolve({ability:'divine-intervention',request:'Aid',roll:10});assert.equal(current(success).intervention.secondsLeft,604800);
success.resolve({ability:'intervention-ruling',attemptId:current(success).intervention.attempt!.id,ruling:'The deity dispels the curse'});
assert.throws(()=>success.resolve({ability:'intervention-ruling',attemptId:current(success).intervention.attempt!.id,ruling:'Again'}),/pending successful/);
success.resolve({ability:'cleric-time',minutes:10079});assert.equal(current(success).intervention.secondsLeft,60);
assert.throws(()=>success.resolve({ability:'divine-intervention',request:'Too soon'}),/not recovered/);
success.resolve({ability:'cleric-time',minutes:1});success.resolve({ability:'divine-intervention',request:'After seven days',roll:1});assert.equal(current(success).intervention.secondsLeft,604800);
const high=make(20,['divine-intervention']);high.resolve({ability:'divine-intervention',request:'Aid'},()=>{throw Error('Do not roll at level 20');});
assert.equal(current(high).intervention.attempt!.roll,null);assert.equal(current(high).intervention.attempt!.success,true);assert.equal(used(high),0);
const charmedCaster=make(2,['radiance-dawn']);charmedCaster.resolve({ability:'apply-self-effect',name:'Charm',kind:'spell',conditions:['charmed']});
assert.throws(()=>area(charmedCaster,'radiance-dawn',[{name:'Enemy'}]),/charming you/);assert.equal(used(charmedCaster),0);
charmedCaster.resolve({ability:'radiance-dawn',eligibleTargets:true,targetNotCharmer:true,targets:[{name:'Enemy'}]});assert.equal(used(charmedCaster),1);
const friendly=make(2,['charm-animals']);friendly.resolve({ability:'charm-animals',eligibleTargets:true,targets:[{name:'Wolf',creature:'beast'}],friendlyTo:['Ally']});
assert.deepEqual(current(friendly).areas[0].friendlyTo,['Ally']);
console.log('Cleric rules: shared pool/levels, independent saves/destruction, duration/damage endings, healing caps, 40-target dice, failed rollback and intervention cooldown passed');


