import type {z} from 'zod';
import type {CharacterRecord,CharacterPatchDocument,CharacterSpellDocument} from '../shared/character-document.js';
import {CharacterRuntimeError} from '../shared/character-runtime.js';
import {readCombatState} from '../shared/combat.js';
import {pendingReincarnation} from '../shared/reincarnation.js';
import {reincarnationPreviewInput} from '../shared/reincarnation-action.js';
import {deriveReincarnationBuild} from '../shared/reincarnation-build.js';
import {restoreReincarnationAbilities} from '../shared/reincarnation-abilities.js';
import {createComputedSnapshot} from '../shared/computed-character.js';
import {buildCharacter} from '../src/engine/character-builder.js';
import {parseJson,type RuleDataProvider} from '../src/engine/types.js';
import {prepareReincarnationBasis} from './reincarnation-basis.js';

/** The route prepares this from server-owned records before the synchronous write transaction. */
export async function prepareReincarnationPlan(character:CharacterRecord,provider:RuleDataProvider,raw:z.input<typeof reincarnationPreviewInput>){
 const selection=reincarnationPreviewInput.parse(raw),state=readCombatState(character.combat_state_json).classState.sorcerer.surge?.reincarnation;
 const event=state&&pendingReincarnation(state);
 if(!event||event.id!==selection.eventId||event.status!=='pending-body')throw new CharacterRuntimeError('Choose the frozen Reincarnate body awaiting completion');
 const source=await prepareReincarnationBasis(character,provider,selection.review);
 const build=await deriveReincarnationBuild(source.basis,event.selected.body,selection.choices,provider),{input,computed}=build;
 const restored=await restoreReincarnationAbilities(source.basis.input,provider,source.basis.legacyBaseScores);
 const oldComputed=await buildCharacter(restored.input,provider);
 // Preserve saved hit-die/manual HP adjustments; change only the engine's ancestry/Constitution contribution.
 const hpAdjustment=(character.max_hp??oldComputed.maxHp)-oldComputed.maxHp,maxHp=computed.maxHp+hpAdjustment;
 if(!Number.isInteger(maxHp)||maxHp<=0)throw new CharacterRuntimeError('The new body needs a valid positive maximum HP');
 const keepSpellIds=new Set(source.basis.retained.spells.map(spell=>spell.spellId));
 const spells=new Map<string,CharacterSpellDocument>(character.spells.filter(spell=>keepSpellIds.has(spell.spell_id)).map(spell=>[spell.spell_id,{spell_id:spell.spell_id,is_prepared:spell.is_prepared,is_always_prepared:spell.is_always_prepared,casting_origin:spell.casting_origin,spellcasting_source:spell.spellcasting_source,grant_owner_type:spell.grant_owner_type,grant_owner_id:spell.grant_owner_id}]));
 for(const [id,spell] of source.migratedSpells)spells.set(id,spell);
 const racial=(type:string|null|undefined)=>['race','subrace','race_trait'].includes(type??'');
 const newRacialFeats=new Set((input.ruleChoices??[]).filter(choice=>racial(choice.ownerType)&&choice.optionType==='feat').map(choice=>choice.optionId));
 // Preserve current class spell replacements; the ancestry change adds only new racial grants.
 for(const spell of computed.grantedSpells)if((racial(spell.grantOwnerType)||(spell.grantOwnerType==='feat'&&newRacialFeats.has(spell.grantOwnerId)))&&!spells.has(spell.id))spells.set(spell.id,{spell_id:spell.id,is_prepared:spell.prepared?1:0,is_always_prepared:spell.prepared?1:0,casting_origin:'feature',spellcasting_source:spell.spellcastingSource,grant_owner_type:spell.grantOwnerType,grant_owner_id:spell.grantOwnerId});
 const features=character.features.filter(feature=>!racial(feature.source_type)&&!(feature.source_type==='feat'&&build.removedFeatIds.includes(feature.feature_id??''))).map(feature=>({feature_id:feature.feature_id,name:feature.name,description:feature.description,source_type:feature.source_type,is_custom:feature.is_custom,level_gained:feature.level_gained}));
 for(const feature of computed.features)if((racial(feature.source)||(feature.source==='feat'&&newRacialFeats.has(feature.id)))&&!features.some(stored=>stored.feature_id===feature.id))features.push({feature_id:feature.id,name:feature.name,description:feature.description,source_type:feature.source,is_custom:0,level_gained:feature.level});
 const ruleChoices=(input.ruleChoices??[]).map(choice=>({choice_id:choice.choiceId,option_type:choice.optionType,option_id:choice.optionId,owner_type:choice.ownerType??null,owner_id:choice.ownerId??null,class_id:choice.classId??null,level:choice.level??0,name:choice.optionId,metadata_json:choice.metadataJson??null}));
 const featureChoices:Record<string,unknown[]>={};
 for(const choice of ruleChoices)(featureChoices[choice.choice_id]??=[]).push({id:choice.option_id,choiceId:choice.choice_id,optionType:choice.option_type,ownerType:choice.owner_type,ownerId:choice.owner_id,classId:choice.class_id??undefined,level:choice.level,name_en:choice.name,name_zh:null,metadata_json:choice.metadata_json});
 const overrides=parseJson<Record<string,number>>(character.custom_overrides_json,{});if(overrides.maxHp!==undefined)overrides.maxHp=maxHp;
 const storedLimits=parseJson<{pactSlots?:number;pactLevel?:number}>(character.computed_snapshot_json,{});
 const snapshot={...createComputedSnapshot(computed),maxHp,spellSlots:parseJson<number[]>(character.spell_slots_total_json,computed.spellSlots),pactSlots:storedLimits.pactSlots??computed.pactSlots,pactLevel:storedLimits.pactLevel??computed.pactLevel};
 const saved={version:2,raceId:input.raceId,subraceId:input.subraceId??'',classes:input.classes,backgroundId:input.backgroundId,customBackground:input.customBackground,abilityMode:'manual',baseAbilityScores:input.baseAbilityScores,abilityScoresAreFinal:false,racialBonusMode:'default',customRacialBonuses:[],skillProficiencies:source.basis.retained.skills,selectedSpells:[...keepSpellIds],levelChoices:input.levelChoices,featureChoices,inventory:input.inventory??[],equipmentMode:'free',equipmentPackageChoices:{},equipmentCategoryChoices:{},gold:character.gold,silver:character.silver,copper:character.copper,characterName:character.name,playerName:character.player_name??'',reincarnation:{eventId:event.id,sourceReview:source.review,abilityRestoration:build.abilityRestoration,hpAdjustment}};
 const patch:CharacterPatchDocument={race_id:input.raceId,subrace_id:input.subraceId??null,ability_scores_json:JSON.stringify(computed.abilityScores),custom_ability_scores_json:null,max_hp:maxHp,computed_snapshot_json:JSON.stringify(snapshot),input_json:JSON.stringify(saved),custom_overrides_json:JSON.stringify(overrides),skill_prof_json:JSON.stringify([...computed.skillProfs]),saving_throw_prof_json:JSON.stringify([...computed.savingThrowProfs]),armor_prof_json:JSON.stringify(computed.armorProfs),weapon_prof_json:JSON.stringify(computed.weaponProfs),tool_prof_json:JSON.stringify(computed.toolProfs),language_json:JSON.stringify(computed.languages),custom_traits_json:JSON.stringify({...parseJson<Record<string,unknown>>(character.custom_traits_json,{}),resistances:computed.resistances,visions:computed.visions,capabilities:computed.capabilities,stats:computed.ruleInterpretation.stats,diagnostics:computed.ruleInterpretation.diagnostics}),_features:features,_rule_choices:ruleChoices,_spells:[...spells.values()]};
 return {characterId:character.id,revision:character.revision,eventId:event.id,ready:source.ready&&build.missing.length===0&&build.featIssues.length===0,source:{known:source.known,uncertain:source.uncertain,removedSpells:source.removedSpells,sharedSpells:source.sharedSpells,ready:source.ready},featIssues:build.featIssues,missing:build.missing,groups:build.groups,snapshot,body:event.selected.body,maxHp,constitutionModifier:computed.abilityModifiers.con,patch};
}
export type ReincarnationPlan=Awaited<ReturnType<typeof prepareReincarnationPlan>>;
