import { z } from 'zod';

export const symbolEffects = {
  death: { ability: 'con', label: ['死亡徽记', 'Symbol of death'] },
  discord: { ability: 'con', label: ['争斗徽记', 'Symbol of discord'], failed: ['目标争吵 1 分钟，无法有效沟通，攻击检定与属性检定具有劣势。', 'The target quarrels for 1 minute. It cannot communicate meaningfully and has disadvantage on attacks and ability checks.'] },
  fear: { ability: 'wis', label: ['恐惧徽记', 'Symbol of fear'], failed: ['目标恐慌 1 分钟并丢下持握物。若能移动，它在每个自己的回合至少远离徽记 30 尺。', 'The target is frightened for 1 minute and drops what it is holding. Each turn, it moves at least 30 feet away if able.'] },
  hopelessness: { ability: 'cha', label: ['绝望徽记', 'Symbol of hopelessness'], failed: ['目标绝望 1 分钟，无法攻击或对生物使用有害能力、法术及其他魔法效果。', 'The target cannot attack or use harmful abilities, spells or other magic against creatures for 1 minute.'] },
  insanity: { ability: 'int', label: ['错乱徽记', 'Symbol of insanity'], failed: ['目标错乱 1 分钟，无法执行动作、理解话语或阅读，只能胡言乱语，移动由主持人决定。', 'The target is insane for 1 minute. It cannot take actions, understand speech or read. It speaks gibberish and the GM controls its movement.'] },
  pain: { ability: 'con', label: ['苦痛徽记', 'Symbol of pain'], failed: ['目标因苦痛失能 1 分钟。', 'The target is incapacitated by pain for 1 minute.'] },
  sleep: { ability: 'wis', label: ['睡眠徽记', 'Symbol of sleep'], failed: ['目标昏迷 10 分钟，受到伤害时会惊醒，也可由他人使用动作摇醒或打醒。', 'The target is unconscious for 10 minutes. Damage wakes it, or another creature can use an action to shake or slap it awake.'] },
  stunning: { ability: 'wis', label: ['震慑徽记', 'Symbol of stunning'], failed: ['目标震慑 1 分钟。', 'The target is stunned for 1 minute.'] },
} as const;

export const symbolInscriptionSchema = z.object({
  effect: z.enum(Object.keys(symbolEffects) as [keyof typeof symbolEffects, ...(keyof typeof symbolEffects)[]]),
  medium: z.enum(['surface', 'object']),
  location: z.string().trim().min(1).max(120),
  trigger: z.string().trim().min(1).max(240),
});

export const symbolEvents = {
  activation: ['徽记触发时位于光球内', 'Inside the sphere when the glyph activates'],
  entry: ['本回合首次进入光球', 'First entry into the sphere this turn'],
  'turn-end': ['在光球内结束自身回合', 'Ends its turn inside the sphere'],
} as const;
export const symbolEventSchema = z.enum(['activation', 'entry', 'turn-end']);

export const symbolAreaSchema = z.discriminatedUnion('phase', [
  z.object({ phase: z.literal('inscribed') }),
  z.object({ phase: z.literal('active'), seconds: z.number().int().min(1).max(600) }),
  z.object({ phase: z.literal('ended'), reason: z.enum(['elapsed', 'dispelled', 'moved']) }),
]);
