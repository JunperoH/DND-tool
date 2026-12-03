import { activeConditions } from './conditions.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { classLevel, combatAbilityModifier, combatProficiency, hasCombatFeature } from './combat-character.js';
import { channelAreaKind, type ChannelArea } from './cleric-state.js';
import { advanceCombatTime } from './combat-time.js';

export const CHANNEL_RESOURCE = 'rule:channel-divinity';
export const clericFeatures = {
  'turn-undead': 'channel-divinity-turn-undead', 'preserve-life': 'channel-divinity-preserve-life',
  'radiance-dawn': 'light--channel-divinity-radiance-of-the-dawn--lvl2',
  'charm-animals': 'nature--channel-divinity-charm-animals-and-plants--lvl2',
  'orders-demand': 'order--channel-divinity-order-demand--lvl2', 'balm-peace': 'peace--channel-divinity-balm-of-peace--lvl2',
  'divine-intervention': 'divine-intervention',
} as const;
const profile = (name: string, nameEn: string, level = 2) => ({classId:'cleric', level, category:'action' as const, name, nameEn});
export const clericProfiles = {
  'turn-undead': profile('驱散亡灵', 'Turn Undead'), 'preserve-life': profile('守护生命', 'Preserve Life'),
  'radiance-dawn': profile('黎明曙光', 'Radiance of the Dawn'), 'charm-animals': profile('魅惑动植物', 'Charm Animals and Plants'),
  'orders-demand': profile('秩序之令', 'Order’s Demand'), 'balm-peace': profile('和平抚慰', 'Balm of Peace'),
  'divine-intervention': profile('神圣干预', 'Divine Intervention', 10),
};
export type ClericAbility = keyof typeof clericProfiles;
export function isClericAbility(id: string): id is ClericAbility { return Object.hasOwn(clericProfiles, id); }
export const clericFeatureMatches = (id: string, key: string) => isClericAbility(key) && clericFeatures[key] === id;
export const isClericPassive = (id: string) => /^channel-divinity-[123]-rest$/.test(id) || id.startsWith('destroy-undead-cr-') || id === 'divine-intervention-improvement';
export const clericSaveDC = (character: CharacterRecord) => 8 + combatAbilityModifier(character, 'wis') + combatProficiency(character);
export function destroyUndeadCR(character: CharacterRecord) {
  const level = classLevel(character, 'cleric');
  if (level < 5 || !character.features.some((f) => !f.is_custom && f.feature_id?.startsWith('destroy-undead-cr-'))) return null;
  return level >= 17 ? 4 : level >= 14 ? 3 : level >= 11 ? 2 : level >= 8 ? 1 : 0.5;
}
const targetName = z.string().trim().min(1).max(100);
const reference = {effectId:z.string().uuid(), index:z.number().int().min(0).max(39)};
const areaTarget = z.object({ name:targetName, creature:z.enum(['undead','beast','plant','other']).default('other'), cr:z.number().min(0).max(100).nullable().default(null) });
const areaSelection = z.object({targetNotCharmer:z.boolean().default(false), friendlyTo:z.array(targetName).max(40).default([]), targets:z.array(areaTarget).max(40), eligibleTargets:z.literal(true), rolls:z.array(z.number().int().min(1).max(10)).length(2).optional()});
export const clericSelectionSchemas = [
  areaSelection.extend({ability:z.literal('turn-undead')}),
  areaSelection.extend({ability:z.literal('radiance-dawn')}),
  areaSelection.extend({ability:z.literal('charm-animals')}),
  areaSelection.extend({ability:z.literal('orders-demand')}),
  z.object({ability:z.literal('channel-save'), ...reference, result:z.enum(['roll','passed','failed','immune']),
    bonus:z.number().int().min(-100).max(100).default(0), mode:z.enum(['normal','advantage','disadvantage']).default('normal'),
    rolls:z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),
    damageModifier:z.enum(['normal','resistant','vulnerable','immune']).default('normal'), dropHeld:z.boolean().default(false)}),
  z.object({ability:z.literal('channel-target-cr'), ...reference, cr:z.number().min(0).max(100)}),
  z.object({ability:z.literal('channel-target-end'), ...reference, reason:z.enum(['damaged','ended','applied'])}),
  z.object({ability:z.literal('end-channel-area'), effectId:z.string().uuid()}),
  z.object({ability:z.literal('preserve-life'), eligibleTargets:z.literal(true),
    targets:z.array(z.object({name:targetName, self:z.boolean().default(false), amount:z.number().int().min(1).max(100),
      hp:z.number().int().min(0).max(100000).default(0), maxHp:z.number().int().min(1).max(100000).default(1),
      creature:z.enum(['other','undead','construct']).default('other')})).min(1).max(40)}),
  z.object({ability:z.literal('balm-peace'), eligibleMovement:z.literal(true),
    targets:z.array(z.object({name:targetName, rolls:z.array(z.number().int().min(1).max(6)).length(2).optional()})).min(1).max(40)}),
  z.object({ability:z.literal('channel-healing-applied'), ...reference}),
  z.object({ability:z.literal('end-channel-healing'), effectId:z.string().uuid()}),
  z.object({ability:z.literal('divine-intervention'), request:z.string().trim().min(1).max(300), roll:z.number().int().min(1).max(100).optional()}),
  z.object({ability:z.literal('intervention-ruling'), attemptId:z.string().uuid(), ruling:z.string().trim().min(1).max(500)}),
  z.object({ability:z.literal('cleric-time'), minutes:z.number().int().min(1).max(10080)}),
] as const;
const clericSelectionSchema = z.discriminatedUnion('ability', clericSelectionSchemas);
type Selection = z.infer<typeof clericSelectionSchema>;
export type ClericSelection = z.input<typeof clericSelectionSchema>;
export const isClericSelection = (s: {ability:string}): s is ClericSelection => clericSelectionSchemas.some((schema) => schema.shape.ability.value === s.ability);
export const clericFollowups = ['channel-save','channel-target-cr','channel-target-end','end-channel-area','channel-healing-applied','end-channel-healing','intervention-ruling','cleric-time'];
function fail(message: string): never { throw new CharacterRuntimeError(message); }
function uniqueTargets(targets: Array<{name:string}>) {
  if (new Set(targets.map((target) => target.name.toLocaleLowerCase())).size !== targets.length) fail('Choose each target only once');
}
function rolled(count: number, sides: number, manual: number[] | undefined, die: (sides: number) => number) {
  if (manual && manual.length !== count) fail('Enter every die for this roll');
  const dice = manual ?? Array.from({length:count}, () => die(sides));
  if (dice.some((value) => !Number.isInteger(value) || value < 1 || value > sides)) fail('Invalid die result');
  return dice;
}
function targetOutcome(area: ChannelArea, index: number): ChannelArea['targets'][number]['outcome'] {
  const target = area.targets[index];
  if (target.save !== 'failed') return target.outcome;
  if (area.ability === 'turn-undead') return area.destroyCR !== null && target.cr !== null && target.cr <= area.destroyCR ? 'destroyed' : 'turned';
  if (area.ability !== 'radiance-dawn') return 'charmed';
  return target.outcome;
}
export function resolveCleric(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: ClericSelection,
  requestId: string, die: (sides: number) => number, tabletop = false) {
  const selection: Selection = clericSelectionSchema.parse(input), key = selection.ability;
  const state = combat.classState.cleric, level = classLevel(character, 'cleric');
  let runtime = current, name = '牧师能力', nameEn = 'Cleric ability', summary = '', summaryEn = '';
  if (isClericAbility(key)) {
    const p = clericProfiles[key]; name = p.name; nameEn = p.nameEn;
    if (!hasCombatFeature(character, 'cleric', p.level, clericFeatures[key])) fail('This cleric feature is not available');
    if (!combat.classState.ownTurn) fail('Use this action on your own turn');
  }
  const spend = () => { runtime = applyCharacterRuntimeAction(runtime, {type:'useFeatureResource',resourceId:CHANNEL_RESOURCE}); };
  const history = (formula:string, dice:number[], bonus:number, total:number, purpose:RollRecord['purpose'], manual:boolean, mode:RollRecord['mode']='normal', damageType:'radiant'|''='') => {
    combat.history = [{id:requestId,name,nameEn,at:new Date().toISOString(),kind:'damage',purpose,formula,total,manual,mode,critical:false,
      rows:[{name,nameEn,damageType,dice,bonus,total}]} satisfies RollRecord,...combat.history].slice(0,20);
  };
  if (channelAreaKind.safeParse(key).success && 'targets' in selection && 'eligibleTargets' in selection && selection.ability !== 'preserve-life') {
    const ability = channelAreaKind.parse(key);
    uniqueTargets(selection.targets);
    if (activeConditions(character,combat).has('charmed') && !selection.targetNotCharmer) fail('Confirm none of the targets is charming you');
    if (selection.friendlyTo.length && ability !== 'charm-animals') fail('Only Charm Animals and Plants designates friendly creatures');
    uniqueTargets(selection.friendlyTo.map((name)=>({name})));
    if (state.areas.length >= 20) fail('Close an older Channel Divinity record first');
    if (ability === 'turn-undead' && selection.targets.some((target) => target.creature !== 'undead')) fail('Turn Undead only targets undead');
    if (ability === 'charm-animals' && selection.targets.some((target) => !['beast','plant'].includes(target.creature))) fail('Choose beasts or plants');
    if (ability !== 'radiance-dawn' && selection.rolls) fail('This feature has no damage dice');
    const dice = ability === 'radiance-dawn' ? rolled(2,10,selection.rolls,die) : [];
    const damage = dice.length ? dice.reduce((sum,n)=>sum+n,level) : 0;
    spend();
    state.areas.push({id:requestId,ability,friendlyTo:selection.friendlyTo,dc:clericSaveDC(character),damage,destroyCR:ability==='turn-undead'?destroyUndeadCR(character):null,
      secondsLeft:ability==='orders-demand'?12:60,ownEndsLeft:ability==='orders-demand'?2:0,
      targets:selection.targets.map((target)=>({...target,save:'pending',saveTotal:null,outcome:'pending',damage:0,applied:false,dropped:false}))});
    if (dice.length) history(`2d10 + ${level}`,dice,level,damage,undefined,!!selection.rolls,'normal','radiant');
    summary = `消耗 1 次引导神力；${selection.targets.length} 名目标，DC ${clericSaveDC(character)}${dice.length?`，光耀伤害 ${damage}；30 尺内魔法黑暗已驱散`:''}`;
    summaryEn = `Spent 1 Channel Divinity; ${selection.targets.length} targets, DC ${clericSaveDC(character)}${dice.length?`, ${damage} radiant damage; magical darkness within 30 ft dispelled`:''}`;
  } else switch (selection.ability) {
    case 'channel-save': {
      const area=state.areas.find((effect)=>effect.id===selection.effectId), target=area?.targets[selection.index];
      if (!area || !target || target.save!=='pending' || target.outcome==='ended') fail('This target save is no longer pending');
      if (selection.dropHeld && area.ability!=='orders-demand') fail('Only Order’s Demand can make these targets drop items');
      if (selection.damageModifier!=='normal' && area.ability!=='radiance-dawn') fail('This effect does not deal damage');
      name=clericProfiles[area.ability].name; nameEn=clericProfiles[area.ability].nameEn;
      let result=selection.result;
      if (result==='roll') {
        const dice=rolled(selection.mode==='normal'?1:2,20,selection.rolls,die);
        const raw=selection.mode==='disadvantage'?Math.min(...dice):Math.max(...dice);
        target.saveTotal=raw+selection.bonus; result=target.saveTotal>=area.dc?'passed':'failed';
        history(`${dice.length}d20 ${selection.bonus<0?'−':'+'} ${Math.abs(selection.bonus)}`,dice,selection.bonus,target.saveTotal,'check',!!selection.rolls,selection.mode);
      } else if (selection.rolls) fail('Choose roll to enter dice');
      target.save=result; target.outcome='none';
      if (area.ability==='radiance-dawn' && result!=='immune') {
        let damage=result==='passed'?Math.floor(area.damage/2):area.damage;
        damage=selection.damageModifier==='immune'?0:selection.damageModifier==='resistant'?Math.floor(damage/2):selection.damageModifier==='vulnerable'?damage*2:damage;
        target.damage=damage; target.outcome='damage';
      } else target.outcome=targetOutcome(area,selection.index);
      target.dropped=result==='failed' && selection.dropHeld;
      summary=`${target.name}：${result==='passed'?'豁免成功':result==='failed'?'豁免失败':'不受影响'}${target.outcome==='damage'?`，光耀伤害 ${target.damage}`:target.outcome==='destroyed'?'，摧毁':target.outcome==='turned'?'，被驱散':target.outcome==='charmed'?'，被魅惑':''}${target.dropped?'，丢弃持有物品':''}；在目标卡落实`;
      summaryEn=`${target.name}: ${result}${target.outcome==='damage'?`, ${target.damage} radiant damage`:`; ${target.outcome}`}${target.dropped?'; drops held items':''}; apply on the target’s sheet`;
      break;
    }
    case 'channel-target-cr': {
      const area=state.areas.find((effect)=>effect.id===selection.effectId),target=area?.targets[selection.index];
      if (!area || !target || area.ability!=='turn-undead' || area.destroyCR===null || target.cr!==null || target.outcome==='ended') fail('No unconfirmed destruction threshold for this target');
      target.cr=selection.cr; const previousOutcome=target.outcome; target.outcome=targetOutcome(area,selection.index);
      if(previousOutcome!==target.outcome)target.applied=false;
      summary=`${target.name} 的 CR 已确认 ${selection.cr}；${target.outcome==='destroyed'?'摧毁不死生物生效':'已记录，按本次驱散豁免处理'}`;
      summaryEn=`${target.name}: CR ${selection.cr} confirmed; ${target.outcome==='destroyed'?'Destroy Undead applies':'use this Turn Undead save result'}`;break;
    }
    case 'channel-target-end': {
      const area=state.areas.find((effect)=>effect.id===selection.effectId),target=area?.targets[selection.index];
      if (!area || !target) fail('Target record is unavailable');
      if (selection.reason==='applied') {
        if (target.applied || ['pending','none','ended'].includes(target.outcome)) fail('No unapplied target result');
        target.applied=true;
      } else {
        if (!['turned','charmed'].includes(target.outcome)) fail('No active turning or charm on this target');
        target.outcome='ended';
      }
      summary=`${target.name}：${selection.reason==='applied'?'已在目标卡落实':selection.reason==='damaged'?'受伤，效果结束':'效果结束'}，不返还引导神力`;
      summaryEn=`${target.name}: ${selection.reason==='applied'?'applied on target sheet':selection.reason==='damaged'?'damage ended the effect':'effect ended'}; no refund`;break;
    }
    case 'end-channel-area': {
      const area=state.areas.find((effect)=>effect.id===selection.effectId);if(!area)fail('Channel Divinity record is unavailable');
      state.areas=state.areas.filter((effect)=>effect!==area);summary='已关闭本次目标记录，不返还引导神力；外部效果按桌上规则结束';summaryEn='Closed the target record without a refund; end external effects by their rules';break;
    }
    case 'preserve-life': {
      uniqueTargets(selection.targets);
      const allocations=selection.targets.map((target)=>{
        if(target.creature!=='other')fail('Preserve Life cannot heal undead or constructs');
        if(!target.self && target.name.toLocaleLowerCase()===character.name.trim().toLocaleLowerCase())fail('Choose self to heal this character');
        const hp=target.self?runtime.currentHp:target.hp,maxHp=target.self?runtime.maxHp:target.maxHp;
        if(hp>maxHp || target.amount>Math.max(0,Math.floor(maxHp/2)-hp))fail('Preserve Life cannot restore a target above half its maximum HP');
        return {name:target.self?character.name:target.name,self:target.self,amount:target.amount,applied:target.self};
      });
      if(allocations.filter((target)=>target.self).length>1)fail('Heal yourself only once');
      const total=allocations.reduce((sum,target)=>sum+target.amount,0);
      if(total>5*level)fail('Preserve Life exceeds five times your cleric level');
      state.healing=tabletop?state.healing.slice(-19):state.healing.filter((record)=>record.targets.some((target)=>!target.applied));
      if(state.healing.length>=20)fail('Close older healing records first');
      spend();for(const target of allocations)if(target.self)runtime=applyCharacterRuntimeAction(runtime,{type:'heal',amount:target.amount});
      state.healing.push({id:requestId,ability:'preserve-life',targets:allocations});
      summary=`守护生命分配 ${total}/${5*level} HP，消耗 1 次引导神力；自身已治疗，其他目标在各自角色卡落实`;
      summaryEn=`Preserve Life allocated ${total}/${5*level} HP; spent 1 Channel Divinity; self healed, apply other healing on each target’s sheet`;break;
    }
    case 'balm-peace': {
      uniqueTargets(selection.targets);
      if(selection.targets.some((target)=>target.name.toLocaleLowerCase()===character.name.trim().toLocaleLowerCase()))fail('Balm of Peace only heals other creatures');
      state.healing=tabletop?state.healing.slice(-19):state.healing.filter((record)=>record.targets.some((target)=>!target.applied));
      if(state.healing.length>=20)fail('Close older healing records first');
      const modifier=combatAbilityModifier(character,'wis');
      const rows=selection.targets.map((target)=>{const dice=rolled(2,6,target.rolls,die);return{name:target.name,nameEn:target.name,damageType:'' as const,dice,bonus:modifier,total:Math.max(1,dice.reduce((s,n)=>s+n,modifier))};});
      spend();state.healing.push({id:requestId,ability:'balm-peace',targets:rows.map((row)=>({name:row.name,self:false,amount:row.total,applied:false}))});
      combat.history=[{id:requestId,name,nameEn,at:new Date().toISOString(),kind:'damage',purpose:'healing',formula:`2d6 ${modifier<0?'−':'+'} ${Math.abs(modifier)} / target`,total:rows.reduce((s,r)=>s+r.total,0),manual:selection.targets.some((t)=>t.rolls),mode:'normal',critical:false,rows} satisfies RollRecord,...combat.history].slice(0,20);
      summary=`消耗 1 次引导神力；本动作移动不超过速度、不引发借机攻击，${rows.length} 名其他目标各治疗一次；在目标卡落实`;
      summaryEn=`Spent 1 Channel Divinity; move up to your speed without opportunity attacks during this action; heal each of ${rows.length} other targets once on their sheets`;break;
    }
    case 'channel-healing-applied': {
      const healing=state.healing.find((record)=>record.id===selection.effectId),target=healing?.targets[selection.index];
      if(!target || target.applied)fail('No unapplied healing result');target.applied=true;
      if(healing!.targets.every((entry)=>entry.applied))state.healing=state.healing.filter((record)=>record!==healing);
      summary=`${target.name} 的 ${target.amount} HP 治疗已在目标卡落实`;summaryEn=`Applied ${target.amount} HP healing on ${target.name}’s sheet`;break;
    }
    case 'end-channel-healing':
      if(!state.healing.some((record)=>record.id===selection.effectId))fail('Healing record is unavailable');
      state.healing=state.healing.filter((record)=>record.id!==selection.effectId);summary='已关闭治疗记录，不重复治疗或返还次数';summaryEn='Closed healing record without healing again or refunding a use';break;
    case 'divine-intervention': {
      const intervention=state.intervention;
      if(intervention.waitForRest || intervention.secondsLeft>0)fail('Divine Intervention has not recovered');
      const roll=level>=20?null:rolled(1,100,selection.roll===undefined?undefined:[selection.roll],die)[0];
      const success=roll===null || roll<=level;
      intervention.waitForRest=!success;intervention.secondsLeft=success?604800:0;
      intervention.attempt={id:requestId,request:selection.request,success,roll,level,ruling:null};
      if(roll!==null)history('1d100', [roll],0,roll,'check',selection.roll!==undefined);
      summary=`${roll===null?'20 级自动成功':`d100=${roll}，${success?'成功':'失败'}`}；${success?'由 DM 决定神祇援助，七天后恢复':'长休后可重试'}；不消耗引导神力`;
      summaryEn=`${roll===null?'Level 20 automatic success':`d100=${roll}: ${success?'success':'failure'}`}; ${success?'DM decides the aid; recovers after seven days':'retry after a long rest'}; no Channel Divinity cost`;break;
    }
    case 'intervention-ruling': {
      const attempt=state.intervention.attempt;
      if(!attempt || attempt.id!==selection.attemptId || !attempt.success || attempt.ruling)fail('No pending successful intervention ruling');
      attempt.ruling=selection.ruling;summary=`DM 神圣干预裁定已记录：${selection.ruling}`;summaryEn=`Recorded the DM’s intervention ruling: ${selection.ruling}`;break;
    }
    case 'cleric-time':
      advanceCombatTime(combat,selection.minutes*60);summary=`游戏时间推进 ${selection.minutes} 分钟；更新持续效果和神圣干预冷却`;summaryEn=`Advanced game time ${selection.minutes} minutes; updated durations and intervention cooldown`;break;
  }
  return {runtime,name,nameEn,summary,summaryEn};
}
