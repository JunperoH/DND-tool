import { infusionFeatureId } from '../shared/artificer-infusions.js';
import { activateGuardian, applyGuardianPull, guardianIssue, guardianLimit, guardianDC } from '../shared/perfected-guardian.js';
import { resolveGuardianStrike } from '../shared/guardian-weapon.js';
import { PERFECTED_ARMOR } from '../shared/perfected-guardian-state.js';
import { resolveWeaponRoll, weaponRollSelectionSchema } from '../shared/weapon-combat.js';
import { armorWeaponById } from '../shared/armor-model.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne } from '../server/db.js';
import { emptyCombatState } from '../shared/combat.js';
import { createArcaneArmor } from '../shared/arcane-armor.js';
import { ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL } from '../shared/arcane-armor-state.js';
import { chooseArmorModel, THUNDER_GAUNTLETS as TG } from '../shared/armor-model.js';
import { ARMOR_MODIFICATIONS } from '../shared/armor-infusions.js';
import { INFUSE_ITEM, infusionKinds } from '../shared/infusion-state.js';
import { buildRollActions } from '../shared/combat-rolls.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';

const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const c = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Armor Infusions rules', class_id: 'artificer', level: 15, max_hp: 40, current_hp: 40,
  ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
  _classes: [{class_id: 'artificer', subclass_id: 'armorer', level: 15}],
  _features: [ARCANE_ARMOR, ARMORER_TOOLS, ARMOR_MODEL, ARMOR_MODIFICATIONS, 'armorer--perfected-armor--lvl15', INFUSE_ITEM, ...infusionKinds.filter(k => ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].includes(k)).map(infusionFeatureId)].map(feature_id => ({feature_id, name: feature_id})),
  _inventory: ['plate-armor', 'smiths-tools', 'shield', 'longsword', 'handaxe', 'robes'].map((equipment_id, i) => ({equipment_id, quantity: 1, is_equipped: Number(i === 0)}))}, rules), false)!;
for (const item of c.inventory) Object.assign(item, queryOne(rules, 'SELECT category,subcategory,name_zh,name_en,properties_json FROM equipment WHERE id=?', [item.equipment_id]));
const key = c.inventory[0].instance_id!, toolKey = c.inventory[1].instance_id!;
const base = emptyCombatState(), armor = createArcaneArmor(c, base, key, toolKey, crypto.randomUUID());
chooseArmorModel(c, base, {armorId: armor.id, model: 'guardian', launcher: 'chest', toolKey});
base.classState.artificer.infusions.restId = crypto.randomUUID();

