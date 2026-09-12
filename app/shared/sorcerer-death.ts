import {hasTides,tidesReady,armTides,consumeTides} from './tides-chaos.js';
import {z} from 'zod';
import {hasTrance,tranceMinimum} from './trance-order-state.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import {applyCharacterRuntimeAction,CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
import {ownsFavoredByGods,FAVORED_BY_GODS_RESOURCE} from './sorcerer-favored.js';
export const favoredDeathSelections=[
 z.object({ability:z.literal('roll-favored-death-save'),roll:z.number().int().min(1).max(20).optional(),rolls:z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),useTides:z.boolean().optional(),otherMode:z.enum(['normal','advantage','disadvantage','both']).default('normal'),applyMinimum:z.boolean().optional(),bonus:z.number().int().min(-100).max(100).default(0),modifierReason:z.string().trim().max(200).default('')}),
 z.object({ability:z.literal('resolve-favored-death-save'),saveId:z.string().uuid(),useFavored:z.boolean(),stillResolving:z.literal(true),rolls:z.tuple([z.number().int().min(1).max(4),z.number().int().min(1).max(4)]).optional()}),
] as const;
const schema=z.discriminatedUnion('ability',favoredDeathSelections);
export const isFavoredDeathSelection=(s:{ability:string}):s is z.input<typeof schema>=>favoredDeathSelections.some(x=>x.shape.ability.value===s.ability);
export function reconcileFavoredDeath(combat:CombatState,current:CharacterRuntimeState){const save=combat.classState.sorcerer.deathSave;if(save?.status==='pending'&&(current.currentHp!==0||current.lifeStatus!=='dying'||current.deathSaveFailures!==save.beforeFailures||current.deathSaveSuccesses!==save.beforeSuccesses))save.status='cancelled';}
export function resolveFavoredDeath(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:z.input<typeof schema>,id:string,die:(sides:number)=>number){
 const s=schema.parse(input);reconcileFavoredDeath(combat,current);
 if(current.currentHp!==0||current.lifeStatus!=='dying')throw new CharacterRuntimeError('A dying character is required');
 let runtime=current,save=combat.classState.sorcerer.deathSave;
 if(s.ability==='roll-favored-death-save'){
  if(!ownsFavoredByGods(c)&&!hasTrance(c)&&!hasTides(c))throw new CharacterRuntimeError('This death-save roller requires an actual supported sorcerer feature');
  if(save?.status==='pending')throw new CharacterRuntimeError('Resolve the current death save first');
  if(s.bonus&&!s.modifierReason)throw new CharacterRuntimeError('Explain the death-save modifier');
  const tides=s.useTides??tidesReady(c,combat,'save');
  if(tides&&(!hasTides(c)||combat.classState.sorcerer.tides?.used))throw new CharacterRuntimeError('Tides of Chaos is unavailable');
  const advantage=tides||s.otherMode==='advantage'||s.otherMode==='both',disadvantage=s.otherMode==='disadvantage'||s.otherMode==='both';
  const mode=advantage===disadvantage?'normal':advantage?'advantage':'disadvantage',count=mode==='normal'?1:2;
  if(s.roll!==undefined&&s.rolls)throw new CharacterRuntimeError('Supply one raw dice input');
  const dice=s.rolls??(s.roll!==undefined?[s.roll]:Array.from({length:count},()=>die(20)));
  if(dice.length!==count||dice.some(n=>!Number.isInteger(n)||n<1||n>20))throw new CharacterRuntimeError('Supply the required raw d20 results');
  const roll=mode==='disadvantage'?Math.min(...dice):Math.max(...dice);
  const minimum=s.applyMinimum===false?1:tranceMinimum(c,combat);
  save={id,roll,dice,mode,...(tides?{tidesOfChaos:true}:{}),...(minimum>1?{d20Minimum:minimum}:{}),bonus:s.bonus,total:Math.max(minimum,roll)+s.bonus,modifierReason:s.modifierReason,beforeSuccesses:current.deathSaveSuccesses,beforeFailures:current.deathSaveFailures,status:'pending',favored:null,manual:s.roll!==undefined||s.rolls!==undefined};
  combat.classState.sorcerer.deathSave=save;
  if(tides){armTides(c,combat,'save');consumeTides(c,combat,'save',id);}
 }else{
  if(!save||save.id!==s.saveId||save.status!=='pending')throw new CharacterRuntimeError('This death save is no longer pending');
  if(s.useFavored){
   if(!ownsFavoredByGods(c))throw new CharacterRuntimeError('Favored by the Gods requires the actual Divine Soul feature');
   if((save.total>=10&&Math.max(save.d20Minimum??1,save.roll)!==1)||save.roll===20||save.favored)throw new CharacterRuntimeError('Favored by the Gods requires a failed death save');
   const dice=s.rolls??[die(4),die(4)];if(dice.some(n=>!Number.isInteger(n)||n<1||n>4))throw new CharacterRuntimeError('Enter two raw d4 results');
   runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:FAVORED_BY_GODS_RESOURCE,amount:1});save.favored=dice;save.total+=dice[0]+dice[1];save.manual ||= !!s.rolls;
  }else if(s.rolls)throw new CharacterRuntimeError('Dice require using Favored by the Gods');
 }
 const effectiveD20=Math.max(save.d20Minimum??1,save.roll);
 // Failed rolls remain provisional so even a third failure can be rescued before death is applied.
 if(s.ability==='resolve-favored-death-save'||!ownsFavoredByGods(c)||effectiveD20===20||(effectiveD20!==1&&save.total>=10)){
  const outcome=effectiveD20===20?'criticalSuccess':effectiveD20===1?'criticalFailure':save.total>=10?'success':'failure';
  runtime=applyCharacterRuntimeAction(runtime,{type:'recordDeathSave',outcome});save.status='resolved';
 }
 const rows:RollRecord['rows']=[{name:'死亡豁免',nameEn:'Death save',damageType:'',dice:save.dice??[save.roll],bonus:save.bonus,total:effectiveD20+save.bonus}];
 if(save.favored)rows.push({name:'众神眷恩',nameEn:'Favored by the Gods',damageType:'',dice:save.favored,bonus:0,total:save.favored[0]+save.favored[1]});
 const diceFormula=save.mode==='advantage'?'2d20kh1':save.mode==='disadvantage'?'2d20kl1':'1d20';
 const record:RollRecord={id,...(save.d20Minimum?{d20Minimum:save.d20Minimum}:{}),at:new Date().toISOString(),adjustmentOf:s.ability==='resolve-favored-death-save'?save.id:undefined,name:'死亡豁免',nameEn:'Death save',kind:'damage',purpose:'save',mode:save.mode??'normal',critical:false,manual:save.manual,formula:`${save.d20Minimum?`max(${save.d20Minimum}, ${diceFormula})`:diceFormula} + ${save.bonus}${save.favored?' + 2d4':''}`,total:save.total,rows};combat.history=[record,...combat.history].slice(0,20);
 return {runtime,name:'死亡豁免',nameEn:'Death save',summary:`死亡豁免 ${save.total} / DC 10；${save.status==='pending'?'失败待处理，尚未增加失败次数':`已结算：成功${runtime.deathSaveSuccesses}／失败${runtime.deathSaveFailures}，${runtime.lifeStatus}`}`,summaryEn:`Death save ${save.total} / DC 10; ${save.status==='pending'?'failed, awaiting decision; no failure added yet':`resolved: ${runtime.deathSaveSuccesses} successes / ${runtime.deathSaveFailures} failures, ${runtime.lifeStatus}`}`};
}
