import {cavalcadeSelfSpells} from './cavalcade-spells.js';
import {mirrorInstances,syncMirror} from './surge-mirror-state.js';
import {actionSourceAvailable,spendActionSource} from './surge-actions.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {cannotAct} from './conditions.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import {cavalcadeSchema,type CavalcadeSelection} from './clockwork-cavalcade-state.js';
export const CLOCKWORK_CAVALCADE='clockwork-soul--clockwork-cavalcade--lvl18';
const unique=(names:string[])=>new Set(names.map(s=>s.toLocaleLowerCase())).size===names.length;
export function resolveCavalcade(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:CavalcadeSelection,id:string,tabletop=false){
 const s=cavalcadeSchema.parse(input);let runtime=current;
 const state=combat.classState.sorcerer.cavalcade??={used:false,records:[]};
 if(s.ability==='cavalcade-applied'){
  const record=state.records.find(r=>r.id===s.id),item=s.kind==='target'?record?.targets[s.index]:record?.objects[s.index];
  if(!item||item.applied)throw new CharacterRuntimeError('Choose an unapplied Clockwork Cavalcade receipt');
  item.applied=true;return {runtime,name:'时钟骑兵回执',nameEn:'Clockwork Cavalcade receipt',summary:`${item.name}已在场景或目标卡落实`,summaryEn:`${item.name} resolved in the scene or on the target sheet`};
 }
 if(!ownsSorcererOriginFeature(c,'clockwork-soul',18,CLOCKWORK_CAVALCADE)||(!combat.classState.ownTurn&&!s.wildActionId)||cannotAct(c,combat)||current.currentHp<=0)throw new CharacterRuntimeError('Clockwork Cavalcade requires Clockwork Soul level 18 and an available action on your turn');
 
 if(!actionSourceAvailable(combat,s))throw new CharacterRuntimeError('An available action is required');
 const allocated=s.selfHealing+s.targets.reduce((n,t)=>n+t.healing,0);
 if(allocated>100)throw new CharacterRuntimeError('Allocate at most 100 hit points');
 if((s.selfHealing||s.selfDispel)&&!s.selfInCube)throw new CharacterRuntimeError('Confirm you are included in the cube');
 if(!unique(s.targets.map(t=>t.name))||!unique(s.objects))throw new CharacterRuntimeError('List each target and damaged object once');
 for(const t of s.targets){
  if(t.kind==='object'&&t.healing)throw new CharacterRuntimeError('Only creatures receive allocated hit points; objects use repair');
  if(!t.dispel&&t.spells.length)throw new CharacterRuntimeError('Select the target for spell removal before listing spells');
  if(!unique(t.spells.map(v=>v.name)))throw new CharacterRuntimeError('List each spell on a target once');
 }
 const effects=cavalcadeSelfSpells(combat);
 if(s.selfDispel){
  if(s.selfSpells.length!==effects.length||!unique(s.selfSpells.map(v=>v.effectId))||effects.some(e=>!s.selfSpells.some(v=>v.effectId===e.id)))throw new CharacterRuntimeError('Record the cast level of every spell effect on you');
  if(s.selfSpells.some(e=>e.ongoing&&e.level===undefined))throw new CharacterRuntimeError('Enter a cast level for each ongoing spell');
  for(const effect of effects.filter(e=>e.kind==='mirror')){
   const selected=s.selfSpells.find(e=>e.effectId===effect.id)!;
   if(!selected.ongoing||selected.level!<2||(effect.level!==undefined&&selected.level!==effect.level))throw new CharacterRuntimeError('Use the actual cast level of each ongoing Mirror Image');
  }
 }else if(s.selfSpells.length)throw new CharacterRuntimeError('Self spell levels require selecting yourself for spell removal');
 const pending=tabletop?[]:state.records.filter(r=>r.targets.some(t=>!t.applied)||r.objects.some(o=>!o.applied));
 if(pending.length>=40)throw new CharacterRuntimeError('Finish pending Cavalcade receipts first');
 const points=state.used?7:0;
 if(points)runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:points});
 const beforeHp=runtime.currentHp;
 if(s.selfHealing)runtime=applyCharacterRuntimeAction(runtime,{type:'heal',amount:s.selfHealing});
 const removed=s.selfSpells.filter(e=>e.ongoing&&e.level!==undefined&&e.level<=6),selfEnded=removed.map(e=>({name:effects.find(v=>v.id===e.effectId)!.name,level:e.level!}));
 combat.selfEffects=combat.selfEffects.filter(e=>!removed.some(v=>v.effectId===e.id));
 for(const mirror of mirrorInstances(combat))if(removed.some(e=>e.effectId===`mirror:${mirror.castId}`)){
  mirror.seconds=0;mirror.ended='dispelled';mirror.ending={id,at:new Date().toISOString(),reason:'dispelled',note:'时钟骑兵 / Clockwork Cavalcade'};
 }
 syncMirror(combat);
 const record={id,at:new Date().toISOString(),cube:s.cube,appearance:s.appearance,points,selfHealing:s.selfHealing,selfRestored:runtime.currentHp-beforeHp,selfEnded,targets:s.targets.map(t=>({...t,applied:!t.healing&&!t.dispel})),objects:s.objects.map(name=>({name,applied:false}))};
 state.used=true;state.records=[record,...pending,...state.records.filter(r=>!pending.includes(r))].slice(0,40);
 spendActionSource(combat,s,id);
 if(record.selfRestored)combat.history=[{id,at:record.at,name:'时钟骑兵治疗本人',nameEn:'Clockwork Cavalcade self healing',kind:'damage',purpose:'healing',mode:'normal',critical:false,manual:false,formula:`${s.selfHealing} HP (capped by missing HP)`,total:record.selfRestored,rows:[{name:'恢复生命',nameEn:'Hit points restored',damageType:'healing',dice:[],bonus:record.selfRestored,total:record.selfRestored}]} satisfies RollRecord,...combat.history].slice(0,20);
 return {runtime,name:'时钟骑兵',nameEn:'Clockwork Cavalcade',summary:`动作：${s.cube}，分配${allocated}/100治疗；本人恢复${record.selfRestored}生命、结束${selfEnded.length}项法术；修复${s.objects.length}物件。${points?`${points}术法点`:'使用长休次数'}；其他目标待落实`,summaryEn:`Action: ${s.cube}; allocate ${allocated}/100 healing. Restore ${record.selfRestored} HP to you and end ${selfEnded.length} spells on you; repair ${s.objects.length} objects. ${points?`${points} SP`:'Long-rest use'}; resolve other targets in the scene`};
}
