import {CharacterRuntimeError} from './character-runtime.js';
import {buildCharacter} from '../src/engine/character-builder.js';
import {ABILITY_KEYS,parseJson,type AbilityBonus,type AbilityScores,type CharacterInput,type RuleDataProvider} from '../src/engine/types.js';

/** Recover an editable calculation basis from the recorded final scores and their known sources. */
export async function restoreReincarnationAbilities(current:CharacterInput,provider:RuleDataProvider,confirmedBaseScores?:AbilityScores){
 const input=structuredClone(current);
 if(!input.abilityScoresAreFinal)return {input,evidence:null};
 const race=await provider.getRace(input.raceId),subrace=input.subraceId?await provider.getSubrace(input.subraceId):null;
 if(subrace&&subrace.race_id!==race.id)throw new CharacterRuntimeError('The original race and subrace do not match');
 const choices=input.ruleChoices??[];
 if(!input.racialAbilityBonuses){
  const traits=await Promise.all([...new Set([...parseJson<string[]>(race.traits_json,[]),...parseJson<string[]>(subrace?.traits_json,[])])].map(id=>provider.getRaceTrait(id)));
  for(const group of [...(race.choices??[]),...(subrace?.choices??[]),...traits.flatMap(trait=>trait.choices??[])]){
   const options=group.options?.length?group.options:await provider.resolveRuleChoiceOptions?.(group.id)??[],abilityOptions=options.filter(option=>option.option_type==='ability_score');
   if(!abilityOptions.length)continue;
   const selected=choices.filter(choice=>choice.choiceId===group.id&&choice.ownerType===group.owner_type&&choice.ownerId===group.owner_id&&choice.optionType==='ability_score');
   if(selected.length!==group.choose_count||new Set(selected.map(choice=>choice.optionId)).size!==selected.length||selected.some(choice=>!abilityOptions.some(option=>option.option_id===choice.optionId)))throw new CharacterRuntimeError(`Restore the original racial ability choices before Reincarnate: ${group.id}`);
  }
  const bonuses:AbilityBonus[]=[...(subrace?.id==='variant-human'?[]:parseJson<AbilityBonus[]>(race.ability_bonuses_json,[])),...parseJson<AbilityBonus[]>(subrace?.ability_bonuses_json,[])];
  for(const choice of choices.filter(choice=>['race','subrace','race_trait'].includes(choice.ownerType??'')&&choice.optionType==='ability_score')){
   const ability=ABILITY_KEYS.find(key=>key===choice.optionId);
   if(!ability)throw new CharacterRuntimeError('The original racial ability choice is invalid');
   bonuses.push({ability,bonus:1});
  }
  input.racialAbilityBonuses=bonuses;
 }
 // The builder tolerates missing optional feat rules; a migration must not silently lose their bonuses.
 const featIds=new Set([...(input.selectedFeatIds??[]),...input.levelChoices.flatMap(choice=>choice.type==='feat'&&choice.featId?[choice.featId]:[]),...choices.filter(choice=>choice.optionType==='feat').map(choice=>choice.optionId)]);
 await Promise.all([...featIds].map(id=>provider.getFeat(id)));
 const zero={str:0,dex:0,con:0,int:0,wis:0,cha:0};
 const contribution=await buildCharacter({...input,baseAbilityScores:zero,abilityScoresAreFinal:false},provider);
 const finalScores={...input.baseAbilityScores},baseScores={...finalScores};
 for(const ability of ABILITY_KEYS){
  const racial=(input.racialAbilityBonuses??[]).filter(bonus=>bonus.ability===ability).reduce((sum,bonus)=>sum+bonus.bonus,0);
  if(!confirmedBaseScores&&finalScores[ability]>=20&&contribution.abilityScores[ability]>racial)throw new CharacterRuntimeError(`Confirm the original ${ability} base score: capped ASI or feat bonuses make the legacy value ambiguous`);
  baseScores[ability]=confirmedBaseScores?.[ability]??finalScores[ability]-contribution.abilityScores[ability];
  if(!Number.isInteger(finalScores[ability])||!Number.isInteger(baseScores[ability])||baseScores[ability]<1)throw new CharacterRuntimeError(`Reconcile the original ${ability} score and its recorded bonuses before Reincarnate`);
 }
 input.baseAbilityScores=baseScores;input.abilityScoresAreFinal=false;
 const rebuilt=await buildCharacter(input,provider);
 if(ABILITY_KEYS.some(ability=>rebuilt.abilityScores[ability]!==finalScores[ability]))throw new CharacterRuntimeError('The original ability scores cannot be reconstructed from their recorded sources');
 return {input,evidence:{method:confirmedBaseScores?'confirmed-base' as const:'reconstructed' as const,finalScores,contributions:contribution.abilityScores,baseScores}};
}
