import {baseCreatureSize,effectiveCreatureSize} from '../shared/creature-size.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import initSqlJs from 'sql.js';
import {createCharacterRecord,loadCharacterRecord} from '../server/character-store.js';
import {getWildShapeForm} from '../server/wild-shape-catalog.js';
import {surgeSheepForm} from '../shared/polymorph-form.js';
import {projectPolymorphCharacter} from '../shared/polymorph-view.js';
import {originalPolymorphCharacter,polymorphFormFor} from '../shared/polymorph-view-state.js';
import {projectDruidCharacter} from '../shared/druid-view.js';
import {combatAbilityModifier,combatProficiency,combatSaveBonus,classLevel,wearsHeavyArmor} from '../shared/combat-character.js';
import {abilityCheckBonus} from '../shared/ability-checks.js';
import {effectiveSelfEffects,applyConditionConsequences} from '../shared/conditions.js';
import {readCombatState} from '../shared/combat.js';
import {druidStateSchema} from '../shared/druid-state.js';
const SQL=await initSqlJs(),db=new SQL.Database(),rules=new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db',import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql',import.meta.url),'utf8'));
const sheep=surgeSheepForm(getWildShapeForm(rules,'goat')!);
const id=createCharacterRecord(db,{name:'Original caster',level:20,class_id:'monk',max_hp:100,current_hp:71,proficiency_bonus:6,
 ability_scores_json:JSON.stringify({str:20,dex:20,con:20,int:20,wis:20,cha:20}),custom_proficiency_bonus:9,
 custom_overrides_json:JSON.stringify({armorClass:99,speed:90,proficiencyBonus:9}),skill_prof_json:'["perception","persuasion"]',saving_throw_prof_json:'["wis","cha"]',
 computed_snapshot_json:JSON.stringify({skillExpertise:['perception'],skillBonuses:{perception:23},armorClass:99,speed:90,spellSlots:[4,3],pactSlots:2,pactLevel:3}),
 _classes:[{class_id:'monk',level:14},{class_id:'rogue',level:6}],_features:['diamond-soul','purity-of-body','reliable-talent','jack-of-all-trades'].map(feature_id=>({feature_id,name:feature_id})),
 _inventory:[{equipment_id:'plate',quantity:1,is_equipped:1}],_spells:[{spell_id:'fireball',is_prepared:1}]});
