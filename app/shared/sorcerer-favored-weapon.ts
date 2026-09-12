import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsFavoredByGods,FAVORED_BY_GODS_RESOURCE} from './sorcerer-favored.js';
import {currentAttack,attackNatural} from './cleric-domain-effects.js';
export const favoredWeaponSelection=z.object({ability:z.literal('favored-weapon-attack'),attackId:z.string().uuid(),missed:z.literal(true),stillResolving:z.literal(true),rolls:z.tuple([z.number().int().min(1).max(4),z.number().int().min(1).max(4)]).optional()});
export function favoredWeaponSource(combat:CombatState,id:string){
 const source=currentAttack(combat);
 if(!source||source.id!==id||!source.sourceActionId||! /^(weapon|preset):/.test(source.sourceActionId))return undefined;
 if(source.favoredByGods||combat.history.some(row=>row.weaponDamageOf===id)||attackNatural(source)===20)return undefined;
 const attacks=combat.classState.attacks;
 const strikes=[...(attacks.action?.strikes??[]),...(attacks.priest?[attacks.priest.strike]:[]),...(attacks.magic?[attacks.magic.strike]:[]),...(combat.classState.monk.sequence?.strikes??[]),...(combat.classState.monk.missile?[combat.classState.monk.missile]:[])];
 if(strikes.some(strike=>strike.attackId===id&&(!!strike.damageId||['hit','critical','skipped'].includes(strike.outcome))))return undefined;
 const custom=(combat.classState.customAttacks??[]).find(row=>row.attackId===id);
 if(custom&&(custom.damage||custom.favoredByGods||['hit','critical'].includes(custom.outcome)))return undefined;
 return source;
}
export function resolveFavoredWeapon(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:z.input<typeof favoredWeaponSelection>,id:string,die:(sides:number)=>number){
 const s=favoredWeaponSelection.parse(input),source=favoredWeaponSource(combat,s.attackId);
 if(!ownsFavoredByGods(c)||!source||current.lifeStatus==='dead')throw new CharacterRuntimeError('Choose the current unresolved missed attack for Favored by the Gods');
 const dice=s.rolls??[die(4),die(4)];if(dice.some(n=>!Number.isInteger(n)||n<1||n>4))throw new CharacterRuntimeError('Enter two raw d4 results');
 const runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:FAVORED_BY_GODS_RESOURCE,amount:1});
 const before=combat.history[0].adjustmentOf===source.id?combat.history[0].total:source.total,bonus=dice[0]+dice[1],total=before+bonus,natural=attackNatural(source);
 source.favoredByGods={originalId:source.id,dice,bonus,dc:null,outcome:natural===1?'failed':'pending'};
 const custom=(combat.classState.customAttacks??[]).find(row=>row.attackId===source.id);
 if(custom)custom.favoredByGods={originalId:source.id,dice,bonus,total};
 const rows:RollRecord['rows']=[...source.rows];
 if(before!==source.total)rows.push({name:'此前命中修正',nameEn:'Previous attack adjustments',damageType:'',dice:[],bonus:before-source.total,total:before-source.total});
 rows.push({name:'众神眷恩',nameEn:'Favored by the Gods',damageType:'',dice,bonus:0,total:bonus});
 const record:RollRecord={...structuredClone(source),id,adjustmentOf:source.id,at:new Date().toISOString(),name:source.name+' · 众神眷恩',nameEn:(source.nameEn??source.name)+' · Favored by the Gods',formula:`${before} + 2d4`,total,rows,manual:source.manual||!!s.rolls};
 combat.history=[record,...combat.history].slice(0,20);
 return {runtime,name:'众神眷恩',nameEn:'Favored by the Gods',summary:`攻击 ${before} + ${bonus} = ${total}；${natural===1?'自然1仍未命中':'请重新判定命中，再继续原攻击的伤害'}`,summaryEn:`Attack ${before} + ${bonus} = ${total}; ${natural===1?'natural 1 still misses':'confirm the hit again, then resolve the original attack damage'}`};
}