const selection = {ability:'perfected-guardian' as const,armorId:armor.id,target:'Ogre',size:'Large' as const,distance:30,visible:true as const,targetTurnEnded:true as const,saveModifier:2,rolls:[3]};
for(const level of [3,9,14]) assert.ok(guardianIssue({...c,classes:[{...c.classes[0],level}]},base));
for(const level of [15,18,20]) assert.equal(guardianIssue({...c,classes:[{...c.classes[0],level}]},base),null);
assert.ok(guardianIssue({...c,features:c.features.map(f=>f.feature_id===PERFECTED_ARMOR?{...f,is_custom:1}:f)},base));
assert.ok(guardianIssue({...c,classes:[{...c.classes[0],subclass_id:'alchemist'}]},base));
assert.equal(guardianDC(c),17); assert.equal(guardianLimit(c),5);
let combat=structuredClone(base); const before=structuredClone(combat);
for(const invalid of [{...selection,distance:31},{...selection,rolls:[3,10]},{...selection,visible:false},{...selection,size:'Gargantuan'}]) {
 assert.throws(()=>activateGuardian(c,combat,invalid as typeof selection,crypto.randomUUID(),()=>10)); assert.deepEqual(combat,before);
}
const r=activateGuardian(c,combat,selection,crypto.randomUUID(),()=>10); assert.equal(r.status,'pull');assert.equal(r.save.total,5);assert.ok(combat.classState.reactionUsed);assert.equal(combat.classState.artificer.arcaneArmor.guardian!.used,1);
assert.throws(()=>activateGuardian(c,combat,selection,crypto.randomUUID(),()=>10),/reaction is already/);
const pull={ability:'guardian-pull' as const,pullId:r.id,distance:25,remaining:5,destination:'Next to me',straightUnoccupied:true as const,appliedInScene:true as const};
assert.throws(()=>applyGuardianPull(c,combat,{...pull,distance:26})); assert.throws(()=>applyGuardianPull(c,combat,{...pull,distance:20,remaining:0}),/inconsistent/);
applyGuardianPull(c,combat,pull); assert.equal(r.status,'attack'); assert.throws(()=>applyGuardianPull(c,combat,pull));
const runtime:CharacterRuntimeState={maxHp:80,currentHp:80,tempHp:0,lifeStatus:'alive',deathSaveSuccesses:0,deathSaveFailures:0,hitDiceTotal:15,hitDiceUsed:0,spellSlotsTotal:[],spellSlotsUsed:[],pactSlotsTotal:0,pactSlotsUsed:0,featureResources:{}};
const weapon=weaponRollSelectionSchema.parse({ability:'weapon-roll',weaponId:TG,kind:'attack',options:{},armorWeapon:{handFree:true},context:{attackTarget:{target:'Ogre',creature:true}}});
const attack=resolveGuardianStrike(c,combat,runtime,{ability:'guardian-strike',pullId:r.id,kind:'attack',weapon},crypto.randomUUID(),()=>20);
assert.equal(r.outcome,'critical');assert.equal(combat.history[0].markAttack!.guardianPullId,r.id);
assert.throws(()=>resolveGuardianStrike(c,combat,runtime,{ability:'guardian-strike',pullId:r.id,kind:'attack',weapon},crypto.randomUUID(),()=>10),/single attack/);
assert.throws(()=>resolveGuardianStrike(c,combat,runtime,{ability:'guardian-strike',pullId:r.id,kind:'miss',weapon},crypto.randomUUID(),()=>10),/natural 20/);
assert.throws(()=>resolveWeaponRoll(c,runtime,combat,armorWeaponById(TG)!,{...weapon,kind:'damage',attackId:r.attackId!,hit:true,options:{critical:true}},crypto.randomUUID(),()=>4),/Guardian reaction/);
resolveGuardianStrike(c,combat,attack.runtime,{ability:'guardian-strike',pullId:r.id,kind:'damage',weapon:{...weapon,kind:'damage',hit:true,options:{...weapon.options,critical:true}}},crypto.randomUUID(),()=>4);
assert.equal(r.status,'finished');assert.equal(combat.history[0].total,12);assert.equal(combat.history[0].rows[0].dice.length,2);assert.equal(combat.classState.artificer.arcaneArmor.thunder[0].target,'Ogre');
assert.equal(combat.classState.artificer.arcaneArmor.guardian!.used,1);
combat=structuredClone(base);const saved=activateGuardian(c,combat,{...selection,rolls:[20]},crypto.randomUUID(),()=>10); assert.equal(saved.status,'saved');assert.equal(combat.classState.artificer.arcaneArmor.guardian!.used,1);
combat=structuredClone(base);const far=activateGuardian(c,combat,selection,crypto.randomUUID(),()=>10);applyGuardianPull(c,combat,{...pull,pullId:far.id,distance:20,remaining:10});assert.equal(far.status,'finished');
combat.classState.reactionUsed=false; combat.classState.artificer.arcaneArmor.guardian!.used=5;assert.match(guardianIssue(c,combat)!,/exhausted/);
const higher={...c,level:17,proficiency_bonus:6};assert.equal(guardianIssue(higher,combat),null);assert.equal(guardianLimit(higher),6);
assert.equal(buildRollActions(c).find(a=>a.sourceId==='armorer:perfected-guardian')!.category,'reaction');
console.log('PASS Guardian rules: real level/subclass/custom gates, actual DC/PB, visible/size/range/raw save validation, reaction and uses, geometric pull limits, one target-bound melee attack/critical/damage, ordinary-route rejection, thunder effect, saved/far targets and capacity change');
db.close();rules.close();
