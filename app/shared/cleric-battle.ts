import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { DAMAGE_TYPES, type CombatState, type DicePart, type RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatAbilityModifier, combatProficiency, hasCombatFeature } from './combat-character.js';
import { activeConditions, cannotAct } from './conditions.js';
import { resolveIncomingDamage, spendReaction } from './incoming-damage.js';
import { rollTypedDamage, spendDestructiveWrath } from './cleric-domain-effects.js';
import type { EquipmentData } from '../src/engine/types.js';

export const CLERIC_BATTLE_FEATURES = {
  'war-priest': 'war--war-priest--lvl1',
  'wrath-of-the-storm': 'tempest--wrath-of-the-storm--lvl1',
  'sentinel-death-door': 'grave--sentinel-at-death-door--lvl6',
  'keeper-of-souls': 'grave--keeper-of-souls--lvl17',
} as const;
export const clericBattleProfiles = {
  'war-priest': { classId: 'cleric', level: 1, category: 'bonus', name: '战争祭司', nameEn: 'War Priest' },
  'wrath-of-the-storm': { classId: 'cleric', level: 1, category: 'reaction', name: '风暴狂怒', nameEn: 'Wrath of the Storm' },
  'sentinel-death-door': { classId: 'cleric', level: 6, category: 'reaction', name: '死之门的哨卫', nameEn: 'Sentinel at Death’s Door' },
  'keeper-of-souls': { classId: 'cleric', level: 17, category: 'other', name: '守魂者', nameEn: 'Keeper of Souls' },
} as const;
export type ClericBattleAbility = keyof typeof clericBattleProfiles;
export const isClericBattleAbility = (key: string): key is ClericBattleAbility => Object.hasOwn(clericBattleProfiles, key);
export const clericBattleFeatureMatches = (id: string, key: string) => isClericBattleAbility(key) && CLERIC_BATTLE_FEATURES[key] === id;
const target = z.string().trim().min(1).max(100);
const modifiers = { resistant: z.boolean().default(false), vulnerable: z.boolean().default(false), immune: z.boolean().default(false) };
export const clericBattleSelectionSchemas = [
  z.object({ ability: z.literal('wrath-of-the-storm'), target, visibleAttackerHitWithin5: z.literal(true), reactionAvailable: z.literal(true),
    targetNotCharmer: z.boolean().default(false),
    damageType: z.enum(['lightning', 'thunder']), save: z.enum(['pending', 'passed', 'failed']).default('pending'),
    maximize: z.boolean().default(false), damage: z.number().int().min(2).max(16).optional(), ...modifiers }),
  z.object({ ability: z.literal('storm-save'), id: z.string().uuid(), save: z.enum(['passed', 'failed']) }),
  z.object({ ability: z.literal('sentinel-death-door'), self: z.boolean(), target: target.optional(), criticalHit: z.literal(true), reactionAvailable: z.literal(true),
    relentless: z.boolean().default(false), relentlessRoll: z.number().int().min(1).max(20).optional(),
    visibleWithin30: z.boolean().default(false), normalDamage: z.number().int().min(0).max(100000).optional(),
    damageType: z.enum(DAMAGE_TYPES).exclude(['healing']).optional(), ...modifiers }),
  z.object({ ability: z.literal('keeper-of-souls'), enemy: target, enemyDiedVisibleWithin60: z.literal(true), hitDice: z.number().int().min(1).max(1000),
    self: z.boolean(), target: target.optional(), recipientWithin60: z.boolean().default(false) }),
  z.object({ ability: z.literal('cleric-battle-receipt'), kind: z.enum(['storm', 'sentinel', 'soul']), id: z.string().uuid(), mode: z.enum(['applied', 'dismiss']) }),
] as const;
const schema = z.discriminatedUnion('ability', clericBattleSelectionSchemas);
export type ClericBattleSelection = z.input<typeof schema>;
export const clericBattleFollowups = ['storm-save', 'cleric-battle-receipt'];
export const isClericBattleSelection = (input: { ability: string }): input is ClericBattleSelection => input.ability !== 'war-priest' && (isClericBattleAbility(input.ability) || clericBattleFollowups.includes(input.ability));
function fail(message: string): never { throw new CharacterRuntimeError(message); }
function retainPending<T extends { applied: boolean; save?: string }>(list: T[], receipt: T, tabletop: boolean): T[] {
  const isPending = (entry: T) => tabletop ? entry.save === 'pending' : !entry.applied;
  const pending = list.filter(isPending);
  if (pending.length >= 20) fail('Resolve or close an existing target record before adding another');
  return [receipt, ...pending, ...list.filter((entry) => !isPending(entry))].slice(0, 20);
}
export function stormDamage(rolled: number, save: 'passed' | 'failed', modifiers: { resistant: boolean; vulnerable: boolean; immune: boolean }) {
  const saved = save === 'passed' ? Math.floor(rolled / 2) : rolled;
  return modifiers.immune ? 0 : (modifiers.resistant ? Math.floor(saved / 2) : saved) * (modifiers.vulnerable ? 2 : 1);
}

