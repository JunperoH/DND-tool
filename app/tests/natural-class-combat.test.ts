import { DOMAIN_FEATURES } from '../shared/cleric-domain-effects.js';
import { naturalAttackAbility } from '../shared/natural-class-combat.js';
import { BLADE_FLOURISH, PSYCHIC_BLADES } from '../shared/bard-weapons.js';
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
import { UNARMED_STRIKE } from '../shared/martial-arts.js';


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
function fixture(druidLevel = 20, extras: { class_id: string; level: number }[] = [], features: string[] = []) {
  const all = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape, F.beastSpells, F.archdruid, ...features];
  const id = createCharacterRecord(db, { name: 'Form cross attacks', class_id: 'druid', level: druidLevel + extras.reduce((sum, row) => sum + row.level, 0), max_hp: 30, current_hp: 21,
    ability_scores_json: '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":16}',
    _classes: [{ class_id: 'druid', level: druidLevel }, ...extras], _features: all.map(feature_id => ({ feature_id, name: feature_id })),
    _rule_choices: features.includes('metamagic-empowered-spell') ? [{ choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature', owner_id: 'metamagic-1', class_id: 'sorcerer', option_type: 'class_feature', option_id: 'metamagic-empowered-spell', level: 3 }] : [],
    _spells: ['primal-savagery', 'produce-flame', 'thorn-whip', 'fire-bolt', 'shatter', 'hunger-of-hadar'].map(spell_id => ({ spell_id, spellcasting_source: 'druid', is_prepared: 1 })) });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 30, currentHp: 21, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: druidLevel, hitDiceUsed: 0, constitutionModifier: 2, spellSlotsTotal: [4, 3, 3, 3, 2, 1, 1, 1, 1], spellSlotsUsed: Array(9).fill(0),
    pactSlotsTotal: 0, pactSlotsUsed: 0, featureResources: { 'rule:channel-divinity': { max: 2, used: 0, reset: 'short' }, [WILD_SHAPE_RESOURCE]: { max: 2, used: 0, reset: 'short' }, 'rule:sorcerer:font-of-magic': { max: 3, used: 0, reset: 'long' }, 'rule:monk:ki': { max: 3, used: 0, reset: 'short' },'rule:barbarian:rage':{max:6,used:0,reset:'long'},'rule:bard:bardic-inspiration':{max:5,used:0,reset:'short'} } };
  function act(selection: ClassCombatSelection, dice: number[] = []) {
    const before = structuredClone({ character, runtime });
    let result;
    try { result = resolveClassCombat(character, runtime, { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection }, () => dice.shift() ?? 4,
      { form: id => getWildShapeForm(rules, id), equipment, spell }); }
    finally { assert.deepEqual({ character, runtime }, before, 'failed and successful resolvers leave inputs immutable'); }
    runtime = result.runtime;
    const body = runtime.wildShape?.original ?? runtime;
    character = { ...character, revision: character.revision! + 1, current_hp: body.currentHp, life_status: body.lifeStatus!, combat_state_json: JSON.stringify(result.combat) };
    return result;
  }
  const transform = (formId: string) => act({ ability: 'wild-shape', formId, timing: 'bonus', seen: true, mergeEquipment: true });
  return { act, transform, get runtime(){return runtime;}, get character() { return character; }, get state() { return readCombatState(character.combat_state_json); } };
}
const turn=(f:ReturnType<typeof fixture>)=>{f.act({ability:'next-turn'});f.act({ability:'start-own-turn'});};
const form=(f:ReturnType<typeof fixture>)=>f.state.classState.druid.shape!;
const action=(f:ReturnType<typeof fixture>,name='Bite')=>form(f).form.actions.find(a=>a.nameEn===name)!;
const hit=(f:ReturnType<typeof fixture>,name='Bite',rolls=[14],extra={})=>f.act({ability:'wild-shape-roll',shapeId:form(f).id,actionId:action(f,name).id,target:'Enemy',kind:'attack',rolls,...extra});
const damage=(f:ReturnType<typeof fixture>,rolls:number[],extra={},name='Bite')=>f.act({ability:'wild-shape-roll',shapeId:form(f).id,actionId:action(f,name).id,singleId:f.state.classState.druid.singleAttacks.at(-1)?.id,target:'Enemy',kind:'damage',hit:true,rolls,...extra});
try {
  const rage=fixture(2,[{class_id:'barbarian',level:9}],['rage','reckless-attack','brutal-critical-1-die']);rage.transform('brown-bear');turn(rage);
  rage.act({ability:'rage'});rage.act({ability:'reckless-attack',firstAttack:true});hit(rage,'Bite',[20,3]);
  assert.equal(rage.state.history[0].mode,'advantage');
  const critical=damage(rage,[1,2,3]);assert.equal(critical.combat.history[0].total,13);assert.deepEqual(critical.combat.history[0].rows.map(r=>r.dice),[[1,2],[3]]);
  assert.equal(critical.combat.history[0].rows[0].bonus,7);assert.equal(rage.runtime.featureResources['rule:barbarian:rage'].used,1);
  const dex=fixture(4,[{class_id:'barbarian',level:9}],['rage','reckless-attack','brutal-critical-1-die']);dex.transform('giant-poisonous-snake');turn(dex);dex.act({ability:'rage'});dex.act({ability:'reckless-attack',firstAttack:true});
  assert.equal(naturalAttackAbility(form(dex).form,action(dex)),'dex');hit(dex);damage(dex,[3]);assert.equal(dex.state.history[0].rows[0].bonus,4,'DEX natural attacks do not gain Rage damage');
  assert.equal(dex.state.classState.druid.venom.length,1,'independent venom remains separate');
  const paladin=fixture(2,[{class_id:'paladin',level:11}],['divine-smite','improved-divine-smite']);paladin.transform('brown-bear');
  hit(paladin,'Bite',[20],{classOptions:{smite:{pool:'regular',level:2}}});assert.equal(paladin.runtime.spellSlotsUsed[1],0,'attack roll pays no Smite slot');
  assert.throws(()=>damage(paladin,[1],{classOptions:{smite:{pool:'regular',level:2}}}),/raw dice/);
  assert.equal(paladin.runtime.spellSlotsUsed[1],0);
  const smite=damage(paladin,[1,2,3,4,5,6,7,8,1,2],{classOptions:{smite:{pool:'regular',level:2}}});
  assert.equal(smite.combat.history[0].total,43);assert.deepEqual(smite.combat.history[0].rows.map(r=>r.dice.length),[2,2,6]);assert.equal(paladin.runtime.spellSlotsUsed[1],1);
  assert.throws(()=>damage(paladin,Array(10).fill(1),{classOptions:{smite:{pool:'regular',level:2}}}),/no longer available/);
  const object=fixture(2,[{class_id:'paladin',level:11}],['divine-smite','improved-divine-smite']);object.transform('brown-bear');
  hit(object,'Bite',[14],{creature:false});assert.throws(()=>damage(object,[3,4,5,6],{creature:false,classOptions:{smite:{pool:'regular',level:1}}},'Bite'),/creature/);
  damage(object,[3],{creature:false},'Bite');assert.equal(object.state.history[0].rows.length,1,'objects do not gain Improved Divine Smite');
  const ranged=fixture(8,[{class_id:'paladin',level:2}],['divine-smite']);ranged.transform('ape');hit(ranged,'Rock');assert.throws(()=>damage(ranged,[3,4,5],{classOptions:{smite:{pool:'regular',level:1}}},'Rock'),/melee weapon/);
  const monk=fixture(2,[{class_id:'monk',level:5}],['ki','stunning-strike']);monk.transform('brown-bear');hit(monk);damage(monk,[3],{classOptions:{stunning:true}});
  assert.equal(monk.runtime.featureResources['rule:monk:ki'].used,1);assert.equal(monk.state.classState.monk.stuns[0].target,'Enemy');assert.equal(monk.state.classState.monk.stuns[0].save,'pending');
  const cleric=fixture(2,[{class_id:'cleric',level:14}],['divine-strike']);cleric.transform('brown-bear');hit(cleric);damage(cleric,[3,4,5],{classOptions:{divineStrike:{featureId:'divine-strike',damageType:'radiant'}}});
  assert.equal(cleric.state.history[0].rows[1].total,9);assert.ok(cleric.state.classState.usedThisTurn.includes('divine-strike'));
  assert.throws(()=>cleric.act({ability:'weapon-roll',weaponId:UNARMED_STRIKE,kind:'damage',hit:true,divineStrikeCreature:true,options:{divineStrike:{featureId:'divine-strike',damageType:'radiant'}}}),/already used/);
  const swords=fixture(2,[{class_id:'bard',level:6}],[BLADE_FLOURISH]);swords.transform('brown-bear');hit(swords,'Bite',[20]);assert.equal(swords.state.classState.bard.flourishSpeed,true);
  const flourish=damage(swords,[1,2,3,4],{classOptions:{flourish:{kind:'defensive'}}});assert.equal(flourish.combat.history[0].total,14);assert.equal(flourish.combat.classState.bard.flourishAc,3,'critical die does not inflate AC');assert.equal(swords.runtime.featureResources['rule:bard:bardic-inspiration'].used,1);
  const multi=fixture(2,[{class_id:'bard',level:6}],[BLADE_FLOURISH,PSYCHIC_BLADES]);multi.transform('brown-bear');multi.act({ability:'wild-shape-multiattack',shapeId:form(multi).id,actionId:action(multi,'Multiattack').id});
  const seq=multi.state.classState.druid.sequence!,a=seq.strikes[0].actionId;
  const selection={ability:'wild-shape-roll',shapeId:form(multi).id,actionId:a,sequenceId:seq.id,index:0,target:'Enemy',kind:'damage',hit:true} as const;
  assert.throws(()=>multi.act({...selection,rolls:[3,4],classOptions:{flourish:{kind:'defensive'}},bard:{attackAction:true,target:'Enemy'}}),/Attack action/);
  assert.equal(multi.runtime.featureResources['rule:bard:bardic-inspiration'].used,0,'invalid Flourish rolls back its cost');
  multi.act({...selection,rolls:[3,1,2,3],classOptions:{psychic:true}});assert.equal(multi.runtime.featureResources['rule:bard:bardic-inspiration'].used,1);
  assert.equal(multi.state.classState.bard.psychicUsed,true);
  assert.throws(()=>multi.act({...selection,index:1,actionId:seq.strikes[1].actionId,rolls:[1,2,3,4,5],classOptions:{psychic:true}}),/already used/);
  const sneak=fixture(2,[{class_id:'rogue',level:3}],['sneak-attack']);sneak.transform('wolf');
  assert.throws(()=>damage(sneak,[3,4],{classOptions:{sneak:true}}),/Unrecognized key/,'a natural weapon does not gain finesse from using DEX');
  for(const [level,count] of [[13,2],[17,3]]){
    const f=fixture(2,[{class_id:'barbarian',level}],['brutal-critical-1-die']);f.transform('brown-bear');hit(f,'Bite',[20]);damage(f,Array(2+count).fill(1));
    assert.equal(f.state.history[0].rows[1].dice.length,count,'Brutal Critical uses barbarian level, not total level');
  }
  const reaction=fixture(2,[{class_id:'paladin',level:2}],['divine-smite']);reaction.transform('brown-bear');reaction.act({ability:'next-turn'});
  hit(reaction,'Bite',[14],{source:'reaction',opportunityConfirmed:true});damage(reaction,[2,3,4],{classOptions:{smite:{pool:'regular',level:1}}});
  assert.equal(reaction.runtime.spellSlotsUsed[0],1);assert.equal(reaction.state.classState.reactionUsed,true);
  const frog=fixture(4,[{class_id:'paladin',level:2}],['divine-smite']);frog.transform('giant-frog');hit(frog);damage(frog,[3]);
  frog.act({ability:'wild-shape-target-apply',id:frog.state.classState.druid.targets[0].id});turn(frog);
  hit(frog,'Bite',[20,3],{swallow:true,swallowSize:'Tiny'});damage(frog,[1,2,3,4,5,6],{classOptions:{smite:{pool:'regular',level:1}}});
  assert.equal(frog.runtime.spellSlotsUsed[0],1);assert.ok(frog.state.classState.druid.specials.some(e=>e.kind==='swallow'&&e.status==='active'));
  const tiger=fixture(2,[{class_id:'paladin',level:2}],['divine-smite']);tiger.transform('tiger');turn(tiger);hit(tiger,'Claw',[14],{charge:true});damage(tiger,[3],{charge:true},'Claw');
  const pounce=tiger.state.classState.druid.targets.find(t=>t.kind==='prone')!;
  tiger.act({ability:'wild-shape-target-save',id:pounce.id,outcome:'failed'});tiger.act({ability:'wild-shape-target-apply',id:pounce.id});
  const bonus={ability:'wild-shape-roll',shapeId:form(tiger).id,actionId:action(tiger).id,bonusId:pounce.id,target:'Enemy',creature:true,targetProne:true,within5:true} as const;
  tiger.act({...bonus,kind:'attack',rolls:[20,3]});tiger.act({...bonus,kind:'damage',hit:true,rolls:[1,2,3,4,5,6],classOptions:{smite:{pool:'regular',level:1}}});
  assert.equal(tiger.runtime.spellSlotsUsed[0],1);assert.equal(tiger.state.classState.attacks.bonusUsed,true);
  const empty=fixture(2,[{class_id:'paladin',level:2},{class_id:'monk',level:5}],['divine-smite','stunning-strike']);empty.transform('brown-bear');hit(empty);
  empty.runtime.featureResources['rule:monk:ki'].used=3;
  assert.throws(()=>damage(empty,[1,2,3],{classOptions:{smite:{pool:'regular',level:1},stunning:true}}),/exhausted|remaining|enough/);
  assert.equal(empty.runtime.spellSlotsUsed[0],0,'a later failed rider rolls back the Smite payment and damage');
  const thunderStrike={divineStrike:{featureId:'tempest--divine-strike--lvl8',damageType:'thunder' as const}};
  const tempest=fixture(2,[{class_id:'cleric',level:8}],[DOMAIN_FEATURES['destructive-wrath'],'tempest--divine-strike--lvl8']);
  tempest.transform('brown-bear');hit(tempest,'Bite',[20],{cleric:{maximize:true}});
  assert.equal(tempest.runtime.featureResources['rule:channel-divinity'].used,0,'attack does not spend damage maximization');
  assert.throws(()=>damage(tempest,[1,2,8,8],{classOptions:thunderStrike,cleric:{maximize:true}}),/number of physical dice/);
  const thunder=damage(tempest,[1,2],{classOptions:thunderStrike,cleric:{maximize:true}}).combat.history[0];
  assert.equal(thunder.total,23);assert.deepEqual(thunder.rows.map(r=>r.dice),[[1,2],[8,8]]);assert.equal(thunder.rows[1].maximized,true);
  assert.equal(tempest.runtime.featureResources['rule:channel-divinity'].used,1);
  const mixed=fixture(2,[{class_id:'cleric',level:8},{class_id:'paladin',level:2}],[DOMAIN_FEATURES['destructive-wrath'],'tempest--divine-strike--lvl8','divine-smite']);
  mixed.transform('brown-bear');hit(mixed,'Bite',[20]);
  const mixedOptions={...thunderStrike,smite:{pool:'regular' as const,level:1}};
  mixed.runtime.featureResources['rule:channel-divinity'].used=2;
  assert.throws(()=>damage(mixed,[1,2,3,4,5,6],{classOptions:mixedOptions,cleric:{maximize:true}}),/exhausted|remaining|enough/);
  assert.equal(mixed.runtime.spellSlotsUsed[0],0);assert.equal(mixed.state.classState.usedThisTurn.length,0);
  mixed.runtime.featureResources['rule:channel-divinity'].used=0;
  const combined=damage(mixed,[1,2,3,4,5,6],{classOptions:mixedOptions,cleric:{maximize:true}}).combat.history[0];
  assert.equal(combined.total,41);assert.deepEqual(combined.rows.map(r=>r.dice),[[1,2],[3,4,5,6],[8,8]]);
  assert.equal(mixed.runtime.spellSlotsUsed[0],1);assert.equal(mixed.runtime.featureResources['rule:channel-divinity'].used,1);
  const invalidMax=fixture(2,[{class_id:'cleric',level:2}],[DOMAIN_FEATURES['destructive-wrath']]);invalidMax.transform('brown-bear');hit(invalidMax);
  assert.throws(()=>damage(invalidMax,[3],{cleric:{maximize:true}}),/lightning or thunder/);
  assert.equal(invalidMax.runtime.featureResources['rule:channel-divinity'].used,0);
  const grave=fixture(2,[{class_id:'cleric',level:2},{class_id:'paladin',level:2}],[DOMAIN_FEATURES['path-to-grave'],'divine-smite']);grave.transform('brown-bear');
  grave.act({ability:'path-to-grave',target:'Enemy',visibleWithin30:true});const curse=grave.state.classState.cleric.domains.graves[0].id;
  turn(grave);hit(grave,'Bite',[20]);const graveAttack=grave.state.history[0];assert.equal(graveAttack.target,'Enemy');assert.ok(graveAttack.sourceActionId?.startsWith('wild-shape:'));
  assert.throws(()=>damage(grave,[1,2],{cleric:{graveId:curse}}),/next hit/);
  assert.throws(()=>damage(grave,[1,2],{cleric:{graveId:curse,firstHit:true,attackId:crypto.randomUUID()}}),/original natural attack/);
  grave.act({ability:'grave-hit',graveId:curse,self:true,attacker:grave.character.name,attackId:graveAttack.id,firstAlliedHit:true});
  assert.throws(()=>damage(grave,[1,2,3,4,5,6],{classOptions:{smite:{pool:'regular',level:1}},cleric:{graveId:curse,modifiers:[{type:'cold',resistant:true}]}}),/present damage type/);
  assert.equal(grave.runtime.spellSlotsUsed[0],0);assert.equal(grave.state.classState.cleric.domains.graves[0].status,'hit');
  const cursed=damage(grave,[1,2,3,4,5,6],{classOptions:{smite:{pool:'regular',level:1}},cleric:{graveId:curse,modifiers:[{type:'piercing',resistant:true},{type:'radiant',immune:true}]}}).combat.history[0];
  assert.equal(cursed.targetDamage?.base,25);assert.equal(cursed.total,6);assert.equal(cursed.targetDamage?.groups[0].total,6);assert.equal(cursed.rows[0].total,7);
  assert.equal(grave.runtime.featureResources['rule:channel-divinity'].used,1,'resolving curse does not spend again');assert.equal(grave.state.classState.cleric.domains.graves[0].status,'resolved');
  const mismatch=fixture(2,[{class_id:'cleric',level:2}],[DOMAIN_FEATURES['path-to-grave']]);mismatch.transform('brown-bear');
  mismatch.act({ability:'path-to-grave',target:'Other',visibleWithin30:true});const wrong=mismatch.state.classState.cleric.domains.graves[0].id;turn(mismatch);hit(mismatch);
  assert.throws(()=>mismatch.act({ability:'grave-hit',graveId:wrong,self:true,attacker:'Self',attackId:mismatch.state.history[0].id,firstAlliedHit:true}),/attack target/);
  assert.throws(()=>damage(mismatch,[3],{cleric:{graveId:wrong,firstHit:true}}),/attack target/);
  const active=fixture(2,[{class_id:'cleric',level:2}],[DOMAIN_FEATURES['path-to-grave']]);active.transform('brown-bear');active.act({ability:'path-to-grave',target:'Enemy',visibleWithin30:true});
  const activeId=active.state.classState.cleric.domains.graves[0].id;turn(active);hit(active);assert.equal(damage(active,[3],{cleric:{graveId:activeId,firstHit:true}}).combat.history[0].total,14);
  const expired=fixture(2,[{class_id:'cleric',level:2}],[DOMAIN_FEATURES['path-to-grave']]);expired.transform('brown-bear');expired.act({ability:'path-to-grave',target:'Enemy',visibleWithin30:true});
  const expiredId=expired.state.classState.cleric.domains.graves[0].id;turn(expired);turn(expired);hit(expired);
  assert.throws(()=>damage(expired,[3],{cleric:{graveId:expiredId,firstHit:true}}),/eligible attack hit/);
  const fixed=fixture(2,[{class_id:'cleric',level:8}],[DOMAIN_FEATURES['destructive-wrath'],'tempest--divine-strike--lvl8']);fixed.transform('spider');hit(fixed);
  const fixedMax=damage(fixed,[],{classOptions:thunderStrike,cleric:{maximize:true}}).combat.history[0];assert.equal(fixedMax.total,9);assert.equal(fixedMax.rows[0].dice.length,0);assert.deepEqual(fixedMax.rows[1].dice,[8]);
  const domainMulti=fixture(2,[{class_id:'cleric',level:8}],[DOMAIN_FEATURES['destructive-wrath'],'tempest--divine-strike--lvl8']);domainMulti.transform('brown-bear');
  domainMulti.act({ability:'wild-shape-multiattack',shapeId:form(domainMulti).id,actionId:action(domainMulti,'Multiattack').id});
  const multiInput={ability:'wild-shape-roll',shapeId:form(domainMulti).id,actionId:action(domainMulti).id,sequenceId:domainMulti.state.classState.druid.sequence!.id,index:0,target:'Enemy'} as const;
  domainMulti.act({...multiInput,kind:'attack',rolls:[20]});domainMulti.act({...multiInput,kind:'damage',hit:true,rolls:[1,2],classOptions:thunderStrike,cleric:{maximize:true}});
  assert.equal(domainMulti.state.history[0].total,23);assert.ok(domainMulti.state.classState.druid.sequence!.strikes[0].damageId);
  const curseReaction=fixture(2,[{class_id:'cleric',level:2}],[DOMAIN_FEATURES['path-to-grave']]);curseReaction.transform('brown-bear');
  curseReaction.act({ability:'path-to-grave',target:'Enemy',visibleWithin30:true});const reactionCurse=curseReaction.state.classState.cleric.domains.graves[0].id;curseReaction.act({ability:'next-turn'});
  hit(curseReaction,'Bite',[20],{source:'reaction',opportunityConfirmed:true});damage(curseReaction,[1,2],{cleric:{graveId:reactionCurse,firstHit:true}});
  assert.equal(curseReaction.state.history[0].total,14);assert.equal(curseReaction.state.classState.reactionUsed,true);
  const curseFrog=fixture(4,[{class_id:'cleric',level:2}],[DOMAIN_FEATURES['path-to-grave']]);curseFrog.transform('giant-frog');hit(curseFrog);damage(curseFrog,[3]);
  curseFrog.act({ability:'wild-shape-target-apply',id:curseFrog.state.classState.druid.targets[0].id});turn(curseFrog);
  curseFrog.act({ability:'path-to-grave',target:'Enemy',visibleWithin30:true});const swallowCurse=curseFrog.state.classState.cleric.domains.graves[0].id;turn(curseFrog);
  hit(curseFrog,'Bite',[20,3],{swallow:true,swallowSize:'Tiny'});damage(curseFrog,[1,2],{cleric:{graveId:swallowCurse,firstHit:true}});
  assert.equal(curseFrog.state.history[0].total,8);assert.ok(curseFrog.state.classState.druid.specials.some(e=>e.kind==='swallow'));
  const thunderTiger=fixture(2,[{class_id:'cleric',level:8}],[DOMAIN_FEATURES['destructive-wrath'],'tempest--divine-strike--lvl8']);thunderTiger.transform('tiger');turn(thunderTiger);
  hit(thunderTiger,'Claw',[14],{charge:true});damage(thunderTiger,[3],{charge:true},'Claw');const thunderPounce=thunderTiger.state.classState.druid.targets.find(t=>t.kind==='prone')!;
  thunderTiger.act({ability:'wild-shape-target-save',id:thunderPounce.id,outcome:'failed'});thunderTiger.act({ability:'wild-shape-target-apply',id:thunderPounce.id});
  const thunderBonus={ability:'wild-shape-roll',shapeId:form(thunderTiger).id,actionId:action(thunderTiger).id,bonusId:thunderPounce.id,target:'Enemy',creature:true,targetProne:true,within5:true} as const;
  thunderTiger.act({...thunderBonus,kind:'attack',rolls:[20,3]});thunderTiger.act({...thunderBonus,kind:'damage',hit:true,rolls:[1,2],classOptions:thunderStrike,cleric:{maximize:true}});
  assert.equal(thunderTiger.state.history[0].total,22);assert.equal(thunderTiger.runtime.featureResources['rule:channel-divinity'].used,1);
  for(const route of ['natural','unarmed'] as const){
    const immuneHyena=fixture(2,[{class_id:'cleric',level:2}],[DOMAIN_FEATURES['path-to-grave']]);immuneHyena.transform('giant-hyena');
    immuneHyena.act({ability:'path-to-grave',target:'Enemy',visibleWithin30:true});const immuneCurse=immuneHyena.state.classState.cleric.domains.graves[0].id;turn(immuneHyena);
    if(route==='natural') {hit(immuneHyena);damage(immuneHyena,[1,2],{cleric:{graveId:immuneCurse,firstHit:true,modifiers:[{type:'piercing',immune:true}]}});}
    else immuneHyena.act({ability:'weapon-roll',weaponId:UNARMED_STRIKE,kind:'damage',options:{},manual:[7],hit:true,context:{formTarget:{target:'Enemy'}},cleric:{graveId:immuneCurse,firstHit:true,modifiers:[{type:'bludgeoning',immune:true}]}});
    assert.equal(immuneHyena.state.history[0].total,0);
    assert.equal(immuneHyena.state.classState.druid.rampageHits.length,0,`${route}: zero final damage cannot trigger Rampage`);
  }
  console.log('Natural domain effects passed: selective maximum raw dice, critical/Smite costs atomic, actual hit/source/target binding, resistance and immunity, active/expired/once-only curse');
  console.log('Natural class riders passed: printed STR/DEX, Rage/Reckless/Brutal Critical, Smite costs/critical/targets, Divine Strike shared flags, Stunning Strike, Psychic Blades and true Attack-action Flourish');
} finally { db.close();rules.close(); }
