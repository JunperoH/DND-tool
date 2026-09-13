import {z} from 'zod';
import type {surgeAreaRecord} from './surge-area-state.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellSaveSession,SpellTargetSave} from './spell-save-state.js';
import {activeConditions} from './conditions.js';
import {CharacterRuntimeError} from './character-runtime.js';
/** The fall persists after the ground effect ends. Successful later saves do not stand the caster up. */
export function applySurgeGreaseSave(character:CharacterRecord,combat:CombatState,session:SpellSaveSession,index:number,save:SpellTargetSave){
 const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease');
 if(!area||area.selfTargetIndex!==index)return;
 if(area.greaseSelf){const event=area.greaseSelf.events.find(e=>!e.saveId);if(!event)throw new CharacterRuntimeError('No new Grease entry or turn-end save is due');event.saveId=save.id;save.greaseEventId=event.id;save.greaseTrigger=event.kind;}
 if(save.result!=='failed')return;
 if((combat.classState.polymorph?.form??combat.classState.druid.shape?.form)?.conditionImmunities.includes('prone')){save.selfConsequence='prone-immune';return;}
 if(activeConditions(character,combat).has('prone')){save.selfConsequence='already-prone';return;}
 if(combat.selfEffects.length>=40)throw new CharacterRuntimeError('End an existing effect before recording the fall from Grease');
 combat.selfEffects.push({id:`grease-prone:${save.id}`,name:'油腻术导致倒地',nameEn:'Fell prone from Grease',kind:'other',fromSpell:false,conditions:['prone'],expiry:null});
 save.selfConsequence='prone';
}

export const greasePositionSelection=z.object({ability:z.literal('spell-grease-position'),castId:z.string().uuid(),position:z.enum(['entered','left','inside','outside']),positionConfirmed:z.literal(true)});
export const greaseIdentifySelection=z.object({ability:z.literal('spell-grease-identify-self'),castId:z.string().uuid(),index:z.number().int().min(0).max(39),targetIsSelf:z.literal(true),inside:z.boolean(),positionConfirmed:z.literal(true)});
export function queueGreaseEvent(area:z.infer<typeof surgeAreaRecord>,id:string,kind:'appeared'|'entered'|'turn-end',turn:number){
 const state=area.greaseSelf??={inside:false,events:[]};
 state.events=[...state.events.filter(e=>!e.saveId),...state.events.filter(e=>e.saveId).slice(-19)];
 if(state.events.length>=40)throw new CharacterRuntimeError('Resolve pending Grease saves before recording another trigger');
 state.events.push({id,kind,turn});
}
export function endGreaseTurn(combat:CombatState,id:string){
 if(!combat.classState.ownTurn)return;
 for(const area of combat.classState.sorcerer.surge?.areas??[]){
  if(area.cast.spellId==='grease'&&area.seconds>0&&!area.ending&&typeof area.selfTargetIndex==='number'&&area.greaseSelf?.inside)queueGreaseEvent(area,id,'turn-end',combat.classState.turn);
 }
}
export function resolveGreasePosition(combat:CombatState,session:SpellSaveSession,input:z.input<typeof greasePositionSelection>|z.input<typeof greaseIdentifySelection>,id:string){
 const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease');
 if(!area||area.seconds<=0||area.ending)throw new CharacterRuntimeError('Choose an active surge Grease area');
 if(input.ability==='spell-grease-identify-self'){
  const s=greaseIdentifySelection.parse(input);
  if(typeof area.selfTargetIndex==='number'||!session.targets[s.index])throw new CharacterRuntimeError('Choose an unlinked existing target that is yourself');
  area.selfTargetIndex=s.index;area.greaseSelf={inside:s.inside,events:[]};
  return {summary:'已关联本人及当前位置；未重放旧豁免或修改当前体位',summaryEn:'Linked self and current position; did not replay old saves or change current posture'};
 }
 const s=greasePositionSelection.parse(input);
 if(typeof area.selfTargetIndex!=='number')throw new CharacterRuntimeError('Identify or add your target first');
 if(s.position==='inside'||s.position==='outside'){
  if(area.greaseSelf)throw new CharacterRuntimeError('Current position is already tracked; record an actual entry or exit');
  area.greaseSelf={inside:s.position==='inside',events:[]};
 }else{
  const state=area.greaseSelf;if(!state)throw new CharacterRuntimeError('Restore your current position before recording transitions');
  if(state.inside===(s.position==='entered'))throw new CharacterRuntimeError('Record an actual change between inside and outside');
  state.inside=s.position==='entered';if(state.inside)queueGreaseEvent(area,id,'entered',combat.classState.turn);
 }
 return {summary:area.greaseSelf?.inside?'本人已在油腻术区域内；进入或回合结束按记录豁免':'本人已在区域外；已有待结算豁免仍保留',summaryEn:area.greaseSelf?.inside?'Self is inside Grease; resolve recorded entry and turn-end saves':'Self is outside; existing pending saves remain'};
}
