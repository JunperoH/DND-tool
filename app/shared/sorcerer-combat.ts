import {hasTrance,activeTrance} from './trance-order-state.js';
import {armorEffects} from './armor-rules.js';
import { z } from 'zod';
import { OTHERWORLDLY_WINGS, ownsSorcererOriginFeature, divineWingAppearance } from './sorcerer-origin.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatAbilityModifier, combatPactLevel, hasCombatFeature } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { emptyCreatedSpellSlots, SPELL_SLOT_POOLS, spellPoolName } from './spell-slots.js';

export const SORCERY_POINTS = 'rule:sorcerer:font-of-magic';
export const UNEARTHLY_RECOVERY = 'rule:sorcerer:divine-soul--unearthly-recovery--lvl18';
export const CREATE_SLOT_COSTS = [2, 3, 5, 6, 7] as const;
export const SORCERER_FEATURES = {
 'clockwork-cavalcade':'clockwork-soul--clockwork-cavalcade--lvl18',
 'trance-of-order':'clockwork-soul--trance-of-order--lvl14',
 'restore-balance':'clockwork-soul--restore-balance--lvl1',
 'bastion-of-law':'clockwork-soul--bastion-of-law--lvl6',
 'warping-implosion':'aberrant-mind--warping-implosion--lvl18',
 'revelation-in-flesh':'aberrant-mind--revelation-in-flesh--lvl14',
  'shadow-walk':'shadow-magic--shadow-walk--lvl14','umbral-form':'shadow-magic--umbral-form--lvl18',
  'hound-of-ill-omen':'shadow-magic--hound-of-ill-omen--lvl6',
  'wind-soul':'storm-sorcery--wind-soul--lvl18',
  'telepathic-speech':'aberrant-mind--telepathic-speech--lvl1',
  'wild-magic-surge':'wild-magic--wild-magic-surge--lvl1',
  'tides-of-chaos':'wild-magic--tides-of-chaos--lvl1',
  'bend-luck':'wild-magic--bend-luck--lvl6',
  'storm-fury':'storm-sorcery--storm-fury--lvl14',
  'storm-guide':'storm-sorcery--storm-guide--lvl6',
  'font-of-magic': 'font-of-magic',
  'create-spell-slot': 'flexible-casting-creating-spell-slots',
  'convert-spell-slot': 'flexible-casting-converting-spell-slot',
  'sorcerous-restoration': 'sorcerous-restoration',
  'unearthly-recovery': 'divine-soul--unearthly-recovery--lvl18',
  'otherworldly-wings': OTHERWORLDLY_WINGS,
  'draconic-presence':'draconic-presence',
  'dragon-wings':'dragon-wings',
} as const;
export const sorcererProfiles = {
 'clockwork-cavalcade':{classId:'sorcerer',level:18,category:'action',name:'时钟骑兵',nameEn:'Clockwork Cavalcade'},
 'trance-of-order':{classId:'sorcerer',level:14,category:'bonus',name:'秩序恍惚',nameEn:'Trance of Order'},
 'restore-balance':{classId:'sorcerer',level:1,category:'reaction',name:'恢复平衡',nameEn:'Restore Balance'},
 'bastion-of-law':{classId:'sorcerer',level:6,category:'action',name:'律法壁垒',nameEn:'Bastion of Law'},
 'warping-implosion':{classId:'sorcerer',level:18,category:'action',name:'扭曲爆裂',nameEn:'Warping Implosion'},
 'revelation-in-flesh':{classId:'sorcerer',level:14,category:'bonus',name:'血肉启示',nameEn:'Revelation in Flesh'},
  'shadow-walk':{classId:'sorcerer',level:14,category:'bonus',name:'幽影漫步',nameEn:'Shadow Walk'},
  'umbral-form':{classId:'sorcerer',level:18,category:'bonus',name:'幽暗形态',nameEn:'Umbral Form'},
  'hound-of-ill-omen':{classId:'sorcerer',level:6,category:'bonus',name:'凶兆猎犬',nameEn:'Hound of Ill Omen'},
  'wind-soul':{classId:'sorcerer',level:18,category:'action',name:'清风之灵',nameEn:'Wind Soul'},
  'telepathic-speech':{classId:'sorcerer',level:1,category:'bonus',name:'传心谈话',nameEn:'Telepathic Speech'},
  'wild-magic-surge':{classId:'sorcerer',level:1,category:'other',name:'狂野魔法浪涌',nameEn:'Wild Magic Surge'},
  'tides-of-chaos':{classId:'sorcerer',level:1,category:'other',name:'混乱之潮',nameEn:'Tides of Chaos'},
  'bend-luck':{classId:'sorcerer',level:6,category:'reaction',name:'扭曲幸运',nameEn:'Bend Luck'},
  'storm-fury':{classId:'sorcerer',level:14,category:'reaction',name:'暴风狂怒',nameEn:'Storm Fury'},
  'storm-guide':{classId:'sorcerer',level:6,category:'other',name:'风暴导向',nameEn:'Storm Guide'},
  'draconic-presence':{classId:'sorcerer',level:18,category:'action',name:'龙族存在',nameEn:'Draconic Presence'},
  'dragon-wings':{classId:'sorcerer',level:14,category:'bonus',name:'龙翼',nameEn:'Dragon Wings'},
  'font-of-magic': { classId: 'sorcerer', level: 2, category: 'other', name: '魔法之源', nameEn: 'Font of Magic' },
  'create-spell-slot': { classId: 'sorcerer', level: 2, category: 'bonus', name: '灵活施法：创造法术位', nameEn: 'Flexible Casting: Create Spell Slot' },
  'convert-spell-slot': { classId: 'sorcerer', level: 2, category: 'bonus', name: '灵活施法：转换法术位', nameEn: 'Flexible Casting: Convert Spell Slot' },
  'sorcerous-restoration': { classId: 'sorcerer', level: 20, category: 'other', name: '术法恢复', nameEn: 'Sorcerous Restoration' },
  'unearthly-recovery': { classId: 'sorcerer', level: 18, category: 'bonus', name: '神秘复原', nameEn: 'Unearthly Recovery' },
  'otherworldly-wings': { classId: 'sorcerer', level: 14, category: 'bonus', name: '神圣之翼', nameEn: 'Otherworldly Wings' },
} as const;
export type SorcererAbility = keyof typeof sorcererProfiles;
export const isSorcererAbility = (key: string): key is SorcererAbility => Object.hasOwn(sorcererProfiles, key);
export const sorcererFeatureMatches = (id: string, key: string) => isSorcererAbility(key) && SORCERER_FEATURES[key] === id;
export const sorcererSelectionSchemas = [
 z.object({ability:z.literal('trance-of-order'),applyMinimum:z.boolean().default(true)}),
 z.object({ability:z.literal('trance-minimum'),applyMinimum:z.boolean()}),

  z.object({ability:z.literal('wind-soul'),targets:z.array(z.string().trim().min(1).max(100)).max(30),within30:z.literal(true),source:z.enum(['normal','surge']).default('normal')}),
  z.object({ability:z.literal('storm-guide'),mode:z.enum(['rain','end-rain','wind']),raining:z.boolean().default(false),windy:z.boolean().default(false),direction:z.string().trim().min(1).max(100).optional(),source:z.enum(['normal','surge']).default('normal')}),
  z.object({ability:z.literal('dragon-wings'),manifest:z.boolean(),bonusAvailable:z.literal(true),armorKeys:z.array(z.string().min(1)).max(30).default([]),clothing:z.enum(['adapted','damage-accepted']).optional()}),
  z.object({ ability: z.literal('otherworldly-wings'), manifest: z.boolean(), bonusAvailable: z.literal(true) }),
  z.object({ ability: z.literal('unearthly-recovery'), bonusAvailable: z.literal(true) }),
  z.object({ ability: z.literal('create-spell-slot'), level: z.number().int().min(1).max(5), bonusAvailable: z.literal(true) }),
  z.object({ ability: z.literal('convert-spell-slot'), pool: z.enum(SPELL_SLOT_POOLS), level: z.number().int().min(1).max(9), bonusAvailable: z.literal(true), allowOverflow: z.boolean().default(false) }),
] as const;
const schema = z.discriminatedUnion('ability', sorcererSelectionSchemas);
export type SorcererSelection = z.input<typeof schema>;
export const isSorcererSelection = (input: { ability: string }): input is SorcererSelection => ['trance-of-order','trance-minimum','wind-soul','storm-guide','dragon-wings','create-spell-slot', 'convert-spell-slot', 'unearthly-recovery', 'otherworldly-wings'].includes(input.ability);
export const sorceryBonusUsed = (combat: CombatState) => !!(combat.classState.attacks.bonusUsed || (combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus);

export function resolveSorcerer(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: SorcererSelection) {
  const selection = schema.parse(input);
  if(selection.ability==='trance-minimum'){
    const trance=activeTrance(character,combat);if(!trance)throw new CharacterRuntimeError('Trance of Order must be active');
    trance.applyMinimum=selection.applyMinimum;
    return {runtime:current,name:'秩序恍惚',nameEn:'Trance of Order',summary:selection.applyMinimum?'后续低骰可按10处理':'后续检定保留原骰',summaryEn:selection.applyMinimum?'Use 10 for subsequent low d20 rolls':'Keep subsequent raw d20 rolls'};
  }
  const feature = SORCERER_FEATURES[selection.ability];
  if(selection.ability==='trance-of-order'){
    if(!hasTrance(character)||!combat.classState.ownTurn||cannotAct(character,combat)||current.currentHp<=0||sorceryBonusUsed(combat))throw new CharacterRuntimeError('Trance of Order requires Clockwork Soul level 14 and an available bonus action on your turn');
    const used=combat.classState.sorcerer.trance?.used??false;
    const runtime=used?applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:5}):current;
    combat.classState.sorcerer.trance={used:true,remaining:60,applyMinimum:selection.applyMinimum,id:crypto.randomUUID()};combat.classState.attacks.bonusUsed=true;
    return {runtime,name:'秩序恍惚',nameEn:'Trance of Order',summary:`附赠动作：进入秩序恍惚60秒；${used?'消耗5术法点':'使用长休次数'}`,summaryEn:`Bonus action: Trance of Order for 60 seconds; ${used?'spent 5 SP':'spent the long-rest use'}`};
  }
  if(selection.ability==='wind-soul'){
    if(!ownsSorcererOriginFeature(character,'storm-sorcery',18,feature))throw new CharacterRuntimeError('Wind Soul requires Storm Sorcery level 18');
    if(!combat.classState.ownTurn||cannotAct(character,combat)||current.currentHp<=0)throw new CharacterRuntimeError('Sharing flight requires your own turn and consciousness');
    const soul=combat.classState.sorcerer.windSoul??={used:false,share:null},attacks=combat.classState.attacks,limit=Math.max(0,3+combatAbilityModifier(character,'cha'));
    if(soul.used)throw new CharacterRuntimeError('Sharing Wind Soul requires a short or long rest before reuse');
    if(selection.targets.length>limit||new Set(selection.targets.map(t=>t.toLocaleLowerCase())).size!==selection.targets.length)throw new CharacterRuntimeError('Choose distinct creatures within your Charisma-based limit');
    if(selection.source==='normal'?attacks.normalUsed:!attacks.surgeAvailable)throw new CharacterRuntimeError('An action is required to share Wind Soul');
    soul.used=true;soul.share={at:new Date().toISOString(),remaining:3600,limit,targets:selection.targets};
    if(selection.source==='normal')attacks.normalUsed=true;else attacks.surgeAvailable=false;
    return {runtime:current,name:'清风之灵',nameEn:'Wind Soul',summary:`动作：自身飞行降至30尺，${selection.targets.join('、')||'未选择目标'}获得30尺魔法飞行，持续1小时`,summaryEn:`Action: your flight is reduced to 30 ft; ${selection.targets.join(', ')||'no recipients'} gain magical flight 30 ft for 1 hour`};
  }
  if(selection.ability==='storm-guide'){
    if(!ownsSorcererOriginFeature(character,'storm-sorcery',6,feature))throw new CharacterRuntimeError('Storm Guide requires Storm Sorcery level 6');
    if(!combat.classState.ownTurn||cannotAct(character,combat)||current.currentHp<=0)throw new CharacterRuntimeError('Storm Guide requires your own turn and consciousness');
    const guide=combat.classState.sorcerer.stormGuide??={rain:false,wind:null},attacks=combat.classState.attacks;
    let summary:string,summaryEn:string;
    if(selection.mode==='rain'){
      if(!selection.raining||guide.rain)throw new CharacterRuntimeError('Confirm current rain; suppression must not already be active');
      if(selection.source==='normal'?attacks.normalUsed:!attacks.surgeAvailable)throw new CharacterRuntimeError('An action is required');
      guide.rain=true;if(selection.source==='normal')attacks.normalUsed=true;else attacks.surgeAvailable=false;
      summary='使用动作，周围20尺半径球形范围停止降雨，范围随你移动';summaryEn='Action: rain stops in a 20-ft-radius sphere centered on you';
    }else{
      if(sorceryBonusUsed(combat))throw new CharacterRuntimeError('A bonus action is required');
      if(selection.mode==='end-rain'){
        if(!guide.rain)throw new CharacterRuntimeError('Rain suppression is not active');guide.rain=false;
        summary='使用附赠动作结束停雨效果';summaryEn='Bonus action: ended rain suppression';
      }else{
        if(!selection.windy||!selection.direction)throw new CharacterRuntimeError('Confirm existing wind and choose its direction');
        guide.wind={direction:selection.direction,ownEnds:2};
        summary=`附赠动作：周围100尺半径球形范围风向为${selection.direction}，风速不变，持续至你下回合结束`;summaryEn=`Bonus action: wind within a 100-ft-radius sphere blows ${selection.direction}; speed unchanged, until the end of your next turn`;
      }
      attacks.bonusUsed=true;
    }
    return {runtime:current,name:'风暴导向',nameEn:'Storm Guide',summary,summaryEn};
  }
  if(selection.ability==='dragon-wings'){
    if(!ownsSorcererOriginFeature(character,'draconic',14,'dragon-wings'))throw new CharacterRuntimeError('Dragon Wings requires Draconic Bloodline sorcerer level 14');
    if(!combat.classState.ownTurn||cannotAct(character,combat)||current.currentHp<=0||sorceryBonusUsed(combat))throw new CharacterRuntimeError('Dragon Wings needs an available bonus action on your own turn');
    if(selection.manifest===!!combat.classState.sorcerer.dragonWings)throw new CharacterRuntimeError('Dragon wings already have this state');
    if(selection.manifest){
      const worn=armorEffects(character).worn.filter(item=>item.kind!=='shield').map(item=>item.key);
      if(!selection.clothing||new Set(selection.armorKeys).size!==selection.armorKeys.length||worn.length!==selection.armorKeys.length||worn.some(key=>!selection.armorKeys.includes(key)))throw new CharacterRuntimeError('Confirm every worn suit of armor accommodates the wings and resolve clothing before manifesting');
      combat.classState.sorcerer.dragonWings={at:new Date().toISOString(),armorKeys:worn,clothing:selection.clothing};
    }else combat.classState.sorcerer.dragonWings=undefined;
    combat.classState.attacks.bonusUsed=true;
    return {runtime:current,name:'龙翼',nameEn:'Dragon Wings',summary:selection.manifest?'以附赠动作展开龙翼；飞行速度等于当前速度。衣物适配或损坏情况已确认。':'以附赠动作收起龙翼。',summaryEn:selection.manifest?'Manifested dragon wings as a bonus action; flying speed equals current speed. Clothing accommodation or damage risk confirmed.':'Dismissed dragon wings as a bonus action.'};
  }
  if (selection.ability === 'otherworldly-wings') {
    if (!ownsSorcererOriginFeature(character, 'divine-soul', 14, feature)) throw new CharacterRuntimeError('Otherworldly Wings requires Divine Soul sorcerer level 14');
    if (!combat.classState.ownTurn || cannotAct(character, combat) || current.currentHp <= 0 || sorceryBonusUsed(combat)) throw new CharacterRuntimeError('Otherworldly Wings needs an available bonus action on your own turn');
    if (selection.manifest === !!combat.classState.sorcerer.wings) throw new CharacterRuntimeError('The wings already have the requested state');
    combat.classState.sorcerer.wings = selection.manifest ? { appearance: divineWingAppearance(character), at: new Date().toISOString() } : null;
    combat.classState.attacks.bonusUsed = true;
    return { runtime: current, name: '神圣之翼', nameEn: 'Otherworldly Wings',
      summary: selection.manifest ? '消耗附赠动作展开神圣之翼，获得 30 尺飞行速度；失能、死亡或以附赠动作收起时结束。' : '消耗附赠动作收起神圣之翼。',
      summaryEn: selection.manifest ? 'Spent your bonus action to manifest wings: flying speed 30 ft, until incapacitation, death, or dismissal as a bonus action.' : 'Spent your bonus action to dismiss your wings.' };
  }
  if (selection.ability === 'unearthly-recovery') {
    if (!ownsSorcererOriginFeature(character, 'divine-soul', 18, feature)) throw new CharacterRuntimeError('Unearthly Recovery requires Divine Soul sorcerer level 18');
    if (!combat.classState.ownTurn || cannotAct(character, combat) || current.currentHp <= 0 || sorceryBonusUsed(combat)) throw new CharacterRuntimeError('Unearthly Recovery needs an available bonus action on your own turn');
    if (current.currentHp * 2 >= current.maxHp) throw new CharacterRuntimeError('Unearthly Recovery requires fewer than half your maximum hit points');
    const healing = Math.floor(current.maxHp / 2);
    let runtime = applyCharacterRuntimeAction(current, { type: 'useFeatureResource', resourceId: UNEARTHLY_RECOVERY, amount: 1 });
    runtime = applyCharacterRuntimeAction(runtime, { type: 'heal', amount: healing });
    combat.classState.attacks.bonusUsed = true;
    return { runtime, name: '神秘复原', nameEn: 'Unearthly Recovery',
      summary: `消耗附赠动作，恢复 ${healing} 生命值；长休后可再次使用`,
      summaryEn: `Spent your bonus action and regained ${healing} hit points; available again after a long rest` };
  }
  if (!hasCombatFeature(character, 'sorcerer', 2, 'font-of-magic') || !hasCombatFeature(character, 'sorcerer', 2, feature)) throw new CharacterRuntimeError('This Flexible Casting feature is unavailable');
  if (!combat.classState.ownTurn || cannotAct(character, combat) || sorceryBonusUsed(combat)) throw new CharacterRuntimeError('Flexible Casting needs an available bonus action on your own turn');
  let runtime = current;
  const points = runtime.featureResources[SORCERY_POINTS];
  if (!points) throw new CharacterRuntimeError('Sorcery points are unavailable');
  let summary: string, summaryEn: string;
  if (selection.ability === 'create-spell-slot') {
    const cost = CREATE_SLOT_COSTS[selection.level - 1];
    runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: SORCERY_POINTS, amount: cost });
    runtime.createdSpellSlots ??= emptyCreatedSpellSlots();
    runtime.createdSpellSlots[selection.level - 1].total += 1;
    summary = `消耗 ${cost} 术法点及附赠动作，创造 1 个 ${selection.level} 环法术位；长休时消失`;
    summaryEn = `Spent ${cost} sorcery points and your bonus action; created one level ${selection.level} slot, which vanishes on a long rest`;
  } else {
    if (selection.pool === 'pact' && combatPactLevel(character) !== selection.level) throw new CharacterRuntimeError('Pact slot level does not match the current pool');
    if (points.used <= 0) throw new CharacterRuntimeError('Sorcery points are already full');
    const gained = Math.min(points.used, selection.level), overflow = selection.level - gained;
    if (overflow && !selection.allowOverflow) throw new CharacterRuntimeError('Confirm the excess sorcery points that will be lost');
    runtime = applyCharacterRuntimeAction(runtime, selection.pool === 'pact' ? { type: 'spendSpellSlot', pool: 'pact' } : { type: 'spendSpellSlot', pool: selection.pool, level: selection.level });
    runtime = applyCharacterRuntimeAction(runtime, { type: 'returnFeatureResource', resourceId: SORCERY_POINTS, amount: gained });
    summary = `消耗 1 个 ${selection.level} 环${spellPoolName(selection.pool, true)}法术位及附赠动作，恢复 ${gained} 术法点${overflow ? `；超出上限的 ${overflow} 点舍弃` : ''}`;
    summaryEn = `Spent one ${spellPoolName(selection.pool, false).toLowerCase()} level ${selection.level} slot and your bonus action; restored ${gained} sorcery points${overflow ? `; ${overflow} excess points lost` : ''}`;
  }
  combat.classState.attacks.bonusUsed = true;
  return { runtime, name: sorcererProfiles[selection.ability].name, nameEn: sorcererProfiles[selection.ability].nameEn, summary, summaryEn };
}

export function shortRestSorceryRecovery(character: CharacterRecord, resources: CharacterRuntimeState['featureResources']) {
  return hasCombatFeature(character, 'sorcerer', 20, 'sorcerous-restoration') && hasCombatFeature(character, 'sorcerer', 2, 'font-of-magic')
    ? Math.min(4, resources[SORCERY_POINTS]?.used ?? 0) : 0;
}
/** Restoration happens only as part of the completed short-rest transaction. */
export function resolveSorcererRest(character: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState) {
  const recovered = shortRestSorceryRecovery(character, runtime.featureResources);
  if (!recovered) return runtime;
  const next = applyCharacterRuntimeAction(runtime, { type: 'returnFeatureResource', resourceId: SORCERY_POINTS, amount: recovered });
  combat.classState.events = [{ id: crypto.randomUUID(), name: '术法恢复', nameEn: 'Sorcerous Restoration', summary: `短休完成，恢复 ${recovered} 术法点`, summaryEn: `Short rest completed; recovered ${recovered} sorcery points`, at: new Date().toISOString() }, ...combat.classState.events].slice(0, 20);
  return next;
}