const source=loadCharacterRecord(db,id,false)!,before=JSON.stringify(source),view=projectPolymorphCharacter(source,sheep,2);
const abilities=['str','dex','con','int','wis','cha'] as const;
assert.deepEqual(abilities.map(key=>combatAbilityModifier(view,key)),[1,0,0,-4,0,-3]);
assert.deepEqual(abilities.map(key=>combatSaveBonus(view,key)),[1,0,0,-4,0,-3]);
assert.equal(combatProficiency(view),2);assert.equal(classLevel(view,'monk'),0);assert.equal(classLevel(view,'rogue'),0);
assert.deepEqual(abilityCheckBonus(view,'wis','perception'),{bonus:0,floor:1});assert.deepEqual(abilityCheckBonus(view,'cha','persuasion'),{bonus:-3,floor:1});
assert.equal(wearsHeavyArmor(view),false);assert.equal(view.inventory.length,0);assert.equal(view.spells.length,0);assert.equal(view.features.length,0);
const snapshot=JSON.parse(view.computed_snapshot_json!);assert.deepEqual([snapshot.armorClass,snapshot.speed,snapshot.maxHp,snapshot.pactSlots,snapshot.effectiveCasterLevel],[10,30,3,0,0]);
assert.deepEqual(snapshot.skillExpertise,[]);assert.deepEqual(snapshot.weaponAttacks,[]);assert.deepEqual(snapshot.languages,[]);
assert.equal(view.current_hp,2);assert.equal(view.name,source.name);assert.equal(JSON.stringify(source),before);
const spread={...view};assert.equal(polymorphFormFor(spread)?.id,sheep.id);assert.equal(originalPolymorphCharacter(spread),source);assert.equal(projectDruidCharacter(spread),spread);
assert.equal(Object.getOwnPropertySymbols(JSON.parse(JSON.stringify(view))).length,0);assert.equal(originalPolymorphCharacter(projectPolymorphCharacter(spread,sheep,3)),source);
const proficient={...sheep,proficiencies:{'skill-perception':4,'saving-throw-wis':3}};
const trained=projectPolymorphCharacter(source,proficient,3);assert.equal(combatSaveBonus(trained,'wis'),3);
assert.deepEqual(abilityCheckBonus(trained,'wis','perception'),{bonus:4,floor:1});assert.deepEqual(abilityCheckBonus(trained,'int','perception'),{bonus:0,floor:1},'alternate ability retains only form skill training');
const combat=readCombatState(source.combat_state_json);combat.selfEffects.push({id:crypto.randomUUID(),name:'Poison',nameEn:'Poison',kind:'poison',fromSpell:false,conditions:['poisoned'],expiry:null});
assert.equal(effectiveSelfEffects(source,combat).length,0);assert.equal(effectiveSelfEffects(view,combat)[0].conditions[0],'poisoned','original class immunity does not survive replacement');
const air=getWildShapeForm(rules,'air-elemental')!;assert(air);
combat.classState.druid=druidStateSchema.parse({shape:{id:crypto.randomUUID(),form:air,currentHp:air.maxHp,hitDiceUsed:0,remainingSeconds:7200,equipment:'merged'}});
const shaped={...source,combat_state_json:JSON.stringify(combat)},shapedBefore=JSON.stringify(shaped);
const layered=projectPolymorphCharacter(projectDruidCharacter(shaped),sheep,3);
assert.equal(originalPolymorphCharacter(layered),shaped);assert.equal(combatAbilityModifier(layered,'dex'),0);
assert.equal(effectiveSelfEffects(layered,combat)[0].conditions[0],'poisoned','underlying elemental immunity is suspended');
assert.equal(readCombatState(layered.combat_state_json).classState.druid.shape,null);assert.equal(JSON.stringify(shaped),shapedBefore);
assert(view.computed_snapshot_json);
const dragonId=createCharacterRecord(db,{name:'Dragon',level:14,max_hp:90,current_hp:90,_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:14}],_features:[{feature_id:'dragon-wings',name:'Dragon Wings'}]});
const dragon=loadCharacterRecord(db,dragonId,false)!,dragonCombat=readCombatState(null);dragonCombat.classState.sorcerer.dragonWings={at:new Date().toISOString(),armorKeys:[],clothing:'adapted'};
applyConditionConsequences(projectPolymorphCharacter(dragon,sheep,3),dragonCombat);assert(dragonCombat.classState.sorcerer.dragonWings,'temporary replacement does not delete the original feature source');
applyConditionConsequences({...dragon,features:[]},dragonCombat);assert.equal(dragonCombat.classState.sorcerer.dragonWings,undefined,'actual source removal still ends its effect');
const derivedSource={...source,derived:{snapshot:JSON.parse(view.computed_snapshot_json),defaults:{armorClass:99,speed:90,initiative:5,maxHp:100,proficiencyBonus:9}}};
const derived=projectPolymorphCharacter(derivedSource,sheep,3);assert.equal(derived.derived!.defaults.armorClass,10);assert.equal(derived.derived!.snapshot.abilityScores.int,2);assert.equal(derivedSource.derived.defaults.armorClass,99);
assert.throws(()=>projectPolymorphCharacter(source,sheep,0));assert.throws(()=>projectPolymorphCharacter(source,sheep,4));assert.throws(()=>projectPolymorphCharacter(source,sheep,3,2));
assert.equal(JSON.stringify(source),before);// The current Polymorph body takes precedence over an underlying Wild Shape, including explicit original combat state.
const nestedSize=readCombatState(null);
nestedSize.classState.druid=druidStateSchema.parse({shape:{id:crypto.randomUUID(),form:getWildShapeForm(rules,'wolf')!,currentHp:11,hitDiceUsed:0,remainingSeconds:7200,equipment:'merged'}});
nestedSize.classState.polymorph={id:crypto.randomUUID(),sourceId:crypto.randomUUID(),form:sheep,currentHp:3,hitDiceUsed:0,remainingSeconds:3600};
const nestedSource={...source,combat_state_json:JSON.stringify(nestedSize)};
assert.equal(baseCreatureSize(nestedSource,nestedSize),'Small');
assert.equal(baseCreatureSize(projectDruidCharacter(nestedSource),nestedSize),'Small');
nestedSize.classState.sorcerer.surge={records:[],growth:{sourceId:crypto.randomUUID(),seconds:60}};
assert.equal(effectiveCreatureSize(nestedSource,nestedSize),'Medium');
console.log('PASS Polymorph body size overrides underlying Wild Shape and growth applies to the current body');

db.close();rules.close();
console.log('PASS Polymorph projection: all abilities, saves, skill training, equipment, class immunity and immutable source');
