import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { hasCombatFeature } from './combat-character.js';
import { bardDie, makeBardInspiration } from './bard-combat.js';
import { BLADE_FLOURISH } from './bard-weapons.js';

export const UNSETTLING_WORDS = 'eloquence--unsettling-words--lvl3';
export const INFECTIOUS_INSPIRATION = 'eloquence--infectious-inspiration--lvl14';
const target = z.string().trim().min(1).max(100);
export const bardCollegeSelectionSchemas = [
  z.object({ ability: z.literal('swords-attack-action'), attackAction: z.literal(true) }),
  z.object({ ability: z.literal('unsettling-words'), target, visibleWithin60: z.literal(true), roll: z.number().int().min(1).max(12).optional() }),
  z.object({ ability: z.literal('unsettling-save'), effectId: z.string().uuid(), base: z.number().int().min(-1000).max(100000) }),
  z.object({ ability: z.literal('end-unsettling'), effectId: z.string().uuid() }),
  z.object({ ability: z.literal('infectious-inspiration'), triggerId: z.string().uuid(), target, eligibleTargets: z.literal(true) }),
  z.object({ ability: z.literal('end-infectious') }),
] as const;
type Selection = z.infer<(typeof bardCollegeSelectionSchemas)[number]>;
export const bardCollegeProfiles = {
  'unsettling-words': { classId: 'bard', level: 3, category: 'bonus', name: '扰神之词', nameEn: 'Unsettling Words' },
  'infectious-inspiration': { classId: 'bard', level: 14, category: 'reaction', name: '启悟传播', nameEn: 'Infectious Inspiration' },
} as const;
export type BardCollegeAbility = keyof typeof bardCollegeProfiles;
export function isBardCollegeAbility(key: string): key is BardCollegeAbility { return Object.hasOwn(bardCollegeProfiles, key); }
export function isBardCollegeSelection(selection: { ability: string }): selection is Selection { return bardCollegeSelectionSchemas.some((schema) => schema.shape.ability.value === selection.ability); }
export function bardCollegeFeatureMatches(id: string, key: string) {
  return key === 'unsettling-words' ? id === UNSETTLING_WORDS : key === 'infectious-inspiration' && id === INFECTIOUS_INSPIRATION;
}
export function resolveBardCollege(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  selection: Selection, requestId: string, die: (sides: number) => number) {
  let runtime = current; let name = '吟游学院', nameEn = 'Bard college', summary = '', summaryEn = '';
  const state = combat.classState.bard;
  switch (selection.ability) {
    case 'swords-attack-action':
      if (!hasCombatFeature(character, 'bard', 3, BLADE_FLOURISH) || !combat.classState.ownTurn) throw new CharacterRuntimeError('Swords bard Attack action requires its class feature and your own turn');
      state.flourishSpeed = true; name = '剑舞攻击动作'; nameEn = 'Swords Attack action';
      summary = '已开始攻击动作；本回合步行速度 +10 尺，不因额外攻击叠加'; summaryEn = 'Attack action started; walking speed +10 ft this turn, does not stack with extra attacks';
      break;
    case 'unsettling-words': {
      if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Use Unsettling Words on your own turn');
      const sides = bardDie(character); const roll = selection.roll ?? die(sides);
      if (!Number.isInteger(roll) || roll < 1 || roll > sides) throw new CharacterRuntimeError('Invalid Unsettling Words die');
      const prior = state.unsettled.find((entry) => entry.target.toLocaleLowerCase() === selection.target.toLocaleLowerCase());
      if (!prior && state.unsettled.length >= 40) throw new CharacterRuntimeError('Too many Unsettling Words targets');
      runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:bard:bardic-inspiration' });
      state.unsettled = state.unsettled.filter((entry) => entry !== prior);
      const penalty = Math.max(roll, prior?.penalty ?? 0);
      state.unsettled.push({ id: requestId, target: selection.target, penalty });
      name = '扰神之词'; nameEn = 'Unsettling Words';
      combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'check', formula: `1d${sides}`, total: roll,
        manual: selection.roll !== undefined, mode: 'normal', critical: false,
        rows: [{ name, nameEn, damageType: '', dice: [roll], bonus: 0, total: roll }] } satisfies RollRecord, ...combat.history].slice(0, 20);
      summary = `${selection.target} 下次豁免 −${penalty}，在自己下回合开始前有效；消耗 1 次激励${prior ? '；同名效果取较高值，不相加' : ''}`;
      summaryEn = `${selection.target}'s next save −${penalty} before your next turn starts; spent 1 inspiration use${prior ? '; same effect uses the higher value, not a sum' : ''}`;
      break;
    }
    case 'unsettling-save':
    case 'end-unsettling': {
      const effect = state.unsettled.find((entry) => entry.id === selection.effectId);
      if (!effect) throw new CharacterRuntimeError('This Unsettling Words effect has expired or was used');
      state.unsettled = state.unsettled.filter((entry) => entry.id !== effect.id);
      name = '扰神之词'; nameEn = 'Unsettling Words';
      if (selection.ability === 'end-unsettling') { summary = `${effect.target} 的扰神记录已结束，不返还次数`; summaryEn = `Ended ${effect.target}'s Unsettling Words record; no refund`; }
      else {
        const total = selection.base - effect.penalty;
        summary = `${effect.target} 豁免：${selection.base} − ${effect.penalty} = ${total}；效果已使用，按目标 DC 判定`;
        summaryEn = `${effect.target} save: ${selection.base} − ${effect.penalty} = ${total}; effect consumed, compare with target DC`;
      }
      break;
    }
    case 'infectious-inspiration': {
      const trigger = state.infectious;
      if (!trigger || trigger.id !== selection.triggerId) throw new CharacterRuntimeError('Choose a current successful inspiration trigger');
      const key = selection.target.toLocaleLowerCase();
      if (key === character.name.trim().toLocaleLowerCase() || key === trigger.target.toLocaleLowerCase()) throw new CharacterRuntimeError('Inspire a different creature other than yourself');
      if (state.grants.some((entry) => entry.target.toLocaleLowerCase() === key)) throw new CharacterRuntimeError('The target already has an inspiration die');
      if (state.grants.length >= 40) throw new CharacterRuntimeError('Too many inspiration targets');
      if (combat.classState.reactionUsed) throw new CharacterRuntimeError('Reaction already used');
      runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:bard:infectious-inspiration' });
      combat.classState.reactionUsed = true; state.infectious = null;
      state.grants.push(makeBardInspiration(character, requestId, selection.target));
      name = '启悟传播'; nameEn = 'Infectious Inspiration';
      summary = `${trigger.target} 使用激励成功后，以反应授予 ${selection.target} 1d${bardDie(character)}；消耗 1 次启悟传播，不消耗诗人激励`;
      summaryEn = `After ${trigger.target}'s successful inspiration, reaction grants ${selection.target} 1d${bardDie(character)}; spent 1 Infectious Inspiration use, no Bardic Inspiration use`;
      break;
    }
    case 'end-infectious':
      if (!state.infectious) throw new CharacterRuntimeError('No current Infectious Inspiration trigger');
      state.infectious = null; name = '启悟传播'; nameEn = 'Infectious Inspiration';
      summary = '放弃这次反应时机，不消耗次数'; summaryEn = 'Declined this reaction opportunity; no use spent';
      break;
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
