import { currentAttack } from '../shared/cleric-domain-effects.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne } from '../server/db.js';
import { emptyCombatState, combatStateSchema } from '../shared/combat.js';
import { createArcaneArmor } from '../shared/arcane-armor.js';
import { ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL } from '../shared/arcane-armor-state.js';
import { chooseArmorModel, LIGHTNING_LAUNCHER as LL, armorWeaponById, expireArmorThunder } from '../shared/armor-model.js';
import { ARMOR_MODIFICATIONS } from '../shared/armor-infusions.js';
import { INFUSE_ITEM, infusionKinds } from '../shared/infusion-state.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
import { resolveWeaponRoll, weaponRollSelectionSchema, planWeaponRoll } from '../shared/weapon-combat.js';
import { glimmerRecords, confirmGlimmerDamage, availableGlimmer, rollGlimmerExternal, resolveGlimmerExternalHit, glimmerExternalMode, glimmerDamagePart, replaceGlimmerAttack } from '../shared/infiltrator-glimmer.js';
import { PERFECTED_ARMOR } from '../shared/perfected-guardian-state.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Glimmer rules', class_id: 'artificer', level: 15, max_hp: 40, current_hp: 40,
  ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
  _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 15}],
  _features: [ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL, ARMOR_MODIFICATIONS, 'armorer--perfected-armor--lvl15', INFUSE_ITEM, ...infusionKinds.filter(k => ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].includes(k)).map(infusionFeatureId)].map(feature_id => ({feature_id, name: feature_id})),
  _inventory: ['plate-armor', 'smiths-tools', 'shield', 'longsword', 'handaxe', 'robes'].map((equipment_id, i) => ({equipment_id, quantity: 1, is_equipped: Number(i === 0)}))}, rules), false)!;
for (const item of c.inventory) Object.assign(item, queryOne(rules, 'SELECT category,subcategory,name_zh,name_en,properties_json FROM equipment WHERE id=?', [item.equipment_id]));
const key = c.inventory[0].instance_id!, toolKey = c.inventory[1].instance_id!;
const base = emptyCombatState(), armor = createArcaneArmor(c, base, key, toolKey, crypto.randomUUID());
chooseArmorModel(c, base, {armorId: armor.id, model: 'infiltrator', launcher: 'chest', toolKey});
base.classState.artificer.infusions.restId = crypto.randomUUID();


