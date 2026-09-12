import {spendActionSource} from './surge-actions.js';
import {z} from 'zod';
import {surgeMirrorSelections,activeMirror,syncMirror,mirrorInstances} from './surge-mirror-state.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {combatAbilityModifier} from './combat-character.js';
import {cannotAct} from './conditions.js';
export function resolveSurgeMirror(character:CharacterRecord,combat:CombatState,input:z.input<typeof surgeMirrorSelections[number]>,id:string,die:(n:number)=>number){
 const s=z.discriminatedUnion('ability',surgeMirrorSelections).parse(input),mirror=activeMirror(combat);
 if(s.ability==='mirror-image-ended'){
  if(new Set(s.castIds).size!==s.castIds.length)throw new CharacterRuntimeError('Choose each Mirror Image casting once');
  const targets=s.castIds.map(castId=>mirrorInstances(combat).find(m=>m.castId===castId));
  if(targets.some(m=>!m||m.seconds===0||m.duplicates===0||m.ended))throw new CharacterRuntimeError('Every selected Mirror Image must still be active');
  const ending={id,at:new Date().toISOString(),reason:s.reason,note:s.note};
  for(const m of targets){m!.seconds=0;m!.ended=s.reason==='dispelled'?'dispelled':'external';m!.ending=ending;}
  syncMirror(combat);
  return {summary:`已记录${targets.length}次镜影术结束：${s.note}`,summaryEn:`Recorded ${targets.length} Mirror Image casting(s) ended: ${s.note}`};
 }
 if(!mirror||mirror.castId!==s.castId||mirror.seconds===0||mirror.duplicates===0)throw new CharacterRuntimeError('This Mirror Image is no longer active');
 if(s.ability==='wild-surge-mirror-dismiss'){
  if((!combat.classState.ownTurn&&!s.wildActionId)||cannotAct(character,combat))throw new CharacterRuntimeError('Dismissing Mirror Image requires your own turn and ability to act');
  spendActionSource(combat,s,id);
  mirror.seconds=0;mirror.ended='dismissed';syncMirror(combat);
  return {summary:'使用动作解除镜影术',summaryEn:'Used an action to dismiss Mirror Image'};
 }
 if(mirrorInstances(combat).some(m=>m.attacks.some(a=>a.attackKey===s.attackKey)))throw new CharacterRuntimeError('This attack was already resolved for Mirror Image');
 if(s.bypass!=='none'&&s.redirectRoll!==undefined)throw new CharacterRuntimeError('An unaffected attacker does not roll for redirection');
 const before=mirror.duplicates,ac=10+combatAbilityModifier({...character,combat_state_json:JSON.stringify(combat)},'dex');
 const redirectRoll=s.bypass==='none'?s.redirectRoll??die(20):null,redirected=redirectRoll!==null&&redirectRoll>=({3:6,2:8,1:11}[before]??21);
 const destroyed=redirected&&s.attackRoll!==1&&(s.attackRoll===20||s.attackRoll+s.attackBonus>=ac);
 if(destroyed){mirror.duplicates--;if(mirror.duplicates===0){mirror.seconds=0;mirror.ended='destroyed';}}
 mirror.attacks=[{id,attackKey:s.attackKey,bypass:s.bypass,redirectRoll,attackRoll:s.attackRoll,attackBonus:s.attackBonus,before,ac,redirected,destroyed},...mirror.attacks].slice(0,100);
 syncMirror(combat);
 return {summary:redirected?`攻击转向AC ${ac}的镜像：${destroyed?'镜像被摧毁':'未命中镜像'}；剩余${mirror.duplicates}个镜像，本卡不承受该攻击伤害`:'攻击仍以本体为目标，请按本体AC和承伤规则继续结算',summaryEn:redirected?`Attack redirected to AC ${ac} duplicate: ${destroyed?'destroyed':'missed'}; ${mirror.duplicates} duplicate(s) remain. This attack deals no damage to you`:'Attack still targets you; resolve against your own AC and damage rules'};
}
