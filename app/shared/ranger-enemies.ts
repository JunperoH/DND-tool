import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { classLevel,hasCombatFeature } from './combat-character.js';
import { ownsFavoredFoe } from './favored-foe.js';
import { FAVORED_ENEMY_FEATURES } from './ranger-feature-choice.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { enemyLevelSchema,enemyChoiceSchema,enemyCheckChoiceSchema,enemyChoiceLabel,type EnemyTarget,type EnemyCheckChoice,type EnemyEvidence } from './ranger-enemy-state.js';
export const ownsFavoredEnemy=(c:CharacterRecord)=>!ownsFavoredFoe(c)&&FAVORED_ENEMY_FEATURES.some((id,index)=>hasCombatFeature(c,'ranger',[1,6,14][index],id));
export const enemyLevels=(c:CharacterRecord)=>([1,6,14] as const).filter(level=>ownsFavoredEnemy(c)&&classLevel(c,'ranger')>=level);
export const activeEnemies=(c:CharacterRecord,combat:CombatState)=>combat.classState.rangerEnemies.choices.filter(row=>enemyLevels(c).includes(row.level));
const normalized=(name:string)=>name.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
const fail=(message:string):never=>{throw new CharacterRuntimeError(message);};
export const configureEnemySchema=z.object({ability:z.literal('configure-favored-enemy'),level:enemyLevelSchema,choice:enemyChoiceSchema,language:z.string().trim().max(80).default(''),speaks:z.boolean(),languageSpokenByEnemy:z.boolean().default(false)});
export function configureFavoredEnemy(c:CharacterRecord,combat:CombatState,input:z.input<typeof configureEnemySchema>,requestId:string){
 const selection=configureEnemySchema.parse(input);
 if(!enemyLevels(c).includes(selection.level))fail('Choose a real, unreplaced Favored Enemy feature at the required ranger level');
 if(selection.speaks?(!selection.language||!selection.languageSpokenByEnemy):!!selection.language)fail('Choose one language spoken by these enemies, or confirm they do not speak');
 const identities=(choice:z.infer<typeof enemyChoiceSchema>)=>choice.kind==='type'?[choice.type]:choice.races.map(r=>'humanoid:'+normalized(r));
 const keys=identities(selection.choice);
 if(new Set(keys).size!==keys.length)fail('Choose two distinct humanoid races');
 if(activeEnemies(c,combat).filter(row=>row.level!==selection.level).some(row=>identities(row.choice).some(key=>keys.includes(key))))fail('Choose additional enemies, not an existing favored enemy');
 const row={id:requestId,level:selection.level,choice:selection.choice,language:selection.language,speaks:selection.speaks};
 combat.classState.rangerEnemies.choices=[...combat.classState.rangerEnemies.choices.filter(row=>row.level!==selection.level),row].sort((a,b)=>a.level-b.level);
 return {name:'宿敌',nameEn:'Favored Enemy',summary:`${selection.level} 级选择：${enemyChoiceLabel(selection.choice,true)}；${selection.speaks?'学习语言 '+selection.language:'目标不使用语言'}；无资源消耗`,summaryEn:`Level ${selection.level}: ${enemyChoiceLabel(selection.choice,false)}; ${selection.speaks?'learned language '+selection.language:'enemies do not speak'}; no resource spent`};
}
export function matchFavoredEnemy(c:CharacterRecord,combat:CombatState,target:EnemyTarget):EnemyEvidence|undefined{
 if(!target.confirmed)return undefined;
 const row=activeEnemies(c,combat).find(row=>row.choice.kind==='type'?row.choice.type===target.type:target.type==='humanoid'&&!!target.race&&row.choice.races.some(race=>normalized(race)===normalized(target.race!)));
 return row?{choiceId:row.id,level:row.level,choice:structuredClone(row.choice),target:structuredClone(target)}:undefined;
}
export function favoredEnemyCheck(c:CharacterRecord,combat:CombatState,attribute:string,skill:string|undefined,input:EnemyCheckChoice|undefined):EnemyEvidence|undefined{
 if(!input)return undefined;
 const choice=enemyCheckChoiceSchema.parse(input);
 if(choice.purpose==='track'?(attribute!=='wis'||skill!=='survival'):attribute!=='int')fail('Favored Enemy benefits WIS Survival tracking or INT recall checks');
 const evidence=matchFavoredEnemy(c,combat,choice);
 if(!evidence)return fail('The declared target does not match a current Favored Enemy choice');
 return {...evidence,purpose:choice.purpose};
}
