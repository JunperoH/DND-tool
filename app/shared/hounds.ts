import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {classLevel} from './combat-character.js';
import {activeConditions,cannotAct} from './conditions.js';
import {sorceryBonusUsed,SORCERY_POINTS} from './sorcerer-combat.js';
import {houndSelections} from './hound-state.js';
export const HOUND='shadow-magic--hound-of-ill-omen--lvl6';
export const hasHound=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'shadow-magic',6,HOUND);
const schema=z.discriminatedUnion('ability',houndSelections);
export type HoundSelection=z.input<typeof schema>;
export const isHoundSelection=(s:{ability:string}):s is HoundSelection=>houndSelections.some(v=>v.shape.ability.value===s.ability);
function fail(s:string):never{throw new CharacterRuntimeError(s);}
export function resolveHound(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:HoundSelection,requestId:string,die:(s:number)=>number,tabletop=false){
 const s=schema.parse(input),hounds=combat.classState.sorcerer.hounds??=[];
 const rolls=(count:number,sides:number,manual?:number[])=>{const dice=manual??Array.from({length:count},()=>die(sides));if(dice.length!==count||dice.some(n=>!Number.isInteger(n)||n<1||n>sides))fail('Enter the required raw dice');return dice;};
 const result=(summary:string,summaryEn:string,runtime=current)=>({runtime,name:'凶兆猎犬',nameEn:'Hound of Ill Omen',summary,summaryEn});
 if(s.ability==='hound-of-ill-omen'){
  if(!hasHound(c)||!combat.classState.ownTurn||cannotAct(c,combat)||current.currentHp<=0||sorceryBonusUsed(combat))fail('Hound summoning requires Shadow Magic level 6 and an available bonus action on your turn');
  if(activeConditions(c,combat).has('charmed')&&!s.targetNotCharmer)fail('Confirm the designated target is not your charmer');
  if(hounds.filter(h=>!h.ended).length>=20)fail('Resolve existing hounds before summoning another');
  const retained=hounds.filter(h=>!h.ended||h.attacks.some(a=>!a.applied&&(!tabletop||!a.save)));if(retained.length>=40)fail('Resolve pending hound records before summoning another');
  const runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:3});
  const initiative=rolls(1,20,s.initiative?[s.initiative]:undefined)[0]+2;
  combat.classState.sorcerer.hounds=[...retained,...(retained.length<39?hounds.filter(h=>!retained.includes(h)).slice(-(39-retained.length)):[]),{id:requestId,target:s.target,at:new Date().toISOString(),remaining:300,hp:37,temp:Math.floor(classLevel(c,'sorcerer')/2),initiative,ended:null,turn:0,active:false,actionUsed:false,reactionUsed:false,movement:50,distance:30,conditions:[],attacks:[]}];
  combat.classState.attacks.bonusUsed=true;
  return result(`附赠动作，消耗3术法点；召唤猎犬追踪${s.target}，先攻${initiative}，持续5分钟`,`Bonus action, 3 SP; hound targets ${s.target}, initiative ${initiative}, lasts 5 minutes`,runtime);
 }
 if(s.ability==='hound-time')fail('Use the shared time dispatcher');
 const h=hounds.find(h=>h.id===s.id);if(!h)fail('Choose a summoned hound');
 const follow=s.ability==='hound-bite-save'||s.ability==='hound-applied';
 if(h.ended&&!follow)fail('This hound has disappeared');
 const damage=(n:number)=>{const absorbed=Math.min(h.temp,n);h.temp-=absorbed;h.hp=Math.max(0,h.hp-(n-absorbed));if(!h.hp){h.ended='hp-zero';h.active=false;}};
 const unable=h.conditions.some(c=>['incapacitated','stunned','paralyzed','unconscious','petrified'].includes(c));
 if(s.ability==='hound-turn'){
  if(s.phase==='start'){if(s.insideObject)fail('Inside-object damage is checked at turn end');if(h.active)fail('End this hound turn first');h.active=true;h.turn++;h.actionUsed=false;h.reactionUsed=false;h.movement=50;}
  else{if(!h.active)fail('The hound turn has not started');h.active=false;if(s.insideObject)damage(h.conditions.includes('petrified')?2:5);}
  return result(`${h.target}猎犬：${s.phase==='start'?'开始回合，自动知晓指定目标位置':'回合结束'}${s.insideObject?'，物体内力场伤害已结算':''}`,`Hound for ${h.target}: ${s.phase==='start'?'turn started; automatically knows target location':'turn ended'}${s.insideObject?'; inside-object force damage applied':''}`);
 }
 if(s.ability==='hound-position'){h.distance=s.distance;return result(`猎犬距${h.target} ${s.distance}尺`,`Hound distance to ${h.target}: ${s.distance} ft`);}
 if(s.ability==='hound-condition'){h.conditions=[...new Set(s.conditions)];return result('已更新猎犬状态','Hound conditions updated');}
 if(s.ability==='hound-target-zero'){h.ended='target-zero';h.active=false;return result('目标降至0生命，猎犬消失','Target reached 0 HP; hound disappeared');}
 if(s.ability==='hound-hp'){if(s.heal)h.hp=Math.min(37,h.hp+s.amount);else damage(s.immune?0:Math.floor(s.amount/(s.resistant||h.conditions.includes('petrified')?2:1))*(s.vulnerable?2:1));return result(`猎犬生命${h.hp}，临时生命${h.temp}`,`Hound HP ${h.hp}, temporary HP ${h.temp}`);}
 if(s.ability==='hound-move'){
  if(!h.active||unable||h.conditions.some(c=>['restrained','grappled'].includes(c)))fail('Hound cannot move now');
  const cost=s.feet*(1+Number(s.difficult)+Number(h.conditions.includes('prone')));if(cost>h.movement||s.distance>h.distance||h.distance-s.distance>s.feet)fail('Movement must use the most direct route toward the target and stay within remaining speed');h.movement-=cost;h.distance=s.distance;return result(`猎犬移动${s.feet}尺，剩余移动${h.movement}尺`,`Hound moved ${s.feet} ft; movement remaining ${h.movement} ft`);
 }
 if(s.ability==='hound-attack'){
  if(unable||h.distance>5|| (s.reaction?(h.reactionUsed||!s.provokes):(!h.active||h.actionUsed)))fail('Bite needs an eligible action or target-only opportunity attack within 5 ft');
  const pending=h.attacks.filter(a=>!a.applied&&(!tabletop||!a.save));
  if(pending.length>=40)fail('Resolve pending hound saves first');
  const advantage=s.advantage||s.packTactics,dis=s.disadvantage||h.conditions.some(c=>['blinded','poisoned','frightened','prone','restrained'].includes(c));const mode=advantage===dis?'normal':advantage?'advantage':'disadvantage';
  const dice=rolls(mode==='normal'?1:2,20,s.rolls),kept=mode==='disadvantage'?Math.min(...dice):Math.max(...dice),total=kept+5,outcome=kept===1?'miss':kept===20?'critical':total>=s.ac?'hit':'miss';
  const damageDice=outcome==='miss'?[]:rolls(outcome==='critical'?4:2,6,s.damageRolls);if(outcome==='miss'&&s.damageRolls)fail('A missed Bite does not roll damage');
  const base=outcome==='miss'?0:damageDice.reduce((a,b)=>a+b,3),damage=s.immune?0:Math.floor(base/(s.resistant?2:1))*(s.vulnerable?2:1);
  const archived=pending.length<39?h.attacks.filter(a=>!pending.includes(a)).slice(-(39-pending.length)):[];
  h.attacks=[...pending,...archived,{id:requestId,at:new Date().toISOString(),turn:h.turn,reaction:s.reaction,dice,mode,total,ac:s.ac,outcome,damageDice,damage,save:null,applied:outcome==='miss'}];
  if(s.reaction)h.reactionUsed=true;else h.actionUsed=true;
  return result(`猎犬啮咬${h.target}：命中${total}，${outcome}，穿刺伤害${damage}${outcome==='miss'?'':'；待DC13力量豁免'}`,`Hound bites ${h.target}: attack ${total}, ${outcome}, ${damage} piercing${outcome==='miss'?'':'; DC 13 STR save pending'}`);
 }
 const a=h.attacks.find(a=>a.id===s.attackId);if(!a||a.applied||a.outcome==='miss')fail('Choose a pending successful Bite');
 if(s.ability==='hound-bite-save'){if(a.save)fail('Bite save already recorded');const dice=rolls(s.mode==='normal'?1:2,20,s.rolls),total=(s.mode==='disadvantage'?Math.min(...dice):Math.max(...dice))+s.bonus;a.save={dice,total,passed:total>=13,mode:s.mode};return result(`${h.target}力量豁免${total}/13：${total>=13?'成功':'倒地'}`,`${h.target} STR save ${total}/13: ${total>=13?'passed':'prone'}`);}
 if(!a.save)fail('Resolve the Bite STR save before applying');a.applied=true;return result('已在指定目标卡落实啮咬结果','Bite result applied on designated target sheet');
}
