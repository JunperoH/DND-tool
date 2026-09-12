import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { effectIdSchema, selfEffectInputShape } from './effect-state.js';
import { activeConditions, conditionImmunities, restorativeEffects } from './conditions.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';

export const restorativeProfiles = {
  'stillness-of-mind': { classId: 'monk', level: 7, category: 'action', name: '心如止水', nameEn: 'Stillness of Mind' },
  'cleansing-touch': { classId: 'paladin', level: 14, category: 'action', name: '净化之触', nameEn: 'Cleansing Touch' },
} as const;
export type RestorativeAbility = keyof typeof restorativeProfiles;
export const isRestorativeAbility = (ability: string): ability is RestorativeAbility => Object.hasOwn(restorativeProfiles, ability);
export const conditionSelectionSchemas = [
  z.object({ ability: z.literal('apply-self-effect'), ...selfEffectInputShape }),
  z.object({ ability: z.literal('end-self-effect'), effectId: effectIdSchema }),
  z.object({ ability: z.literal('stillness-of-mind'), effectId: effectIdSchema, actionAvailable: z.literal(true) }),
  z.object({ ability: z.literal('cleansing-touch'), target: z.enum(['self', 'other']), effectId: effectIdSchema.optional(),
    targetName: z.string().trim().max(100).default(''), spellName: z.string().trim().max(100).default(''), willingAndTouched: z.literal(true) }),
] as const;
const selectionSchema = z.discriminatedUnion('ability', conditionSelectionSchemas);
export type ConditionSelection = z.input<typeof selectionSchema>;
export const isConditionSelection = (selection: { ability: string }): selection is ConditionSelection => isRestorativeAbility(selection.ability) || ['apply-self-effect', 'end-self-effect'].includes(selection.ability);

export function resolveConditionCombat(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: ConditionSelection, requestId: string) {
  const selection = selectionSchema.parse(input);
  let runtime = current;
  if (selection.ability === 'apply-self-effect') {
    if (selection.kind === 'other' && !selection.conditions.length && !selection.alcoholIntoxication) throw new CharacterRuntimeError('Choose a condition or a spell, poison or disease effect');
    if(selection.alcoholIntoxication&&(combat.classState.sorcerer.surge?.alcohol?.seconds??0)>0)return {runtime,name:'醉酒免疫',nameEn:'Alcohol intoxication immunity',summary:'浪涌免疫阻止了本次饮酒醉酒效果',summaryEn:'Wild Surge immunity prevented this alcohol intoxication effect'};
    const immune = conditionImmunities(character, combat);
    const blocked = (selection.kind === 'poison' && immune.poison) || (selection.kind === 'disease' && immune.disease);
    const conditions = [...new Set(selection.conditions)].filter((condition) => !(condition === 'poisoned' && immune.poison));
    if (blocked || (selection.conditions.length > 0 && !conditions.length)) {
      return { runtime, name: '状态免疫', nameEn: 'Condition immunity', summary: `${selection.name}未生效：角色具有对应的疾病／毒素免疫`, summaryEn: `${selection.nameEn || selection.name} prevented by disease/poison immunity` };
    }
    if (combat.selfEffects.length >= 40) throw new CharacterRuntimeError('End an existing effect before adding more');
    const alreadyUnconscious = activeConditions(character, combat).has('unconscious');
    combat.selfEffects.push({ id: requestId, name: selection.name, nameEn: selection.nameEn, kind: selection.kind,
      fromSpell: selection.fromSpell, alcoholIntoxication:selection.alcoholIntoxication, conditions, expiry: selection.expiry });
    if (!alreadyUnconscious && conditions.includes('unconscious') && !activeConditions(character, combat).has('prone')) {
      if (combat.selfEffects.length >= 40) throw new CharacterRuntimeError('End an existing effect before adding more');
      combat.selfEffects.push({ id: `${requestId}:prone`, name: '昏迷时倒地', nameEn: 'Fell prone while unconscious', kind: 'other', fromSpell: false, conditions: ['prone'], expiry: null });
    }
    const poisonPrevented = selection.conditions.includes('poisoned') && immune.poison;
    return { runtime, name: '自身效果', nameEn: 'Self effect', summary: `记录${selection.name}${poisonPrevented ? '；中毒部分因免疫未生效' : ''}`,
      summaryEn: `Recorded ${selection.nameEn || selection.name}${poisonPrevented ? '; poisoned condition prevented by immunity' : ''}` };
  }
  if (selection.ability === 'end-self-effect') {
    const effect = combat.selfEffects.find((entry) => entry.id === selection.effectId);
    if (!effect) throw new CharacterRuntimeError('This effect is no longer active');
    combat.selfEffects = combat.selfEffects.filter((entry) => entry.id !== effect.id);
    return { runtime, name: '结束自身效果', nameEn: 'End self effect', summary: `手动结束${effect.name}；其他来源保留`, summaryEn: `Manually ended ${effect.nameEn || effect.name}; other sources remain` };
  }
  if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Use this action on your own turn');
  const profile = restorativeProfiles[selection.ability];
  let summary: string, summaryEn: string;
  if (selection.ability === 'cleansing-touch' && selection.target === 'other') {
    if (!selection.targetName || !selection.spellName) throw new CharacterRuntimeError('Name the willing creature and the spell being ended');
    runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:paladin:cleansing-touch', amount: 1 });
    summary = `消耗 1 次净化之触，结束${selection.targetName}身上的${selection.spellName}；在目标卡应用`;
    summaryEn = `Spent 1 Cleansing Touch use; ended ${selection.spellName} on ${selection.targetName}; apply on the target sheet`;
  } else {
    const effect = restorativeEffects(character, combat, selection.ability).find((entry) => entry.id === selection.effectId);
    if (!effect) throw new CharacterRuntimeError(selection.ability === 'stillness-of-mind' ? 'Choose one effect causing charm or fear' : 'Choose one ongoing spell on yourself');
    if (selection.ability === 'cleansing-touch') runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:paladin:cleansing-touch', amount: 1 });
    combat.selfEffects = combat.selfEffects.filter((entry) => entry.id !== effect.id);
    summary = `以动作结束${effect.name}${selection.ability === 'cleansing-touch' ? '，消耗 1 次净化之触' : '，不消耗气'}；其他来源保留`;
    summaryEn = `Action: ended ${effect.nameEn || effect.name}${selection.ability === 'cleansing-touch' ? '; spent 1 Cleansing Touch use' : '; no ki cost'}; other sources remain`;
  }
  return { runtime, name: profile.name, nameEn: profile.nameEn, summary, summaryEn };
}
