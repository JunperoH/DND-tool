import {spellAttackD20} from './spell-roll-state.js';
import {replaceGlimmerAttack} from './infiltrator-glimmer.js';
import {rememberFoeSlayerRoll} from './foe-slayer.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { ownsSorcererOriginFeature } from './sorcerer-origin.js';
import { naturalSaveOutcome, savePassed } from './d20-outcome.js';

export const FAVORED_BY_GODS = 'divine-soul--favored-by-the-gods--lvl1';
export const FAVORED_BY_GODS_RESOURCE = `rule:sorcerer:${FAVORED_BY_GODS}`;
export const favoredSaveSelectionSchema = z.object({ ability:z.literal('favored-by-gods-save'), rollId:z.string().uuid(),
  stillResolving:z.literal(true), failedSave:z.literal(true), rolls:z.tuple([z.number().int().min(1).max(4),z.number().int().min(1).max(4)]).optional() });
export const ownsFavoredByGods = (character:CharacterRecord) => ownsSorcererOriginFeature(character,'divine-soul',1,FAVORED_BY_GODS);

export function favoredSaveSource(record: RollRecord) {
  const window = record.geniusSaveWindow;
  if (record.tableNaturalSave && naturalSaveOutcome(record.rows[0]?.dice ?? [], record.mode, record.d20Minimum)) return;
  return record.purpose === 'save' && window?.open && !record.favoredByGods &&
    (window.dc === null || !savePassed(record, window.dc)) ? window : undefined;
}

export function resolveFavoredSave(character:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:z.input<typeof favoredSaveSelectionSchema>,requestId:string,die:(sides:number)=>number) {
  const selection=favoredSaveSelectionSchema.parse(input);
  if(!ownsFavoredByGods(character) || current.lifeStatus==='dead') throw new CharacterRuntimeError('Favored by the Gods requires the actual Divine Soul feature');
  const original=combat.history.find(row=>row.id===selection.rollId);
  if(!original || original.purpose!=='save' || !original.geniusSaveWindow?.open || original.favoredByGods)
    throw new CharacterRuntimeError('This saving throw is no longer open for Favored by the Gods');
  const window = favoredSaveSource(original);
  if (!window) throw new CharacterRuntimeError('Favored by the Gods requires a failed saving throw');
  const dc = window.dc;
  const dice=selection.rolls ?? [die(4),die(4)];
  if(dice.some(n=>!Number.isInteger(n)||n<1||n>4))throw new CharacterRuntimeError('Enter two raw d4 results');
  const runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:FAVORED_BY_GODS_RESOURCE,amount:1});
  const bonus=dice[0]+dice[1],total=original.total+bonus;
  const evidence={originalId:original.id,dice,bonus,dc,outcome:dc===null?'pending' as const:total>=dc?'passed' as const:'failed' as const};
  original.geniusSaveWindow.open=false;
  // Preserve the original roll; the added record is the result displayed and used for adjudication.
  combat.history=[{...structuredClone(original),id:requestId,at:new Date().toISOString(),adjustmentOf:original.id,
    geniusSaveWindow:{...original.geniusSaveWindow,open:true}, favoredByGods:evidence, name:'众神眷恩',nameEn:'Favored by the Gods',formula:`${original.formula} + 2d4`,total,
    manual:original.manual || !!selection.rolls,
    rows:[...original.rows,{name:'众神眷恩',nameEn:'Favored by the Gods',damageType:'',dice,bonus:0,total:bonus}]},...combat.history].slice(0,20);
  return {runtime,name:'众神眷恩',nameEn:'Favored by the Gods',
    summary:`豁免 ${original.total} + ${bonus} = ${total}${dc===null?'；请重新裁定':` / DC ${dc}：${total>=dc?'成功':'失败'}`}；短休或长休恢复`,
    summaryEn:`Save ${original.total} + ${bonus} = ${total}${dc===null?'; adjudicate the result':` / DC ${dc}: ${total>=dc?'passed':'failed'}`}; recharges on a short or long rest`};
}

export const favoredSpellAttackSelectionSchema=z.object({ability:z.literal('favored-by-gods-spell-attack'),castId:z.string().uuid(),index:z.number().int().min(0).max(19),attackId:z.string().uuid(),stillResolving:z.literal(true),rolls:z.tuple([z.number().int().min(1).max(4),z.number().int().min(1).max(4)]).optional()});
export function resolveFavoredSpellAttack(character:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:z.input<typeof favoredSpellAttackSelectionSchema>,requestId:string,die:(sides:number)=>number){
 const selection=favoredSpellAttackSelectionSchema.parse(input);
 if(!ownsFavoredByGods(character)||current.lifeStatus==='dead')throw new CharacterRuntimeError('Favored by the Gods requires the actual Divine Soul feature');
 const session=combat.classState.spellRolls.find(row=>row.cast.id===selection.castId),instance=session?.instances[selection.index],attack=instance?.attack;
 if(!session||session.profile.kind!=='attack'||!instance||!attack||attack.id!==selection.attackId||instance.outcome!=='miss'||instance.damage||attack.favoredByGods)throw new CharacterRuntimeError('Favored by the Gods requires this unresolved missed spell attack');
 const natural=spellAttackD20(attack);
 if(natural===20)throw new CharacterRuntimeError('A natural 20 attack cannot be a missed attack');
 const dice=selection.rolls??[die(4),die(4)];
 if(dice.some(n=>!Number.isInteger(n)||n<1||n>4))throw new CharacterRuntimeError('Enter two raw d4 results');
 const runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:FAVORED_BY_GODS_RESOURCE,amount:1});
 const bonus=dice[0]+dice[1],total=attack.total+bonus;
 const evidence={originalId:attack.id,dice,bonus};
 instance.attack={...attack,id:requestId,at:new Date().toISOString(),bonus:attack.bonus+bonus,total,favoredByGods:evidence,manual:attack.manual||!!selection.rolls};
 instance.outcome=natural===1?'miss':'pending';
 const original=combat.history.find(row=>row.id===attack.id);
 combat.history=[{id:requestId,at:instance.attack.at,adjustmentOf:attack.id,sourceActionId:`spell:${session.cast.spellId}`,
 name:`${session.cast.name} · 众神眷恩`,nameEn:`${session.cast.nameEn} · Favored by the Gods`,target:instance.target,kind:'attack' as const,
 formula:`${original?.formula??`${attack.dice.length}d20+${attack.bonus}`} + 2d4`,total,manual:instance.attack.manual,mode:attack.mode,critical:false,
 favoredByGods:{...evidence,dc:null,outcome:natural===1?'failed' as const:'pending' as const},
 rows:[...(original?.rows??[{name:'法术攻击',nameEn:'Spell attack',damageType:'',dice:attack.dice,bonus:attack.bonus,total:attack.total}]),{name:'众神眷恩',nameEn:'Favored by the Gods',damageType:'',dice,bonus:0,total:bonus}]},...combat.history].slice(0,20);
 replaceGlimmerAttack(combat,attack.id,combat.history[0]);
 if(instance.markAttack)rememberFoeSlayerRoll(character,combat,combat.history[0],instance.markAttack,`spell:${session.cast.id}:${selection.index}`,null,{castId:session.cast.id,index:selection.index,rollId:requestId});
 return {runtime,name:'众神眷恩',nameEn:'Favored by the Gods',summary:`法术攻击 ${attack.total} + ${bonus} = ${total}；${natural===1?'自然1仍未命中':'重新确认是否命中'}`,summaryEn:`Spell attack ${attack.total} + ${bonus} = ${total}; ${natural===1?'natural 1 still misses':'confirm the hit again'}`};
}