export function resolveClericBattle(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: ClericBattleSelection,
  requestId: string, die: (sides: number) => number, equipment?: (id: string) => EquipmentData | null, tabletop = false) {
  const selection = schema.parse(input), state = combat.classState.cleric.battle;
  let runtime = current, name = '牧师战斗结果', nameEn = 'Cleric combat result', summary = '', summaryEn = '';
  const main = isClericBattleAbility(selection.ability) ? selection.ability : null;
  if (main) {
    const profile = clericBattleProfiles[main]; name = profile.name; nameEn = profile.nameEn;
    if (!hasCombatFeature(character, 'cleric', profile.level, CLERIC_BATTLE_FEATURES[main]) || cannotAct(character, combat)) fail('This cleric battle feature is unavailable');
  }
  const spend = (key: string) => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: `rule:cleric:${key}` }); };
  switch (selection.ability) {
    case 'wrath-of-the-storm': {
      if (activeConditions(character, combat).has('charmed') && !selection.targetNotCharmer) fail('Confirm this harmful ability does not target a creature charming you');
      spendReaction(character, runtime, combat); spend(selection.ability);
      const part: DicePart = { id: 'wrath-of-the-storm', name, nameEn, count: 2, die: 8, damageType: selection.damageType, bonus: 0, ability: 'none', critical: false, optional: false, enabled: true, condition: '' };
      if (selection.maximize) runtime = spendDestructiveWrath(character, runtime, combat, [part]);
      const rows = rollTypedDamage(character, [part], false, selection.damage === undefined ? undefined : [selection.damage], selection.maximize, die);
      const rolled = rows[0].total, dc = 8 + combatProficiency(character) + combatAbilityModifier(character, 'wis');
      const damage = selection.save === 'pending' ? null : stormDamage(rolled, selection.save, selection);
      const record: RollRecord = { id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', sourceActionId: `feature:${CLERIC_BATTLE_FEATURES['wrath-of-the-storm']}`,
        rows, mode: 'normal', critical: false, manual: selection.damage !== undefined, formula: `2d8 [${selection.damageType}]`, total: rolled };
      combat.history = [record, ...combat.history].slice(0, 20);
      state.storms = retainPending(state.storms, { id: requestId, target: selection.target, dc, type: selection.damageType, rolled, maximized: selection.maximize,
        save: selection.save, resistant: selection.resistant, vulnerable: selection.vulnerable, immune: selection.immune, damage, applied: false }, tabletop);
      summary = `${selection.target}：伤害骰 ${rolled}，敏捷 DC ${dc}；${damage === null ? '等待目标豁免' : `结算伤害 ${damage}`}；已用反应和 1 次风暴狂怒`;
      summaryEn = `${selection.target}: damage roll ${rolled}, DEX DC ${dc}; ${damage === null ? 'target save pending' : `damage ${damage}`}; spent reaction and 1 Wrath use`;
      break;
    }
    case 'storm-save': {
      const receipt = state.storms.find((entry) => entry.id === selection.id);
      if (!receipt || receipt.save !== 'pending') fail('No pending Wrath of the Storm save');
      receipt.save = selection.save; receipt.damage = stormDamage(receipt.rolled, selection.save, receipt);
      summary = `${receipt.target}：敏捷豁免${selection.save === 'passed' ? '成功' : '失败'}，伤害 ${receipt.damage}`;
      summaryEn = `${receipt.target}: DEX save ${selection.save}; damage ${receipt.damage}`; break;
    }
    case 'sentinel-death-door': {
      if (selection.self ? selection.normalDamage === undefined : !selection.target || !selection.visibleWithin30) fail('For yourself enter normal-hit damage; for another creature confirm it is visible within 30 ft');
      spendReaction(character, runtime, combat); spend(selection.ability);
      const before = runtime;
      if (selection.self && selection.normalDamage! > 0) runtime = resolveIncomingDamage(character, runtime, combat, { ability: 'receive-damage', amount: selection.normalDamage!, critical: false,
        damageType: selection.damageType, resistant: selection.resistant, vulnerable: selection.vulnerable, immune: selection.immune,
        relentless: selection.relentless, relentlessRoll: selection.relentlessRoll }, requestId, die, equipment).runtime;
      const targetName = selection.self ? character.name : selection.target!;
      state.sentinels = retainPending(state.sentinels, { id: requestId, target: targetName, self: selection.self, normalDamage: selection.normalDamage ?? null,
        hpLost: selection.self ? before.currentHp - runtime.currentHp : null, tempHpLost: selection.self ? before.tempHp - runtime.tempHp : null, applied: selection.self }, tabletop);
      summary = `${targetName}：暴击改为普通命中，取消暴击触发效果${selection.self ? `；临时生命减少 ${before.tempHp - runtime.tempHp}，生命减少 ${before.currentHp - runtime.currentHp}` : '；在目标卡结算普通命中的伤害'}；已用反应和 1 次哨卫`;
      summaryEn = `${targetName}: critical becomes a normal hit; cancel critical-triggered effects${selection.self ? `; temp HP lost ${before.tempHp - runtime.tempHp}, HP lost ${before.currentHp - runtime.currentHp}` : '; resolve normal-hit damage on the target sheet'}; spent reaction and 1 Sentinel use`;
      break;
    }
    case 'keeper-of-souls': {
      if (state.keeperUsed) fail('Keeper of Souls is unavailable until the start of your next turn');
      if (!selection.self && (!selection.target || !selection.recipientWithin60)) fail('Choose a recipient within 60 ft');
      const before = runtime.currentHp;
      if (selection.self) runtime = applyCharacterRuntimeAction(runtime, { type: 'heal', amount: selection.hitDice });
      const targetName = selection.self ? character.name : selection.target!;
      const healing = selection.self ? runtime.currentHp - before : selection.hitDice;
      state.souls = retainPending(state.souls, { id: requestId, enemy: selection.enemy, target: targetName, self: selection.self, hitDice: selection.hitDice, healing, applied: selection.self }, tabletop);
      state.keeperUsed = true;
      summary = `${selection.enemy}死亡，生命骰数量 ${selection.hitDice}：${targetName}${selection.self ? '恢复' : '可恢复'} ${healing} 生命；自己下回合开始前不能再次使用`;
      summaryEn = `${selection.enemy} died with ${selection.hitDice} Hit Dice: ${targetName} ${selection.self ? 'regained' : 'can regain'} ${healing} HP; unavailable until your next turn starts`;
      break;
    }
    case 'cleric-battle-receipt': {
      const list = selection.kind === 'storm' ? state.storms : selection.kind === 'sentinel' ? state.sentinels : state.souls;
      const receipt = list.find((entry) => entry.id === selection.id);
      if (!receipt) fail('This target record is unavailable');
      if (selection.mode === 'applied') {
        if (receipt.applied || ('save' in receipt && receipt.save === 'pending')) fail('Resolve the target save before marking damage applied');
        receipt.applied = true;
        summary = `${receipt.target}：已在目标卡处理`; summaryEn = `${receipt.target}: applied on target sheet`;
      } else {
        if (selection.kind === 'storm') state.storms = state.storms.filter((entry) => entry.id !== selection.id);
        else if (selection.kind === 'sentinel') state.sentinels = state.sentinels.filter((entry) => entry.id !== selection.id);
        else state.souls = state.souls.filter((entry) => entry.id !== selection.id);
        summary = '已关闭记录，不返还次数或反应'; summaryEn = 'Record closed; uses and reaction are not refunded';
      }
      break;
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
