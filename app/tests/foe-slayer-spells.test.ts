import {grantSurgeAction} from '../shared/surge-actions.js';
import { FOE_SLAYER as FS,type FoeSlayerChoice } from '../shared/foe-slayer-state.js';
import { FAVORED_ENEMY_FEATURES as FEATURES,FAVORED_FOE as FF,FAVORED_FOE_CHOICE } from '../shared/ranger-feature-choice.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { desktopSpellSettlement } from '../server/desktop-spell-settlement.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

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
    _spells: ['thorn-whip','hunters-mark','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 3, 3, 3], spellSlotsUsed: [0, 0, 0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    edit(patch: Partial<typeof character>) { character = { ...character, ...patch }; },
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



const actor=(extra={})=>fixture([{class_id:'ranger',level:20}],[...FEATURES,FS],{race_id:'human',background_id:'soldier',...extra});
type Actor=ReturnType<typeof actor>;
const target={target:'Dragon',type:'dragon' as const,confirmed:true as const};
const choice:FoeSlayerChoice={source:'enemy',enemy:target,beforeEffects:true};
const weapon=(kind:'attack'|'damage'='damage',extra={}):ClassCombatSelection=>({ability:'weapon-roll',weaponId:'rapier',kind,options:{},hit:true,context:{attackTarget:{target:'Dragon',creature:true}},...extra});
const configure=(c:Actor)=>c.resolve({ability:'configure-favored-enemy',level:1,choice:{kind:'type',type:'dragon'},speaks:false});
const next=(c:Actor)=>{c.resolve({ability:'next-turn'});c.resolve({ability:'start-own-turn'});};
const after=(c:Actor,id:string,input=choice)=>c.resolve({ability:'foe-slayer-after',rollId:id,choice:input});
// Druidic Warrior grants these druid cantrips as ranger spells; ranger level stays 20.
const caster=(extra={})=>actor({_features:[...FEATURES,FS,'tcoe2020--fighting-style-druidic-warrior'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thorn-whip','poison-spray'].map(spell_id=>({spell_id,is_prepared:1,casting_origin:'feature',spellcasting_source:'ranger'})),...extra});
const cast=(c:Actor,spellId='thorn-whip',wildActionId?:string)=>{c.resolve({ability:'cast-spell',spellId,wildActionId});return c.combat.classState.spellRolls.at(-1)!.cast.id;};
const instance=(c:Actor,castId:string,index=0)=>c.combat.classState.spellRolls.find(s=>s.cast.id===castId)!.instances[index];
const attack=(c:Actor,castId:string,extra={})=>c.resolve({ability:'spell-roll-attack',castId,index:0,target:'Dragon',rolls:[10],...extra});
const hit=(c:Actor,castId:string,index=0)=>c.resolve({ability:'spell-roll-outcome',castId,index,attackId:instance(c,castId,index).attack!.id,outcome:'hit'});
const damage=(c:Actor,castId:string,extra={})=>c.resolve({ability:'spell-roll-damage',castId,index:0,rolls:[[2,2,2,2]],...extra});
const native = (c: Actor, castId: string) => {
  const state = c.combat;
  return desktopSpellSettlement(c.character, state, state.classState.spellRolls.find(row => row.cast.id === castId)!.cast);
};
for(const score of [3,8,10,18]){
 const c=caster({ability_scores_json:JSON.stringify({str:18,dex:14,con:14,int:14,wis:score,cha:14})});configure(c);const bonus=Math.floor((score-10)/2),id=cast(c);
 assert.equal(native(c,id).attackOptions?.foeSlayer?.wisdom,bonus);
 assert.deepEqual(native(c,id).attackOptions?.foeSlayer?.enemies[0].choice,{kind:'type',type:'dragon'});
 attack(c,id,{mode:'advantage',rolls:[2,12],foeSlayer:choice});const a=instance(c,id).attack!;
 assert.equal(a.total,12+c.combat.classState.spellRolls[0].profile.attackBonus+bonus);assert.equal(a.foeSlayer!.timing,'before');hit(c,id);assert.equal(native(c,id).ranger,undefined);assert.throws(()=>damage(c,id,{foeSlayer:choice}),/share one use/);damage(c,id);
 next(c);const second=cast(c);attack(c,second);const original=instance(c,second).attack!;
 assert.equal(native(c,second).ranger?.[0].windows[0].rollId,original.id);
 const amended=after(c,original.id).combat.history[0];
 assert.equal(instance(c,second).attack!.total,original.total+bonus);assert.equal(instance(c,second).attack!.id,amended.id);assert.deepEqual(instance(c,second).attack!.dice,[10]);
 assert.throws(()=>c.resolve({ability:'spell-roll-outcome',castId:second,index:0,attackId:original.id,outcome:'hit'}),/no longer pending/);hit(c,second);damage(c,second);
 assert.throws(()=>c.resolve(weapon('damage',{foeSlayer:choice})),/share one use/);
 next(c);const third=cast(c);attack(c,third);hit(c,third);
 assert.equal(native(c,third).ranger?.[0].slayer?.wisdom,bonus);
 const before=damage(c,third).combat.history[0];
 assert.deepEqual(native(c,third).ranger?.[0].windows.map(row=>[row.kind,row.rollId]),[['damage',before.id]]);
 const final=after(c,before.id).combat.history[0];
 assert.equal(final.total,8+bonus);assert.equal(instance(c,third).damage!.total,8+bonus);assert.equal(instance(c,third).damage!.revision,2);assert.equal(instance(c,third).damage!.parts[0].bonus,bonus);
 assert.equal(c.combat.history.find(r=>r.id===before.id)!.total,8);assert.throws(()=>c.resolve({ability:'spell-roll-applied',castId:third,index:0,damageId:before.id,expectedDamageRevision:1}),/changed/);
 c.resolve({ability:'spell-roll-applied',castId:third,index:0,damageId:before.id,expectedDamageRevision:2});
}
const crit=caster();configure(crit);const criticalCast=cast(crit);attack(crit,criticalCast,{rolls:[20]});damage(crit,criticalCast,{rolls:[[1,1,1,1,1,1,1,1]],foeSlayer:choice});assert.equal(instance(crit,criticalCast).damage!.total,10);assert.equal(instance(crit,criticalCast).damage!.parts[0].dice.length,8);
const nat=caster();configure(nat);const natId=cast(nat);attack(nat,natId,{rolls:[1]});after(nat,instance(nat,natId).attack!.id);assert.equal(instance(nat,natId).outcome,'miss');assert.throws(()=>hit(nat,natId),/no longer pending/);
const zero=caster({ability_scores_json:'{"str":18,"dex":14,"con":14,"int":14,"wis":3,"cha":14}'});configure(zero);const z=cast(zero,'thorn-whip');attack(zero,z);hit(zero,z);damage(zero,z,{rolls:[[1,1,1,1]],foeSlayer:choice});assert.equal(instance(zero,z).damage!.total,0);
next(zero);const z2=cast(zero,'thorn-whip');attack(zero,z2);hit(zero,z2);const zeroroll=damage(zero,z2,{rolls:[[1,1,1,1]]}).combat.history[0];after(zero,zeroroll.id);assert.equal(instance(zero,z2).damage!.total,0);
const multi=caster();configure(multi);const beams=cast(multi,'thorn-whip');attack(multi,beams,{foeSlayer:choice});const granted=multi.combat,grantId=crypto.randomUUID();grantSurgeAction(granted,grantId);multi.character.combat_state_json=JSON.stringify(granted);const otherCast=cast(multi,'thorn-whip',grantId);assert.throws(()=>attack(multi,otherCast,{foeSlayer:choice}),/share one use/);
const applied=caster();configure(applied);const aId=cast(applied);attack(applied,aId);hit(applied,aId);const aDamage=damage(applied,aId).combat.history[0];applied.resolve({ability:'spell-roll-applied',castId:aId,index:0,damageId:aDamage.id,expectedDamageRevision:1});assert.throws(()=>after(applied,aDamage.id),/effects were already/);
const closed=caster();configure(closed);const cId=cast(closed);attack(closed,cId);const old=instance(closed,cId).attack!.id;closed.resolve({ability:'close-spell-rolls',castId:cId,resolvedOrCancelled:true});assert.throws(()=>after(closed,old),/closed/);
const stale=caster();configure(stale);const st=cast(stale);attack(stale,st);const staleId=instance(stale,st).attack!.id;next(stale);assert.throws(()=>after(stale,staleId),/this own turn|window is closed/);
const spellSave=caster();configure(spellSave);const save=cast(spellSave,'poison-spray');assert.throws(()=>damage(spellSave,save,{foeSlayer:choice}),/saving throw/);
const wrong=caster();configure(wrong);const wrongId=cast(wrong);assert.throws(()=>attack(wrong,wrongId,{target:'Other',foeSlayer:choice}),/actual attack target/);
const markChoice={choice_id:FAVORED_FOE_CHOICE,owner_type:'class_feature',owner_id:FF,option_type:'class_feature',option_id:FF,class_id:'ranger',level:1};
const marked=caster({_features:[FS,FF].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[markChoice]});const m=cast(marked);attack(marked,m);hit(marked,m);
assert.equal(native(marked,m).ranger?.[0].favored?.markDamage,true);
assert.equal(native(marked,m).ranger?.[0].slayer?.newMark,true);
assert.equal(native(marked,m).ranger?.[0].slayer?.markTarget,undefined);
assert.throws(()=>after(marked,instance(marked,m).attack!.id,{source:'mark',beforeEffects:true}),/mark recorded/);
damage(marked,m,{favoredFoe:{mode:'mark',addDamage:true,firstHitThisTurn:true},foeSlayer:{source:'mark',beforeEffects:true},rolls:[[2,2,2,2],[2]]});assert.equal(instance(marked,m).damage!.total,12);assert.equal(instance(marked,m).damage!.foeSlayer!.markId,marked.combat.classState.favoredFoe!.id);
next(marked);const m2=cast(marked);attack(marked,m2);after(marked,instance(marked,m2).attack!.id,{source:'mark',beforeEffects:true});assert.ok(instance(marked,m2).attack!.foeSlayer!.markId);
const lateMarked=caster({_features:[FS,FF].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[markChoice]});const lm=cast(lateMarked);attack(lateMarked,lm);hit(lateMarked,lm);const lateDamage=damage(lateMarked,lm,{favoredFoe:{mode:'mark',addDamage:false},rolls:[[2,2,2,2]]}).combat.history[0];after(lateMarked,lateDamage.id,{source:'mark',beforeEffects:true});assert.equal(instance(lateMarked,lm).damage!.total,10);assert.equal(instance(lateMarked,lm).damage!.foeSlayer!.markId,lateMarked.combat.classState.favoredFoe!.id);assert.equal(instance(lateMarked,lm).damage!.foeSlayer!.spell!.castId,lm);
const history=caster();configure(history);const h=cast(history);attack(history,h);const hId=instance(history,h).attack!.id;for(let i=0;i<24;i++)history.resolve(weapon('attack',{context:{}}));assert.ok(!history.combat.history.some(row=>row.id===hId));after(history,hId);assert.equal(instance(history,h).attack!.foeSlayer!.timing,'after');
console.log('PASS Foe Slayer spell rules: before/after attack and damage, synchronized versioned spell results, original dice and history, critical/natural 1, signed/zero Wisdom, shared weapon/spell use, actual enemy/mark, stale/applied/closed records, saves excluded and atomic failure');
ruleDb.close();db.close();
