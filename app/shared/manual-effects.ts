import { z } from 'zod';
import { combatStateSchema, type CombatState } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';

export const manualEffectSelection = z.object({
  ability: z.literal('manual-effect'),
  effect: z.enum(['new-turn', 'reckless-offense', 'reckless', 'dodge', 'step', 'empty-body', 'stun']),
  effectId: z.string().uuid().optional(),
});

/** Explicit table rulings only: no elapsed time, resource recovery or attack cancellation. */
export function resolveManualEffect(combat: CombatState, input: z.infer<typeof manualEffectSelection>, requestId: string) {
  if (combat.turnMode !== 'manual') throw new CharacterRuntimeError('Use turn tracking to end these effects in tracked mode');
  const selection = manualEffectSelection.parse(input);
  const state = combat.classState;
  let summary = '', summaryEn = '';
  switch (selection.effect) {
    case 'new-turn':
      state.attackedThisTurn = false;
      state.effects.reckless = false;
      delete state.effects.recklessAttackEnded;
      state.monk.dodge = false;
      state.monk.step = null;
      summary = '按桌上新回合重新准备首次攻击，结束鲁莽、闪避和飞檐走壁；未推进计时或恢复资源';
      summaryEn = 'New table turn: first attack ready; Reckless Attack, Dodge and Step of the Wind ended. No time or resources advanced';
      break;
    case 'reckless-offense':
      state.effects.recklessAttackEnded = true;
      summary = '本回合攻击优势已结束；敌人攻击你的优势仍保留至下一回合';
      summaryEn = 'Your attack advantage ended; attackers retain advantage until your next turn';
      break;
    case 'reckless':
      state.effects.reckless = false;
      delete state.effects.recklessAttackEnded;
      summary = '已按桌上裁定结束鲁莽攻击的全部影响'; summaryEn = 'All Reckless Attack effects ended by table ruling';
      break;
    case 'dodge':
      state.monk.dodge = false;
      summary = '已结束闪避'; summaryEn = 'Dodge ended';
      break;
    case 'step':
      state.monk.step = null;
      summary = '已结束飞檐走壁的回合效果'; summaryEn = 'Step of the Wind turn effects ended';
      break;
    case 'empty-body':
      state.monk.emptyBodyRounds = 0;
      summary = '已结束空灵体的隐形与抗性'; summaryEn = 'Empty Body invisibility and resistance ended';
      break;
    case 'stun': {
      const stun = state.monk.stuns.find(entry => entry.id === selection.effectId);
      if (!stun) throw new CharacterRuntimeError('This stun record is unavailable');
      state.monk.stuns = state.monk.stuns.filter(entry => entry.id !== stun.id);
      summary = `已结束 ${stun.target} 的震慑记录，请同步目标角色卡`; summaryEn = `Stun record for ${stun.target} ended; update the target sheet`;
      break;
    }
  }
  state.events = [{ id: requestId, name: '手动效果记录', nameEn: 'Manual effect record', summary, summaryEn, at: new Date().toISOString() }, ...state.events].slice(0, 20);
  state.requests = [...state.requests, requestId].slice(-64);
  return combatStateSchema.parse(combat);
}
