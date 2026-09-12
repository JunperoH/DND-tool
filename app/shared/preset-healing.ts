import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import type {SpellRollSession} from './spell-roll-state.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsEmpoweredHealing} from './spell-healing.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import {cannotAct} from './conditions.js';
export const empowerPresetHealingSelection=z.object({ability:z.literal('empower-preset-healing'),castId:z.string().uuid(),index:z.number().int().min(0).max(19),damageId:z.string().uuid(),expectedHealingRevision:z.number().int().min(1),spellHealingDice:z.literal(true),stillResolving:z.literal(true),dice:z.array(z.object({part:z.number().int().min(0).max(11),die:z.number().int().min(0).max(99)})).min(1).max(100),rolls:z.array(z.number().int().min(1).max(100)).max(100).optional()});
export function empowerPresetHealing(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,session:SpellRollSession,input:z.input<typeof empowerPresetHealingSelection>,id:string,die:(sides:number)=>number){
 const s=empowerPresetHealingSelection.parse(input),damage=session.instances[s.index]?.damage;
 if(!damage||!session.cast.preset||!damage.healing?.length||damage.id!==s.damageId||damage.healingRevision!==s.expectedHealingRevision||damage.healingApplied||damage.healingEmpowered||!damage.healingWindow?.open||damage.healingWindow.turn!==combat.classState.turn||!damage.healingId)throw new CharacterRuntimeError('Choose the immediate unresolved preset healing dice');
 if(!ownsEmpoweredHealing(c)||cannotAct(c,combat)||current.currentHp<=0||combat.classState.sorcerer.healingUsedTurn===combat.classState.turn)throw new CharacterRuntimeError('Empowered Healing requires an unused turn and a conscious Divine Soul');
 if(new Set(s.dice.map(d=>`${d.part}:${d.die}`)).size!==s.dice.length)throw new CharacterRuntimeError('Choose each healing die once');
 const selected=s.dice.map(d=>{const part=damage.healing![d.part],value=part?.dice[d.die];if(!part||!value||value.rerolled)throw new CharacterRuntimeError('Choose an original healing die');return {part,value};});
 const replacements=s.rolls??selected.map(p=>die(p.part.sides));if(replacements.length!==selected.length||replacements.some((n,i)=>!Number.isInteger(n)||n<1||n>selected[i].part.sides))throw new CharacterRuntimeError('Replacement healing dice must match the original sides');
 const runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:1}),previous=damage.healingId;
 selected.forEach((p,i)=>{p.value.value=replacements[i];p.value.rerolled=true;});
 for(const part of damage.healing)part.total=Math.max(0,part.dice.reduce((sum,d)=>sum+d.value,part.bonus));
 damage.healingRevision++;damage.healingId=id;damage.healingEmpowered=true;combat.classState.sorcerer.healingUsedTurn=combat.classState.turn;
 const record:RollRecord={id,adjustmentOf:previous,at:new Date().toISOString(),sourceActionId:`spell:${session.cast.spellId}`,name:session.cast.name+' · 强效治疗',nameEn:session.cast.nameEn+' · Empowered Healing',kind:'damage',purpose:'healing',mode:'normal',critical:false,manual:damage.manual||!!s.rolls,formula:damage.healing.map(p=>`${p.dice.length}d${p.sides}+${p.bonus}`).join(' + '),total:damage.healing.reduce((sum,p)=>sum+p.total,0),rows:damage.healing.map(p=>({name:p.name??session.cast.name,nameEn:p.nameEn,damageType:'healing',dice:p.dice.map(d=>d.value),bonus:p.bonus,total:p.total}))};
 combat.history=[record,...combat.history].slice(0,20);
 return {runtime,summary:`强效治疗：治疗合计 ${record.total}，消耗1术法点`,summaryEn:`Empowered Healing: total healing ${record.total}; spent 1 sorcery point`};
}
