import {recordLocalTeleport} from './planar-teleport.js';
import {beginReincarnationWindow} from './reincarnation.js';
import {surgeCastingFailure} from './surge-cast-failure.js';
import {resolvePolymorphSaveSpell} from './save-spell-adjustment.js';
import {resolvePolymorphSave} from './surge-polymorph-save.js';
import {createGlow,resolveGlow} from './surge-glow.js';
import {castSurgePolymorph} from './surge-polymorph.js';
import {endPolymorphRuntime} from './polymorph-runtime-life.js';
import type {CombatRules} from './class-combat.js';
import {createVeil,resolveVeil} from './surge-veil.js';
import {castSurgeFly,resolveSurgeFlight} from './surge-flight.js';
import {castSurgeLevitate,resolveAerial} from './surge-aerial.js';
import {createAstral,recordAstralReturn} from './surge-astral.js';
import {createSurgeFlumphs,surgeCreatureKind,createSurgeCreature,recordSurgeCreatureDeparture} from './surge-creatures.js';
import {selfConfusionTurnIssue} from './self-confusion.js';
import {surgeAreaSpell} from './surge-area-state.js';
import {grantSurgeAction} from './surge-actions.js';
import {alterationForRoll,resolveAlteration} from './surge-alteration.js';
import {appearanceForRoll,appearanceLabels,appearanceReasons} from './surge-appearance-state.js';
import {manifestationForRoll,manifestationLabels} from './surge-manifestations.js';
import {resolveSurgeMirror} from './surge-mirror.js';
import {createSurgeNecrotic,resolveSurgeNecrotic} from './surge-necrotic.js';
import {createSurgePiercing,applySurgePiercing} from './surge-piercing.js';
import {createSurgePoison,applySurgePoison} from './surge-poison.js';
import {createSurgeLightning,applySurgeLightning} from './surge-lightning.js';
import {activeConditions,cannotAct} from './conditions.js';
import {sorceryBonusUsed} from './sorcerer-combat.js';
import {castSurgeArea,castSurgeFireball,castSurgeMissiles,castSurgeMirror} from './wild-surge-casting.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellCastRecord} from './spell-cast-state.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {hasTides} from './tides-chaos.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {CLASS_POINTS,ADEPT_POINTS} from './metamagic-points.js';
import {combatPactLevel} from './combat-character.js';
import {surgeSchema,type SurgeSelection} from './wild-surge-state.js';
export function lowestSurgeSlots(c:CharacterRecord,runtime:Pick<CharacterRuntimeState,'spellSlotsTotal'|'spellSlotsUsed'|'createdSpellSlots'|'pactSlotsTotal'|'pactSlotsUsed'>){
 const candidates:Array<{pool:'regular'|'pact'|'created';level:number}>=[];
    runtime.spellSlotsTotal.forEach((total,index)=>{if(total>0&&(runtime.spellSlotsUsed[index]??0)>0)candidates.push({pool:'regular',level:index+1});});
    runtime.createdSpellSlots?.forEach((slot,index)=>{if(slot.total>0&&slot.used>0)candidates.push({pool:'created',level:index+1});});
    const pactLevel=combatPactLevel(c);if(runtime.pactSlotsTotal>0&&runtime.pactSlotsUsed>0&&pactLevel>0)candidates.push({pool:'pact',level:pactLevel});
    const lowest=Math.min(...candidates.map(slot=>slot.level));return candidates.filter(slot=>slot.level===lowest);
}
export const hasSurge=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'wild-magic',1,'wild-magic--wild-magic-surge--lvl1');
export function openSurge(c:CharacterRecord,combat:CombatState,cast:SpellCastRecord){
 if(!hasSurge(c)){if(combat.classState.sorcerer.surge)combat.classState.sorcerer.surge.window=undefined;return;}
 const state=combat.classState.sorcerer.surge??={records:[]};state.window=undefined;
 if(!hasSurge(c)||cast.castingClass!=='sorcerer'||cast.castLevel<1)return;
 const t=combat.classState.sorcerer.tides;
 state.window={castId:cast.id,name:cast.name,nameEn:cast.nameEn,turn:combat.classState.turn,controlled:ownsSorcererOriginFeature(c,'wild-magic',14,'wild-magic--controlled-chaos--lvl14'),tidesId:hasTides(c)&&t?.used?t.last?.id??null:null,direct:false};
}
export function startRecurringSurge(c:CharacterRecord,combat:CombatState,id:string,elapsedSeconds:number){
 const state=combat.classState.sorcerer.surge,effect=state?.recurring;
 if(!state||!effect||effect.seconds<Math.max(1,elapsedSeconds))return;
 const pending=state.records.filter(r=>!r.applied);
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending surge records before starting another turn');
 state.records=[{id,castId:effect.castId,triggerSourceId:effect.sourceId,name:'回合开始浪涌',nameEn:'Turn-start surge',at:new Date().toISOString(),reason:'recurring' as const,d20:null,controlled:ownsSorcererOriginFeature(c,'wild-magic',14,'wild-magic--controlled-chaos--lvl14'),tidesId:null,rolls:[],choice:null,applied:false,note:''},...pending,...state.records.filter(r=>r.applied)].slice(0,40);
}
export function closeSurgeWindow(combat:CombatState,selection:{ability:string;castId?:string;id?:string}){
 const state=combat.classState.sorcerer.surge;if(!state?.window)return;
 if(selection.ability==='wild-magic-surge'&&selection.castId===state.window.castId)return;
 if(isSurgeCommand(selection.ability)&&selection.id&&state.records.some(record=>record.id===selection.id&&record.castId===state.window!.castId))return;
 if(selection.castId===state.window.castId&&selection.ability.startsWith('spell-'))return;
 state.window=undefined;
}
const isSurgeCommand=(key:string)=>['wild-surge-flumph-count','wild-magic-surge','wild-surge-roll','wild-surge-choose','wild-surge-effect','wild-surge-applied'].includes(key);
export function resolveSurge(c:CharacterRecord,combat:CombatState,input:SurgeSelection,id:string,die:(n:number)=>number,runtime:CharacterRuntimeState,rules?:Pick<CombatRules,'spell'|'form'>&Partial<Pick<CombatRules,'equipment'>>,tabletop=false){
 const s=surgeSchema.parse(input),state=combat.classState.sorcerer.surge??={records:[]};let summary:string,summaryEn:string;
 if(s.ability==='wild-surge-polymorph-save-spell')return {...resolvePolymorphSaveSpell(combat,s,id,die),runtime};
 if(s.ability==='wild-surge-polymorph-resolve')return resolvePolymorphSave(combat,s,runtime,rules?.form);
 if(s.ability==='wild-surge-polymorph-dispelled'){
  if(combat.classState.polymorph?.id!==s.castId||runtime.polymorph?.id!==s.castId)throw new CharacterRuntimeError('Choose the active Polymorph casting');
  return {runtime:endPolymorphRuntime(runtime,'dispelled'),name:'浪涌变形术',nameEn:'Surge Polymorph',summary:'变形术已驱散，恢复原形',summaryEn:'Polymorph dispelled; original form restored'};
 }
 if(s.ability==='wild-surge-glow-turn'||s.ability==='wild-surge-glow-sync')return {runtime,name:'浪涌明亮光照',nameEn:'Surge bright light',...resolveGlow(combat,s,c.name,id)};
 if(s.ability==='wild-surge-veil-sync'||s.ability==='wild-surge-veil-ended')return {runtime,name:'浪涌范围隐形',nameEn:'Surge area invisibility',...resolveVeil(combat,s,id)};
 if(s.ability==='wild-surge-flight-applied'||s.ability==='wild-surge-flight-dispelled'||s.ability==='wild-surge-flight-land')return {name:'浪涌飞行术',nameEn:'Surge Fly',...resolveSurgeFlight(c,combat,s,runtime,id,die)};
 if(s.ability==='wild-surge-levitate-support'||s.ability==='wild-surge-levitate-move'||s.ability==='wild-surge-aerial-dispelled'||s.ability==='wild-surge-aerial-settled')return {runtime,name:'浪涌浮空术',nameEn:'Surge Levitate',...resolveAerial(c,combat,s,id)};
 if(s.ability==='wild-surge-astral-return')return {runtime,name:'星界返回',nameEn:'Astral return',...recordAstralReturn(combat,s,id)};
 if(s.ability==='wild-surge-flumph-count'){
  const record=state.records.find(r=>r.id===s.id);
  if(!record||record.applied||record.choice===null||![37,38].includes(record.rolls[record.choice])||record.flumphCount!==undefined)throw new CharacterRuntimeError('Choose an unresolved flumph surge whose count is not yet rolled');
  record.flumphCount=s.roll??die(6);
  return {runtime,name:'浪涌气孢数量',nameEn:'Surge flumph count',summary:`1d6=${record.flumphCount}只气孢`,summaryEn:`1d6=${record.flumphCount} flumphs`};
 }
 if(s.ability==='wild-surge-creature-departed')return {runtime,name:'浪涌生物消失',nameEn:'Surge creature departure',...recordSurgeCreatureDeparture(combat,s,id)};
 if(s.ability==='wild-surge-area-ended'){
  const area=state.areas?.find(a=>a.cast.id===s.castId);
  if(!area||area.seconds===0||area.ending)throw new CharacterRuntimeError('Choose an active surge area');
  if(s.reason==='wind'&&(area.cast.spellId!=='fog-cloud'||s.windMph===undefined))throw new CharacterRuntimeError('Fog Cloud requires wind of at least 10 mph to disperse');
  if(s.reason!=='wind'&&s.windMph!==undefined)throw new CharacterRuntimeError('Wind speed only applies to wind dispersal');
  area.seconds=0;area.ending={id,reason:s.reason,note:s.note};
  return {runtime,name:'浪涌区域结束',nameEn:'Surge area ended',summary:`${area.cast.name}：${s.note}`,summaryEn:`${area.cast.nameEn}: ${s.note}`};
 }
 if(s.ability==='wild-surge-ignite'){
  const effect=state.fireTouch;
  if(!effect||effect.seconds<=0||effect.sourceId!==s.sourceId)throw new CharacterRuntimeError('The fire touch surge is no longer active');
  state.ignitions=[{id,sourceId:s.sourceId,at:new Date().toISOString(),object:s.object,holder:s.holder},...(state.ignitions??[])].slice(0,100);
  return {name:'浪涌触碰起火',nameEn:'Surge fire touch',runtime,summary:`触碰可燃物${s.object}，物品起火`,summaryEn:`Touched flammable object ${s.object}; it bursts into flame`};
 }
 if(s.ability==='wild-surge-appearance-end'){
  const effect=state.appearance?.[s.kind];
  if(!effect?.active||effect.sourceId!==s.sourceId||appearanceReasons[s.kind]!==s.reason)throw new CharacterRuntimeError('Choose the active appearance effect and its matching ending condition');
  effect.active=false;if(effect.seconds!==null)effect.seconds=0;effect.ended={reason:s.reason,at:new Date().toISOString()};
  return {name:'浪涌外观',nameEn:'Surge appearance',runtime,summary:`已记录外观效果结束：${appearanceLabels[s.kind][0]}`,summaryEn:`Recorded appearance effect ended: ${appearanceLabels[s.kind][1]}`};
 }
 if(s.ability==='mirror-image-ended'||s.ability==='wild-surge-mirror-attack'||s.ability==='wild-surge-mirror-dismiss')return {name:'镜影术',nameEn:'Mirror Image',runtime,...resolveSurgeMirror(c,combat,s,id,die)};
 if(s.ability==='wild-surge-necrotic-self-record'||s.ability==='wild-surge-necrotic-self'||s.ability==='wild-surge-necrotic-target'||s.ability==='wild-surge-necrotic-heal')return {name:'浪涌暗蚀',nameEn:'Surge necrotic damage',...resolveSurgeNecrotic(c,combat,s,runtime,id,die)};
 if(s.ability==='wild-surge-piercing-applied')return {name:'浪涌穿刺易伤',nameEn:'Surge piercing vulnerability',runtime,...applySurgePiercing(combat,s)};
 if(s.ability==='wild-surge-poison-applied')return {name:'浪涌中毒',nameEn:'Surge poison',runtime,...applySurgePoison(combat,s)};
 if(s.ability==='wild-surge-lightning-applied')return {name:'浪涌闪电',nameEn:'Surge lightning',runtime,...applySurgeLightning(state,s)};
 if(s.ability==='wild-surge-teleport'){
  const confusion=selfConfusionTurnIssue(combat,'bonus');if(confusion)throw new CharacterRuntimeError(confusion);
  const effect=state.teleport;
  if(!effect||effect.seconds<=0||effect.sourceId!==s.sourceId)throw new CharacterRuntimeError('This surge teleport is no longer active');
  if(!combat.classState.ownTurn||cannotAct(c,combat)||runtime.currentHp<=0||runtime.lifeStatus==='dead')throw new CharacterRuntimeError('Surge teleport requires your own turn and ability to act');
  if(sorceryBonusUsed(combat))throw new CharacterRuntimeError('An available bonus action is required');
  const plane=recordLocalTeleport(combat,s.to,id,s.destinationPlane);
  effect.last={plane,id,at:new Date().toISOString(),from:s.from,to:s.to,feet:s.feet};
  combat.classState.attacks.bonusUsed=true;
  return {name:'浪涌传送',nameEn:'Surge teleport',summary:`附赠动作：从${s.from}传送至${s.to}，${s.feet}尺`,summaryEn:`Bonus action: teleport ${s.feet} ft from ${s.from} to ${s.to}`,runtime};
 }
 if(s.ability==='wild-magic-surge'){
  const w=state.window;if(!hasSurge(c)||!w||w.castId!==s.castId||w.turn!==combat.classState.turn)throw new CharacterRuntimeError('Use the immediate window after a leveled sorcerer spell');
  const pending=state.records.filter(r=>!r.applied);if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending surge records first');
  let d20:number|null=null;
  if(s.reason==='check'){if(state.checkedTurn===combat.classState.turn)throw new CharacterRuntimeError('The Wild Magic d20 was already rolled this turn');d20=s.roll??die(20);state.checkedTurn=combat.classState.turn;}
  else {if(s.roll!==undefined||w.direct||!w.tidesId||!combat.classState.sorcerer.tides?.used||combat.classState.sorcerer.tides.last?.id!==w.tidesId)throw new CharacterRuntimeError('A spent Tides use at casting is required for this direct surge');w.direct=true;}
  const noSurge=d20!==null&&d20!==1;
  state.records=[{id,castId:w.castId,name:w.name,nameEn:w.nameEn,at:new Date().toISOString(),reason:s.reason,d20,controlled:w.controlled,tidesId:w.tidesId,rolls:[],choice:null,applied:noSurge,note:''},...pending,...state.records.filter(r=>r.applied)].slice(0,40);
  summary=noSurge?`浪涌检查d20=${d20}，未触发`:'DM要求的浪涌待掷d100';summaryEn=noSurge?`Wild Magic check d20=${d20}: no surge`:'DM-required surge awaits d100';
 }else{
  const r=state.records.find(r=>r.id===s.id);if(!r||r.applied)throw new CharacterRuntimeError('This pending surge record is unavailable');
  if(s.ability==='wild-surge-roll'){
   if(r.rolls.length)throw new CharacterRuntimeError('Surge percentile dice were already rolled');const count=r.controlled?2:1;if(s.rolls&&s.rolls.length!==count)throw new CharacterRuntimeError(`Enter ${count} d100 result(s)`);
   r.rolls=s.rolls??Array.from({length:count},()=>die(100));r.choice=count===1?0:null;
   let restored=false;const t=combat.classState.sorcerer.tides;if(r.reason==='tides'&&t?.used&&t.last?.id===r.tidesId){t.used=false;t.armed=null;restored=true;}
   summary=`浪涌d100：${r.rolls.join(' / ')}${count===2?'；操控混沌选择其中一个结果':''}${restored?'；已恢复混乱之潮':''}`;summaryEn=`Surge d100: ${r.rolls.join(' / ')}${count===2?'; Controlled Chaos: choose one result':''}${restored?'; Tides of Chaos restored':''}`;
  }else if(s.ability==='wild-surge-choose'){
   if(r.choice!==null||s.index>=r.rolls.length)throw new CharacterRuntimeError('Choose one of the rolled, unresolved percentile results');r.choice=s.index;summary=`选择浪涌结果${r.rolls[s.index]}`;summaryEn=`Selected surge result ${r.rolls[s.index]}`;
  }else if(s.ability==='wild-surge-effect'){
   if(r.choice===null||!r.rolls.length)throw new CharacterRuntimeError('Roll and choose the surge result first');
   const result=r.rolls[r.choice];
   if(s.reincarnation&&result!==91&&result!==92)throw new CharacterRuntimeError('This surge does not grant Reincarnate');
   if(s.polymorph&&result!==77&&result!==78)throw new CharacterRuntimeError('This surge does not cast Polymorph');
   if(s.glow&&result!==75&&result!==76)throw new CharacterRuntimeError('This surge does not create blinding light');
   if(s.veil&&result!==69&&result!==70)throw new CharacterRuntimeError('This surge does not make nearby creatures invisible');
   if(s.flight&&result!==87&&result!==88)throw new CharacterRuntimeError('This surge does not cast Fly');
   if(s.levitate&&result!==45&&result!==46)throw new CharacterRuntimeError('This surge does not cast Levitate');
   if(s.astral&&result!==31&&result!==32)throw new CharacterRuntimeError('This surge does not transport you to the Astral Plane');
   if(s.flumphs&&result!==37&&result!==38)throw new CharacterRuntimeError('This surge does not create flumphs');
   if(s.creature&&!surgeCreatureKind(result))throw new CharacterRuntimeError('This surge does not create a modron or unicorn');
   if(s.alcoholRolls&&result!==53&&result!==54)throw new CharacterRuntimeError('This surge does not roll alcohol immunity duration');
   if(s.alteration&&!alterationForRoll(result))throw new CharacterRuntimeError('This surge does not alter height or age');
   if(s.necrotic&&result!==83&&result!==84)throw new CharacterRuntimeError('This surge does not cause necrotic damage and healing');
   if(s.piercing&&result!==95&&result!==96)throw new CharacterRuntimeError('This surge does not cause piercing vulnerability');
   if(s.poison&&result!==73&&result!==74)throw new CharacterRuntimeError('This surge does not poison a random creature');
   if(s.fear&&result!==67&&result!==68)throw new CharacterRuntimeError('This surge does not cause fear of the nearest creature');
   if(s.lightning&&result!==65&&result!==66)throw new CharacterRuntimeError('This surge does not deal the chosen lightning damage');
   if(s.relocation&&result!==29&&result!==30)throw new CharacterRuntimeError('This surge does not resolve an immediate teleport');
   if(s.pool&&result!==59&&result!==60)throw new CharacterRuntimeError('This surge does not restore a spell slot');
   const failure=surgeCastingFailure(c,combat,result,rules);
   if(failure){
    r.castingFailure=failure;r.applied=true;
    summary=`浪涌施法失败：${failure.message}；本次结果已结束`;summaryEn=`Surge casting failed: ${failure.messageEn}; this result is resolved`;
    r.note=`${summary} / ${summaryEn}`;
    return {name:'狂野魔法浪涌',nameEn:'Wild Magic Surge',summary,summaryEn,runtime};
   }
   const alteration=alterationForRoll(result);
   const appearance=appearanceForRoll(result);
   const manifestation=manifestationForRoll(result);
   if(result===77||result===78){
    if(s.rolls||!s.polymorph)throw new CharacterRuntimeError('Confirm Polymorph components and target shapechanger status');
    const created=castSurgePolymorph(c,combat,s.polymorph,r.id,id,runtime,die,rules);runtime=created.runtime;summary=created.summary;summaryEn=created.summaryEn;
   }else if(result===75||result===76){
    if(s.rolls||!s.glow)throw new CharacterRuntimeError('Confirm the bright light scope');
    const created=createGlow(combat,s.glow,r.id,id);summary=created.summary;summaryEn=created.summaryEn;
   }else if(result===69||result===70){
    if(s.rolls||!s.veil)throw new CharacterRuntimeError('List all other creatures within 30 feet');
    const created=createVeil(combat,s.veil,c.name,r.id,id);summary=created.summary;summaryEn=created.summaryEn;
   }else if(result===87||result===88){
    if(s.rolls||!s.flight)throw new CharacterRuntimeError('Record all Fly candidates and willingness before random selection');
    const created=castSurgeFly(c,combat,s.flight,r.id,id,rules?.spell('fly'),die);summary=created.summary;summaryEn=created.summaryEn;
   }else if(result===45||result===46){
    if(s.rolls||!s.levitate)throw new CharacterRuntimeError('Record weight and initial Levitate position');
    const result=castSurgeLevitate(combat,r.id,id,rules?.spell('levitate'),s.levitate);summary=result.summary;summaryEn=result.summaryEn;
   }else if(result===31||result===32){
    if(s.rolls||!s.astral)throw new CharacterRuntimeError('Record your original plane and location');
    const created=createAstral(combat,s.astral,r.id,id);summary=created.summary;summaryEn=created.summaryEn;
   }else if(result===37||result===38){
    if(s.rolls||!s.flumphs)throw new CharacterRuntimeError('Place the recorded flumphs without healing dice');
    const created=createSurgeFlumphs(combat,s.flumphs,r.flumphCount,r.id,id,c.name);summary=created.summary;summaryEn=created.summaryEn;
   }else if(surgeCreatureKind(result)){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.creature)throw new CharacterRuntimeError('Record the DM-controlled creature and its initial placement');
    const created=createSurgeCreature(combat,result,s.creature,r.id,id);summary=created.summary;summaryEn=created.summaryEn;
   }else if(result===81||result===82){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    grantSurgeAction(combat,r.id);summary='浪涌：立即获得一个额外动作';summaryEn='Surge: take one additional action immediately';
   }else if(result===57||result===58){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.fireTouch={sourceId:r.id,seconds:60};summary='浪涌：1分钟内触碰可燃物使其起火，其他生物穿戴或携带者除外';summaryEn='Surge: for one minute, touched flammable objects ignite unless worn or carried by another creature';
   }else if(result===53||result===54){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    const rolls=s.alcoholRolls??Array.from({length:5},()=>die(6)),days=rolls.reduce((sum,value)=>sum+value,0);
    state.alcohol={sourceId:r.id,rolls,seconds:days*86400};summary=`浪涌：免于饮酒醉酒，5d6=${rolls.join('+')}=${days}天`;summaryEn=`Surge: immune to intoxication by alcohol; 5d6=${rolls.join('+')}=${days} days`;
   }else if(alteration){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.alteration)throw new CharacterRuntimeError('Confirm the current height or age before applying the change');
    const result=resolveAlteration(combat,alteration,s.alteration,r.id,id,die);summary=result.summary;summaryEn=result.summaryEn;
   }else if(appearance){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    (state.appearance??={})[appearance]={sourceId:r.id,active:true,seconds:appearance==='hair'?86400:null};
    summary=`浪涌：${appearanceLabels[appearance][0]}`;summaryEn=`Surge: ${appearanceLabels[appearance][1]}`;
   }else if(manifestation){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    (state.manifestations??={})[manifestation]={sourceId:r.id,seconds:60};
    summary=`浪涌：${manifestationLabels[manifestation][0]}，持续1分钟`;summaryEn=`Surge: ${manifestationLabels[manifestation][1]} for one minute`;
   }else if(result===3||result===4){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.seeInvisible={sourceId:r.id,seconds:60};summary='浪涌：1分钟内可看见视线内的隐形生物';summaryEn='Surge: for one minute, see invisible creatures within your line of sight';
   }else if(result===85||result===86){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    castSurgeMirror(combat,r.id,id,rules?.spell('mirror-image'));summary='浪涌：施放镜影术，三个镜像持续1分钟，无需专注';summaryEn='Surge: cast Mirror Image; three duplicates for one minute, no concentration';
   }else if(result===83||result===84){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.necrotic)throw new CharacterRuntimeError('List all other creatures within 30 feet');
    const result=createSurgeNecrotic(combat,s.necrotic,r.id,id,die);summary=result.summary;summaryEn=result.summaryEn;
   }else if(result===95||result===96){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.piercing)throw new CharacterRuntimeError('List all other creatures within 30 feet');
    const result=createSurgePiercing(combat,s.piercing,r.id,id,tabletop);summary=result.summary;summaryEn=result.summaryEn;
   }else if(result===73||result===74){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.poison)throw new CharacterRuntimeError('List all creatures within 60 feet, including yourself');
    const result=createSurgePoison(combat,s.poison,r.id,id,die,tabletop);summary=result.summary;summaryEn=result.summaryEn;
   }else if(result===67||result===68){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.fear)throw new CharacterRuntimeError('Identify the nearest creature causing fear');
    if(combat.selfEffects.length>=40)throw new CharacterRuntimeError('Resolve existing self effects before adding another');
    combat.selfEffects.push({id,surgeSourceId:r.id,fearSource:s.fear.creature,name:`浪涌恐惧：${s.fear.creature}`,nameEn:`Surge fear: ${s.fear.creature}`,kind:'other',fromSpell:false,conditions:['frightened'],expiry:{boundary:'end-own-turn',remaining:combat.classState.ownTurn?2:1}});
    summary=`浪涌：恐惧最近生物${s.fear.creature}，至下一个自己回合结束`;
    summaryEn=`Surge: frightened of nearest creature ${s.fear.creature} until the end of your next turn`;
   }else if(result===65||result===66){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.lightning)throw new CharacterRuntimeError('Choose up to three creatures within 30 ft');
    const result=createSurgeLightning(state,s.lightning,r.id,id,die,tabletop);summary=result.summary;summaryEn=result.summaryEn;
   }else if(surgeAreaSpell(result)){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.area)throw new CharacterRuntimeError('Record the area at your current location');
    const spellId=surgeAreaSpell(result)!;castSurgeArea(c,combat,r.id,id,rules?.spell(spellId),spellId,s.area);
    summary=`浪涌：在${s.area.location}以自身为中心施放${state.areas![0].cast.name}，不占专注；按区域及目标记录结算`;
    summaryEn=`Surge: cast ${state.areas![0].cast.nameEn} centered on yourself at ${s.area.location}, without concentration; resolve the area and target records`;
   }else if(result===29||result===30){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    if(!s.relocation)throw new CharacterRuntimeError('Choose a visible, unoccupied destination within 60 ft');
    const conditions=activeConditions(c,combat);
    if(conditions.has('blinded')||conditions.has('unconscious'))throw new CharacterRuntimeError('You must be able to see the teleport destination');
    const plane=recordLocalTeleport(combat,s.relocation.to,id,s.relocation.destinationPlane);
    state.relocation={plane,sourceId:r.id,id,at:new Date().toISOString(),from:s.relocation.from,to:s.relocation.to,feet:s.relocation.feet};
    summary=`浪涌：从${s.relocation.from}传送至可见空位${s.relocation.to}，${s.relocation.feet}尺`;
    summaryEn=`Surge: teleport ${s.relocation.feet} ft from ${s.relocation.from} to visible, unoccupied ${s.relocation.to}`;
   }else if(result===9||result===10){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    castSurgeMissiles(c,combat,r.id,id,rules?.spell('magic-missile'));summary='浪涌：施放5环魔法飞弹，请分配七枚飞弹并结算伤害';summaryEn='Surge: cast level-5 Magic Missile; allocate seven darts and resolve damage';
   }else if(result===7||result===8){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    castSurgeFireball(c,combat,r.id,id,rules?.spell('fireball'));summary='浪涌：以自身为中心施放3环火球术，免法术位且禁止超魔；请结算自身与范围内目标';summaryEn='Surge: cast level-3 Fireball centered on yourself, without a slot or Metamagic; resolve yourself and targets in the area';
   }else if(result===1||result===2){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.recurring={sourceId:r.id,castId:r.castId,seconds:60};summary='浪涌：1分钟内，每次自己回合开始再掷浪涌表，忽略01–02';summaryEn='Surge: roll on the table at each turn start for one minute, ignoring 01–02';
   }else if(result===15||result===16){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.regeneration={sourceId:r.id,seconds:60};summary='浪涌：接下来1分钟，每次自己回合开始恢复5生命';summaryEn='Surge: regain 5 HP at the start of each of your turns for one minute';
   }else if(result===43||result===44){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.teleport={sourceId:r.id,seconds:60};summary='浪涌：1分钟内，每个自己回合可以附赠动作传送至多20尺';summaryEn='Surge: for one minute, teleport up to 20 ft as a bonus action on each of your turns';
   }else if(result===41||result===42){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.plant={sourceId:r.id,active:true};summary='浪涌：变为盆栽，失能且全伤害易伤，至下一次自己回合开始或生命降至0';summaryEn='Surge: potted plant, incapacitated and vulnerable to all damage until your next turn starts or you drop to 0 HP';
   }else if(result===89||result===90){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.invisibility={sourceId:r.id,seconds:60};summary='浪涌：隐形且无法被听见，持续1分钟，攻击或施法后结束';summaryEn='Surge: invisible and inaudible for one minute, ending after attacking or casting a spell';
   }else if(result===93||result===94){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.growth={sourceId:r.id,seconds:60};summary='浪涌：体型增大一级，持续1分钟';summaryEn='Surge: size increases by one category for one minute';
   }else if(result===33||result===34){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.nextDamage={sourceId:r.id,seconds:60};summary='浪涌：1分钟内下一次伤害法术取最大伤害';summaryEn='Surge: maximize the next damaging spell cast within one minute';
   }else if(result===21||result===22){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.nextSave={sourceId:r.id,seconds:60};summary='浪涌：1分钟内下一次需要豁免的法术，其目标豁免具有劣势';summaryEn='Surge: creatures have disadvantage against your next saving-throw spell cast within one minute';
   }else if(result===25||result===26){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.eye={sourceId:r.id,seconds:60};summary='浪涌：额头长出眼睛，1分钟内依赖视觉的感知检定具有优势';summaryEn='Surge: a forehead eye grants advantage on Wisdom (Perception) checks relying on sight for one minute';
   }else if(result===27||result===28){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.bonusCasting={sourceId:r.id,seconds:60};summary='浪涌：1分钟内，施法时间为1动作的法术改为1附赠动作';summaryEn='Surge: one-action spells take one bonus action for one minute';
   }else if(result===49||result===50){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.mute={sourceId:r.id,seconds:60};summary='浪涌：1分钟内无法说话，说话时冒出粉红气泡';summaryEn='Surge: unable to speak for one minute; attempts produce pink bubbles';
   }else if(result===51||result===52){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.shield={sourceId:r.id,seconds:60};summary='浪涌：1分钟内AC增加2，免疫魔法飞弹';summaryEn='Surge: +2 AC and immunity to Magic Missile for one minute';
   }else if(result===71||result===72){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    state.resistance={sourceId:r.id,seconds:60};summary='浪涌：1分钟内对所有伤害具有抗性';summaryEn='Surge: resistance to all damage for one minute';
   }else if(result===91||result===92){
    if(!s.reincarnation||s.rolls)throw new CharacterRuntimeError('Record the Reincarnate repeat ruling');
    state.reincarnation=beginReincarnationWindow(state.reincarnation??{windows:[],events:[]},{id,sourceId:r.id,repeat:s.reincarnation.repeat});
    summary='浪涌：一分钟内真正死亡时立即进入转生结算';summaryEn='Surge: immediately resolve Reincarnate on actual death within one minute';
   }else if(result===39||result===40){
    const rolls=s.rolls??[die(10),die(10)],before=runtime.currentHp;
    runtime=applyCharacterRuntimeAction(runtime,{type:'heal',amount:rolls[0]+rolls[1]});
    summary=`浪涌治疗：2d10=${rolls.join('+')}；实际恢复${runtime.currentHp-before}生命`;
    summaryEn=`Surge healing: 2d10=${rolls.join('+')}; restored ${runtime.currentHp-before} HP`;
   }else if(result===59||result===60){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    const choices=lowestSurgeSlots(c,runtime);
    if(!choices.length){if(s.pool)throw new CharacterRuntimeError('No expended spell slot can be restored');summary='浪涌：没有可恢复的已用法术位';summaryEn='Surge: no expended spell slot to restore';}
    else{
     const slot=s.pool?choices.find(slot=>slot.pool===s.pool):choices.length===1?choices[0]:undefined;
     if(!slot)throw new CharacterRuntimeError('Choose a pool with an expended slot at the lowest level');
     runtime=applyCharacterRuntimeAction(runtime,slot.pool==='pact'?{type:'returnSpellSlot',pool:'pact'}:{type:'returnSpellSlot',pool:slot.pool,level:slot.level});
     summary=`浪涌恢复1个${slot.level}环法术位（${slot.pool}）`;summaryEn=`Surge restored one level ${slot.level} slot (${slot.pool})`;
    }
   }else if(result===99||result===100){
    if(s.rolls)throw new CharacterRuntimeError('This surge does not roll healing dice');
    let restored=0;
    for(const resourceId of [CLASS_POINTS,ADEPT_POINTS]){const pool=runtime.featureResources[resourceId];if(pool&&!pool.inactive&&pool.used>0){restored+=pool.used;runtime=applyCharacterRuntimeAction(runtime,{type:'returnFeatureResource',resourceId,amount:pool.used});}}
    summary=`浪涌恢复${restored}术法点`;summaryEn=`Surge restored ${restored} sorcery points`;
   }else throw new CharacterRuntimeError('This surge effect is not supported by this operation');
   r.applied=true;r.note=`${summary} / ${summaryEn}`;
  }else{
   if(r.choice===null||!r.rolls.length)throw new CharacterRuntimeError('Roll and choose the surge result first');r.applied=true;r.note=s.note;summary='已记录桌面落实的浪涌效果';summaryEn='Recorded surge effect resolved at the table';
  }
 }
 if(s.ability==='wild-surge-roll'||s.ability==='wild-surge-choose'){
  const chosen=state.records.find(r=>r.id===s.id)!;
  if(chosen.reason==='recurring'&&chosen.choice!==null&&chosen.rolls[chosen.choice]<=2){chosen.applied=true;chosen.note='回合浪涌忽略01–02 / Turn-start surge ignores 01–02';summary+='；忽略01–02';summaryEn+='; ignore 01–02';}
  if(!chosen.applied&&chosen.choice!==null){
   const failure=surgeCastingFailure(c,combat,chosen.rolls[chosen.choice],rules);
   if(failure){chosen.castingFailure=failure;chosen.applied=true;chosen.note=`浪涌施法失败：${failure.message} / Surge casting failed: ${failure.messageEn}`;summary+=`；${failure.message}，本次结果已结束`;summaryEn+=`; ${failure.messageEn}; this result is resolved`;}
  }
 }
 return {name:'狂野魔法浪涌',nameEn:'Wild Magic Surge',summary,summaryEn,runtime};
}
