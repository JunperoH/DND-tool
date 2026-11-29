import { z } from 'zod';
import { combatStateSchema, type CombatState } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { closeSurgeActions } from './surge-actions.js';
import { glowOwnTurnEnd } from './surge-glow.js';
import { spellFaithfulHoundTurnStart } from './spell-faithful-hound-state.js';
import { finishManualConfusionTurn, manualConfusionTurnBoundary, startSelfConfusionTurn } from './self-confusion.js';

export const manualEffectSelection = z.object({
  ability: z.literal('manual-effect'),
  effect: z.enum(['new-turn', 'surge-own-end', 'confusion-own-end', 'table-next-turn', 'reckless-offense', 'reckless', 'dodge', 'step', 'empty-body', 'stun']),
  effectId: z.string().uuid().optional(),
});

export function manualSurgeOwnEndAvailable(combat: CombatState) {
  const surge = combat.classState.sorcerer.surge;
  return combat.turnMode === 'manual' && !!surge && !surge.manualOwnEnded &&
    (!!surge.astral?.some(record => record.ownEnds > 0) || !!surge.glows?.some(record =>
      record.includeSelf && (record.seconds > 0 || combat.selfEffects.some(effect => effect.id === `glow:${record.id}`))));
}

export function manualBardTableTurnAvailable(combat: CombatState) {
  const { glamour, creation, flourishSpeed, lastFlourish } = combat.classState.bard;
  return combat.turnMode === 'manual' && (glamour.attackers.length > 0 ||
    glamour.vulnerable.some(entry => entry.stage === 'current') || creation.dance.length > 0 || flourishSpeed || !!lastFlourish);
}

/** Explicit table rulings only, without advancing elapsed time or cancelling attacks. */
export function resolveManualEffect(combat: CombatState, input: z.infer<typeof manualEffectSelection>, requestId: string) {
  if (combat.turnMode !== 'manual') throw new CharacterRuntimeError('Use turn tracking to end these effects in tracked mode');
  const selection = manualEffectSelection.parse(input);
  const state = combat.classState;
  let summary = '', summaryEn = '';
  switch (selection.effect) {
    case 'new-turn':
      if (manualConfusionTurnBoundary(combat) === 'start') {
        state.turn += 1;
        state.ownTurn = true;
        startSelfConfusionTurn(combat);
      }
      state.attackedThisTurn = false;
      state.effects.reckless = false;
      delete state.effects.recklessAttackEnded;
      state.monk.dodge = false;
      state.monk.step = null;
      state.cleric.battle.keeperUsed = false;
      state.bard.unsettled = [];
      state.bard.infectious = null;
      state.bard.glamour.attackers = [];
      state.bard.glamour.vulnerable = state.bard.glamour.vulnerable.filter(entry => entry.stage === 'next');
      for (const entry of state.bard.glamour.vulnerable) entry.stage = 'current';
      state.bard.creation.dance = [];
      state.bard.flourishSpeed = false;
      state.bard.flourishAc = 0;
      state.bard.lastFlourish = null;
      state.artificer.infusions.windingPath.visited = [];
      state.artificer.infusions.windingPath.current = '';
      delete state.artificer.infusions.windingPath.currentPlane;
      if (state.sorcerer.surge) {
        delete state.sorcerer.surge.checkedTurn;
        delete state.sorcerer.surge.window;
        delete state.sorcerer.surge.manualOwnEnded;
        closeSurgeActions(combat);
      }
      spellFaithfulHoundTurnStart(combat);
      summary = '按桌上新回合重新准备首次攻击，结束鲁莽、闪避和飞檐走壁；计时与职业资源按原记录保留';
      summaryEn = 'New table turn: first attack ready; Reckless Attack, Dodge and Step of the Wind ended. Timers and class resources keep their recorded values';
      break;
    case 'confusion-own-end':
      finishManualConfusionTurn(combat);
      summary = '已登记本人困惑回合结束，可以进行回合末感知豁免。';
      summaryEn = 'Recorded the end of your Confusion turn. You can make the end-of-turn Wisdom save.';
      break;
    case 'table-next-turn':
      if (!manualBardTableTurnAvailable(combat)) throw new CharacterRuntimeError('No bard effects due at the next table turn');
      state.bard.glamour.attackers = [];
      state.bard.glamour.vulnerable = state.bard.glamour.vulnerable.filter(entry => entry.stage === 'next');
      state.bard.creation.dance = [];
      state.bard.flourishSpeed = false;
      state.bard.lastFlourish = null;
      summary = '已切换到场上的下一回合，更新诗人本回合效果。';
      summaryEn = 'Advanced to the next table turn and updated the bard’s turn effects.';
      break;
    case 'surge-own-end': {
      const surge = state.sorcerer.surge;
      const journeys = surge?.astral?.filter(record => record.ownEnds > 0) ?? [];
      const lights = surge?.glows?.filter(record => record.includeSelf) ?? [];
      const blindness = new Set(lights.map(light => `glow:${light.id}`));
      if (!surge || !manualSurgeOwnEndAvailable(combat)) {
        throw new CharacterRuntimeError('No new Wild Magic own turn ending to record');
      }
      for (const record of journeys) record.ownEnds -= 1;
      combat.selfEffects = combat.selfEffects.filter(effect => !blindness.has(effect.id));
      glowOwnTurnEnd(combat);
      surge.manualOwnEnded = true;
      delete surge.window;
      closeSurgeActions(combat);
      summary = '记录自身回合结束，结算星界返回时机及浪涌光照';
      summaryEn = 'Recorded own turn end for Astral return timing and surge bright light';
      break;
    }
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
