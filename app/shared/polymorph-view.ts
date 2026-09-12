import type {CharacterRecord} from './character-document.js';
import type {ComputedCharacterSnapshot} from './computed-character.js';
import type {AbilityKey,AbilityScores} from '../src/engine/types.js';
import {readCombatState} from './combat.js';
import {parseCombatJson} from './combat-character.js';
import {checkSkillInfo} from './ability-checks.js';
import {originalDruidCharacter} from './druid-view.js';
import {polymorphFormSchema,type PolymorphForm} from './polymorph-form.js';
import {bindPolymorphView,originalPolymorphCharacter} from './polymorph-view-state.js';
/** Calculation-only view. Persist the original build and the separate form life, never this replacement. */
export function projectPolymorphCharacter(input:CharacterRecord,inputForm:PolymorphForm,currentHp:number,hitDiceUsed=0,effectId='sheep'):CharacterRecord{
 const source=originalPolymorphCharacter(originalDruidCharacter(input)),form=polymorphFormSchema.parse(inputForm);
 if(!Number.isInteger(currentHp)||currentHp<=0||currentHp>form.maxHp||!Number.isInteger(hitDiceUsed)||hitDiceUsed<0||hitDiceUsed>form.hitDice.count)throw new Error('An active Polymorph view requires valid form vitals');
 const abilityScores={...form.abilityScores},modifier=(key:AbilityKey)=>Math.floor((abilityScores[key]-10)/2);
 const abilityModifiers:AbilityScores={str:modifier('str'),dex:modifier('dex'),con:modifier('con'),int:modifier('int'),wis:modifier('wis'),cha:modifier('cha')};
 const skills=Object.keys(checkSkillInfo) as Array<keyof typeof checkSkillInfo>,abilities=['str','dex','con','int','wis','cha'] as const;
 const skillProficiencies=skills.filter(key=>form.proficiencies[`skill-${key}`]!==undefined),savingThrowProficiencies=abilities.filter(key=>form.proficiencies[`saving-throw-${key}`]!==undefined);
 const skillBonuses=Object.fromEntries(skills.map(key=>[key,form.proficiencies[`skill-${key}`]??modifier(checkSkillInfo[key][0])]));
 const base=source.derived?.snapshot??parseCombatJson<Partial<ComputedCharacterSnapshot>>(source.computed_snapshot_json,{});
 const updates={abilityScores,abilityModifiers,maxHp:form.maxHp,proficiencyBonus:form.proficiencyBonus,size:form.size,speed:form.speeds.walk,armorClass:form.armorClass,initiative:modifier('dex'),
 savingThrowProficiencies,skillProficiencies,skillBonuses,skillExpertise:[],skillHalfProficiency:{},armorProficiencies:[],weaponProficiencies:[],toolProficiencies:[],toolExpertise:[],
 languages:form.languagesEn&&form.languagesEn!=='--'?form.languagesEn.split(',').map(v=>v.trim()):[],resistances:[...form.resistances],visions:Object.keys(form.senses).filter(k=>k!=='passive_perception'),capabilities:[],
 spellcastingAbility:null,spellcastingStats:[],effectiveCasterLevel:0,spellSlots:[],pactSlots:0,pactLevel:0,totalWeight:0,carryingCapacity:form.abilityScores.str*15*({Tiny:0.5,Small:1,Medium:1,Large:2,Huge:4,Gargantuan:8}[form.size]),weaponAttacks:[]};
 const combat=readCombatState(source.combat_state_json);combat.classState.druid.shape=null;
 const view:CharacterRecord={...source,race_id:null,subrace_id:null,background_id:null,class_id:null,subclass_id:null,race_name_en:undefined,race_name_zh:null,subrace_name_en:undefined,subrace_name_zh:null,
 classes:[],features:[],ruleChoices:[],levelChoices:[],spells:[],inventory:[],ability_scores_json:JSON.stringify(abilityScores),custom_ability_scores_json:null,
 max_hp:form.maxHp,current_hp:currentHp,life_status:'alive',death_save_successes:0,death_save_failures:0,hit_dice_used:hitDiceUsed,
 hit_dice_pools_json:JSON.stringify({[`polymorph:${effectId}`]:{die:form.hitDice.sides,total:form.hitDice.count,used:hitDiceUsed}}),
 proficiency_bonus:form.proficiencyBonus,custom_proficiency_bonus:null,custom_overrides_json:null,custom_traits_json:null,
 skill_prof_json:JSON.stringify(skillProficiencies),saving_throw_prof_json:JSON.stringify(savingThrowProficiencies),armor_prof_json:'[]',weapon_prof_json:'[]',tool_prof_json:'[]',language_json:JSON.stringify(updates.languages),spellcasting_ability_id:null,
 spell_slots_total_json:'[]',spell_slots_used_json:'[]',pact_slots_used:0,feature_resources_json:'{}',input_json:null,
 computed_snapshot_json:JSON.stringify({...base,...updates}),combat_state_json:JSON.stringify(combat),
 ...(source.derived?{derived:{snapshot:{...source.derived.snapshot,...updates},defaults:{armorClass:form.armorClass,speed:form.speeds.walk,initiative:modifier('dex'),maxHp:form.maxHp,proficiencyBonus:form.proficiencyBonus}}}:{})};
 return bindPolymorphView(view,source,form);
}