const runtime: CharacterRuntimeState = {maxHp:80,currentHp:80,tempHp:0,lifeStatus:'alive',deathSaveSuccesses:0,deathSaveFailures:0,hitDiceTotal:15,hitDiceUsed:0,spellSlotsTotal:[],spellSlotsUsed:[],pactSlotsTotal:0,pactSlotsUsed:0,featureResources:{}};
const weapon=armorWeaponById(LL)!;
const input=weaponRollSelectionSchema.parse({ability:'weapon-roll',weaponId:LL,kind:'attack',options:{},context:{attackTarget:{target:'Ogre',creature:true}}});
let combat=structuredClone(base);
const attack=(die=10)=>resolveWeaponRoll(c,runtime,combat,weapon,input,crypto.randomUUID(),()=>die).record;
const damage=(id:string,critical=false)=>resolveWeaponRoll(c,runtime,combat,weapon,{...input,kind:'damage',hit:true,attackId:id,options:{critical}},crypto.randomUUID(),()=>4).record;
function trigger(amount=8){const a=attack();const d=damage(a.id); const receipt=glimmerRecords(combat).find(r=>r.id===d.id)!;assert.ok(receipt);assert.equal(receipt.active,false);confirmGlimmerDamage(combat,{ability:'glimmer-actual-damage',effectId:d.id,actualLightning:amount,appliedInScene:true});return receipt;}
const first=attack();const firstDamage=damage(first.id);assert.equal(firstDamage.total,8);
assert.throws(()=>attack(),/Confirm the pending/);
assert.equal(availableGlimmer(combat,'Ogre'),undefined);
confirmGlimmerDamage(combat,{ability:'glimmer-actual-damage',effectId:firstDamage.id,actualLightning:0,appliedInScene:true});
assert.equal(availableGlimmer(combat,'Ogre'),undefined);
const r=trigger();assert.ok(r.active);assert.equal(availableGlimmer(combat,'Ogre')!.id,r.id);assert.equal(availableGlimmer(combat,'Ogre',false),undefined);
const copy=combatStateSchema.parse(JSON.parse(JSON.stringify(combat)));assert.deepEqual(glimmerRecords(copy),glimmerRecords(combat));
assert.equal(planWeaponRoll(c,combat,weapon,{...input,options:{mode:'disadvantage'}}).mode,'normal');assert.equal(r.claim,null,'previews do not consume the effect');
const miss=attack(1);assert.equal(miss.mode,'advantage');assert.equal(r.claim!.outcome,'miss');assert.equal(availableGlimmer(combat,'Ogre'),undefined);assert.ok(r.active,'missing does not end the ongoing disadvantage');
const normal=attack();assert.equal(normal.mode,'normal');const normalDamage=damage(normal.id);confirmGlimmerDamage(combat,{ability:'glimmer-actual-damage',effectId:normalDamage.id,actualLightning:8,appliedInScene:true});assert.equal(r.active,false);
const refreshed=availableGlimmer(combat,'Ogre')!;const crit=attack(20);assert.equal(crit.mode,'advantage');assert.equal(refreshed.claim!.attackId,crit.id);
const criticalDamage=damage(crit.id,true);assert.deepEqual(criticalDamage.rows.map(row=>row.total),[12,8]);assert.equal(refreshed.claim!.bonus,8);assert.ok(refreshed.active);
assert.throws(()=>damage(crit.id,true),/unresolved/);
confirmGlimmerDamage(combat,{ability:'glimmer-actual-damage',effectId:criticalDamage.id,actualLightning:0,appliedInScene:true});
expireArmorThunder(combat);assert.equal(refreshed.active,false);
combat=structuredClone(base);const external=trigger();const externalChoice={ability:'glimmer-external-attack' as const,effectId:external.id,attacker:'Ally',modifier:3,nextAttackInScene:true as const,rolls:[2,18]};
const before=structuredClone(combat);assert.throws(()=>rollGlimmerExternal(combat,{...externalChoice,rolls:[18]},crypto.randomUUID(),()=>4));assert.deepEqual(combat,before);
const eid=crypto.randomUUID();rollGlimmerExternal(combat,externalChoice,eid,()=>4);assert.equal(external.claim!.total,21);assert.ok(external.active);assert.equal(currentAttack(combat),undefined,'external attacks must not open a self Guided Strike window');
assert.throws(()=>rollGlimmerExternal(combat,externalChoice,crypto.randomUUID(),()=>4));
resolveGlimmerExternalHit(combat,{ability:'glimmer-external-result',effectId:external.id,attackId:eid,outcome:'hit',rolls:[5]},crypto.randomUUID(),()=>4);assert.equal(external.claim!.bonus,5);
const incoming=rollGlimmerExternal(combat,{ability:'glimmer-incoming',effectId:external.id,modifier:3,rolls:[2,18],attackingArmorOwner:true},crypto.randomUUID(),()=>4);assert.equal(incoming.total,5);assert.ok(external.active);assert.equal(currentAttack(combat),undefined);assert.equal(combat.history[0].target,'Armor owner');
assert.equal(glimmerExternalMode('advantage',true),'normal');assert.equal(glimmerExternalMode('advantage',true,true),'disadvantage');assert.equal(glimmerExternalMode('both',true,true),'disadvantage');assert.equal(glimmerExternalMode('normal',false,true),'advantage');assert.equal(glimmerExternalMode('both'),'normal');assert.equal(glimmerExternalMode('normal'),'advantage');
expireArmorThunder(combat);assert.throws(()=>rollGlimmerExternal(combat,{ability:'glimmer-incoming',effectId:external.id,modifier:0,attackingArmorOwner:true},crypto.randomUUID(),()=>4));
for(const level of [14,15,18,20]) {
 combat=structuredClone(base);const current={...c,classes:[{...c.classes[0],level}]};const a=resolveWeaponRoll(current,runtime,combat,weapon,input,crypto.randomUUID(),()=>10).record;
 resolveWeaponRoll(current,runtime,combat,weapon,{...input,kind:'damage',hit:true,attackId:a.id},crypto.randomUUID(),()=>4);
 assert.equal(glimmerRecords(combat).length,level<15?0:1);
}
combat=structuredClone(base);const capturedHigh=attack();const low={...c,classes:[{...c.classes[0],level:14}]};resolveWeaponRoll(low,runtime,combat,weapon,{...input,kind:'damage',hit:true,attackId:capturedHigh.id},crypto.randomUUID(),()=>4);assert.equal(glimmerRecords(combat).length,1,'level loss does not rewrite the original attack');
combat=structuredClone(base);const capturedLow=resolveWeaponRoll(low,runtime,combat,weapon,input,crypto.randomUUID(),()=>10).record;damage(capturedLow.id);assert.equal(glimmerRecords(combat).length,0,'later level gain cannot upgrade an earlier attack');
combat=structuredClone(base);const custom={...c,features:c.features.map(f=>f.feature_id===PERFECTED_ARMOR?{...f,is_custom:1}:f)};
const customHit=resolveWeaponRoll(custom,runtime,combat,weapon,input,crypto.randomUUID(),()=>10).record;resolveWeaponRoll(custom,runtime,combat,weapon,{...input,kind:'damage',hit:true,attackId:customHit.id},crypto.randomUUID(),()=>4);assert.equal(glimmerRecords(combat).length,0);
combat=structuredClone(base);const aliased=trigger();const original=attack(1);const replacement={...original,id:crypto.randomUUID(),rows:[{...original.rows[0],dice:[20,1]}]};replaceGlimmerAttack(combat,original.id,replacement);assert.equal(aliased.claim!.outcome,'critical');assert.equal(glimmerDamagePart(combat,original.markAttack,replacement.id).length,1);
assert.equal(combatStateSchema.safeParse(combat).success,true);
console.log('PASS Infiltrator rules: actual damage versus immunity, source level/custom gates, persistent state, preview purity, mode cancellation, next-roll consumption on miss, critical damage once, target refresh, external attack and incoming disadvantage, expiry and replacement identity');
db.close();rules.close();
