import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatAbilityModifier, combatProficiency, hasCombatFeature } from './combat-character.js';

export const kiSaveDC = (character: CharacterRecord) => 8 + combatProficiency(character) + combatAbilityModifier(character, 'wis');
/** The caller verifies the triggering melee hit. Cost and target effect settle together. */
export function applyStunningStrike(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, requestId: string,
  target: string | undefined, save: 'pending' | 'passed' | 'failed') {
  if (!hasCombatFeature(character, 'monk', 5, 'stunning-strike') || !target?.trim() || target.trim().length > 100) throw new CharacterRuntimeError('Stunning Strike needs its class feature and a target');
  const runtime = applyCharacterRuntimeAction(current, { type: 'useFeatureResource', resourceId: 'rule:monk:ki', amount: 1 });
  const dc = kiSaveDC(character);
  const label = target.trim();
  if (save !== 'passed') combat.classState.monk.stuns = [...combat.classState.monk.stuns,
    { id: requestId, target: label, dc, save, endsRemaining: combat.classState.ownTurn ? 2 : 1 }].slice(-40);
  return { runtime, summary: `${label}：体质豁免 DC ${dc}，${save === 'passed' ? '成功，不受震慑' : save === 'failed' ? '失败，震慑至你的下一回合结束' : '待目标掷骰；失败则震慑至你的下一回合结束'}；消耗 1 气`,
    summaryEn: `${label}: CON save DC ${dc}; ${save === 'passed' ? 'passed, not stunned' : save === 'failed' ? 'failed, stunned until the end of your next turn' : 'awaiting save; on failure stunned until the end of your next turn'}; spent 1 ki` };
}
