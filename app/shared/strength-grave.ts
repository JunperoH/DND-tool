import type {z} from 'zod';
import type {graveChoice} from './strength-grave-state.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {ownSaveRoll} from './saving-throws.js';
import {savePassed} from './d20-outcome.js';
export const STRENGTH_GRAVE='shadow-magic--strength-of-the-grave--lvl1';
export const hasStrengthGrave=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'shadow-magic',1,STRENGTH_GRAVE);
export function resolveStrengthGrave(c:CharacterRecord,current:CharacterRuntimeState,damaged:CharacterRuntimeState,combat:CombatState,damage:number,type:string|undefined,critical:boolean,choice:z.infer<typeof graveChoice>|undefined,id:string,die:(s:number)=>number){
 if(!choice)return {runtime:damaged,summary:'',summaryEn:''};
 if(!hasStrengthGrave(c)||combat.classState.sorcerer.grave?.used)throw new CharacterRuntimeError('终焉之力来源不可用或已成功使用，需长休恢复 / Strength of the Grave is unavailable or needs a long rest');
 if(!type||type==='radiant'||critical)throw new CharacterRuntimeError('终焉之力需要明确的非光耀伤害，且不能来自重击 / Strength of the Grave requires a known non-radiant damage type and no critical hit');
 const formDropped=!!current.wildShape&&!damaged.wildShape;
 if(!damage||current.currentHp<=0||(!formDropped&&damaged.currentHp>0))return {runtime:damaged,summary:'',summaryEn:''};
 const roll=ownSaveRoll(c,combat,'cha',choice,id,die,'终焉之力魅力豁免','Strength of the Grave CHA save');
 if(choice.adjustment){const {bonus,reason}=choice.adjustment;roll.rows.push({name:reason,nameEn:reason,damageType:'',dice:[],bonus,total:bonus});roll.total+=bonus;roll.formula+=` ${bonus<0?'-':'+'} ${Math.abs(bonus)}`;}
 const dc=5+damage,passed=savePassed(roll,dc);
 combat.classState.sorcerer.grave={used:passed,last:{id,at:roll.at,damage,dc,total:roll.total,passed,dice:roll.rows[0].dice,mode:roll.mode,bonus:roll.rows.reduce((sum,row)=>sum+row.bonus,0),manual:roll.manual}};
 combat.history=[roll,...combat.history].slice(0,20);
 const runtime=passed?{...(formDropped?structuredClone(current):damaged),currentHp:1,tempHp:damaged.tempHp,tempHpSource:damaged.tempHpSource,lifeStatus:'alive' as const,deathSaveSuccesses:0,deathSaveFailures:0}:damaged;
 return {runtime,summary:`；终焉之力魅力豁免 ${roll.total} / DC ${dc}，${passed?'改为1点生命，长休前不能再次使用':'失败，未消耗使用次数'}`,summaryEn:`; Strength of the Grave CHA save ${roll.total} / DC ${dc}: ${passed?'drop to 1 HP; long rest required':'failed; use remains available'}`};
}
