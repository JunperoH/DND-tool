import {dragonInteractionSchema} from './dragon-ancestor-state.js';
export {dragonInteractionSchema,dragonCheckEvidenceSchema} from './dragon-ancestor-state.js';
import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {combatProficiency,parseCombatJson} from './combat-character.js';
import {CharacterRuntimeError} from './character-runtime.js';
import type {toolCheckEvidenceSchema} from './tool-check-state.js';
export const ownsDragonAncestor=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'draconic',1,'dragon-ancestor');
export function dragonInteractionBonus(c:CharacterRecord,attribute:string,skill:string|undefined,input:z.input<typeof dragonInteractionSchema>|undefined,tool?:z.infer<typeof toolCheckEvidenceSchema>){
 if(!input)return undefined;
 const choice=dragonInteractionSchema.parse(input);
 if(!ownsDragonAncestor(c)||attribute!=='cha')throw new CharacterRuntimeError('Dragon Ancestor applies to Charisma checks when interacting with dragons');
 const proficient=tool?tool.proficient:!!skill&&(c.derived?.snapshot.skillProficiencies??parseCombatJson<string[]>(c.skill_prof_json,[])).includes(skill);
 const alreadyDoubled=tool?tool.multiplier>=2:!!skill&&!!c.derived?.snapshot.skillExpertise.includes(skill);
 return {...choice,proficient,alreadyDoubled,bonus:proficient&&!alreadyDoubled?combatProficiency(c):0};
}

export const DRAGON_ANCESTOR_CHOICE = 'choice--class-feature--dragon-ancestor--1--1';
export const DRAGON_ANCESTORS = {
 black:'acid', blue:'lightning', brass:'fire', bronze:'lightning', copper:'acid',
 gold:'fire', green:'poison', red:'fire', silver:'cold', white:'cold',
} as const;
/** Only an explicit choice is evidence; legacy sheets may list every ancestor feature. */
export function selectedDragonAncestor(c:CharacterRecord){
 if(!ownsDragonAncestor(c))return undefined;
 const choices=c.ruleChoices.filter(choice=>choice.choice_id===DRAGON_ANCESTOR_CHOICE);
 if(choices.length!==1)return undefined;
 const choice=choices[0];
 if(choice.owner_type!=='class_feature'||choice.owner_id!=='dragon-ancestor'||choice.option_type!=='class_feature'||choice.class_id!=='sorcerer'||choice.level!==1)return undefined;
 for(const [color,type] of Object.entries(DRAGON_ANCESTORS)){
  if(choice.option_id===`draconic--option--${color}-dragon`||choice.option_id===`dragon-ancestor-${color}---${type}-damage`)
   return {id:choice.option_id,color,type};
 }
 return undefined;
}
