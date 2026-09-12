import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { planArcaneRecovery, resolveArcaneRecovery, startWizardDay } from '../shared/wizard-recovery.js';
import { ARCANE_RECOVERY as AR, type ArcaneRecoveryChoice } from '../shared/wizard-state.js';
import { applyCharacterRuntimeAction, type CharacterRuntimeState } from '../shared/character-runtime.js';
import { emptyCombatState } from '../shared/combat.js';
import { characterActionSchema } from '../shared/character-schema.js';
import { calculateMulticlassSpellSlots } from '../src/engine/spell-slots.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
function fixture(classes: Array<{ class_id: string; level: number }>, features: string[], extra: Record<string, unknown> = {}) {
  const id = createCharacterRecord(db, {
    name: 'Arcane Recovery rules', class_id: 'wizard', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}',
    _classes: classes, _features: features.map(feature_id => ({ feature_id, name: feature_id })), ...extra,
  });
  const character = loadCharacterRecord(db, id, false)!;
  const runtime: CharacterRuntimeState = {
    maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!),
  };
  return { character, runtime, setHp(hp: number) { runtime.currentHp = hp; character.current_hp = hp; } };
}

const caster=(level:number,extra={})=>fixture([{class_id:'wizard',level}],[AR],{race_id:'human',background_id:'sage',...extra});
const choice=(level=1,count=1,pool:'regular'|'created'='regular'):ArcaneRecoveryChoice=>({studiedSpellbook:true,slots:[{pool,level,count}]});
const runtime=(c:ReturnType<typeof caster>):CharacterRuntimeState=>{
 const level=c.character.classes.filter(cls=>['wizard','sorcerer'].includes(cls.class_id)).reduce((sum,cls)=>sum+cls.level,0);
 const slots=calculateMulticlassSpellSlots(level);
 return {...c.runtime,spellSlotsTotal:slots,spellSlotsUsed:[...slots],createdSpellSlots:Array.from({length:5},(_,index)=>({total:c.character.classes.some(cls=>cls.class_id==='sorcerer')&&index<2?2:0,used:c.character.classes.some(cls=>cls.class_id==='sorcerer')&&index<2?2:0}))};
};
for(const level of Array.from({length:20},(_,index)=>index+1)){
 const c=caster(level),state=emptyCombatState(),before=runtime(c),budget=Math.ceil(level/2),slots=budget<=5?[{pool:'regular' as const,level:budget,count:1}]:[{pool:'regular' as const,level:5,count:1},{pool:'regular' as const,level:budget-5,count:1}];
 // A 10-point budget uses two level-5 slots in one pool entry.
 if(budget===10)slots.splice(0,2,{pool:'regular',level:5,count:2});
 const input={studiedSpellbook:true as const,slots},plan=planArcaneRecovery(c.character,before,state,input);assert.equal(plan.budget,budget);assert.equal(plan.spent,budget);
 const recovered=resolveArcaneRecovery(c.character,before,state,input,crypto.randomUUID());assert.equal(state.classState.wizard.arcaneUsedDay,1);assert.equal(state.classState.wizard.recoveries[0].spent,budget);assert.equal(recovered.pactSlotsUsed,before.pactSlotsUsed);
 assert.throws(()=>resolveArcaneRecovery(c.character,recovered,state,choice(),crypto.randomUUID()),/already used/);
 applyCharacterRuntimeAction(recovered,{type:'longRest'});assert.throws(()=>planArcaneRecovery(c.character,before,state,choice()),/already used/);
 assert.equal(startWizardDay(c.character,state,1),2);assert.throws(()=>startWizardDay(c.character,state,1),/day changed/);assert.equal(planArcaneRecovery(c.character,before,state,choice()).budget,budget);
}
const mixed=caster(1,{level:20,_classes:[{class_id:'wizard',level:1},{class_id:'sorcerer',level:19}]});const mixedState=emptyCombatState();assert.throws(()=>planArcaneRecovery(mixed.character,runtime(mixed),mixedState,choice(2)),/half the wizard/);
const recovered=resolveArcaneRecovery(mixed.character,runtime(mixed),mixedState,choice(1,1,'created'),crypto.randomUUID());assert.equal(recovered.createdSpellSlots![0].used,1);assert.equal(recovered.spellSlotsUsed[0],4);assert.equal(recovered.createdSpellSlots![1].used,2);
const wizard=caster(4),empty=emptyCombatState(),available=runtime(wizard);
assert.throws(()=>planArcaneRecovery(wizard.character,available,empty,{studiedSpellbook:true,slots:[{pool:'regular',level:1,count:1},{pool:'regular',level:1,count:1}]}),/each spell-slot/);
assert.throws(()=>planArcaneRecovery(wizard.character,{...available,spellSlotsUsed:[0]},empty,choice()),/only expended/);
const removedPool={...available,spellSlotsTotal:[]};
assert.throws(()=>planArcaneRecovery(wizard.character,removedPool,empty,choice()),/currently unavailable/);
const expiredCreated={...available,createdSpellSlots:[{total:0,used:1}]};
assert.throws(()=>planArcaneRecovery(wizard.character,expiredCreated,empty,choice(1,1,'created')),/currently unavailable/);
const fake=caster(4,{_features:[{feature_id:AR,name:'Copy',is_custom:1}]});assert.throws(()=>planArcaneRecovery(fake.character,runtime(fake),empty,choice()),/real feature/);
const low=caster(4,{_classes:[{class_id:'fighter',level:4}]});assert.throws(()=>planArcaneRecovery(low.character,runtime(low),empty,choice()),/real feature/);
const partial=caster(5),partialState=emptyCombatState(),partialResult=resolveArcaneRecovery(partial.character,runtime(partial),partialState,choice(),crypto.randomUUID());assert.equal(partialState.classState.wizard.recoveries[0].spent,1);assert.equal(partialState.classState.wizard.recoveries[0].budget,3);assert.throws(()=>planArcaneRecovery(partial.character,partialResult,partialState,choice()),/already used/);
wizard.setHp(0);assert.throws(()=>planArcaneRecovery(wizard.character,available,empty,choice()),/conscious/);
assert.equal(characterActionSchema.safeParse({type:'shortRest',arcaneRecovery:choice()}).success,false);
for(const slots of [[{pool:'regular',level:6,count:1}],[{pool:'pact',level:1,count:1}],[{pool:'created',level:1,count:0}],[]])assert.equal(characterActionSchema.safeParse({type:'shortRest',arcaneRecovery:{studiedSpellbook:true,slots},requestId:crypto.randomUUID(),expectedRevision:1}).success,false);
const before=JSON.stringify({available,empty});assert.throws(()=>resolveArcaneRecovery(fake.character,available,empty,choice(),crypto.randomUUID()));assert.equal(JSON.stringify({available,empty}),before);
console.log('PASS Arcane Recovery rules: wizard-level rounding, level 1–5 budgets, regular/created pool identity, once per declared game day, no long-rest reset, real source/consciousness, expended-only and schema/atomicity guards');
db.close();
