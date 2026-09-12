import {inspirationSaveLink} from './inspiration-save-state.js';
import { savingThrowMode } from './saving-throws.js';
import { MOTE, commandDancingItem } from './bard-creation.js';
import { dancingOrderSchema } from './creation-state.js';
import { combatAbilityModifier, combatProficiency } from './combat-character.js';
import { advanceBardTime } from './bard-social.js';
import { recordSongOfRest } from './bard-rest.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { classLevel, combatSaveBonus, hasCombatFeature } from './combat-character.js';
import { activeConditions, automaticallyFailsSave } from './conditions.js';
import { inspirationUseSchema } from './bard-state.js';

const target = z.string().trim().min(1).max(100);
const physicalDie = z.number().int().min(1).max(12).optional();
const base = z.number().int().min(-1000).max(100000);
export const bardSelectionSchemas = [
  z.object({ ability: z.literal('song-of-rest'), target, roll: physicalDie, eligibleTarget: z.literal(true) }),
  z.object({ ability: z.literal('bardic-inspiration'), target, eligibleTarget: z.literal(true), mote: z.boolean().default(true), dancingCommand: dancingOrderSchema.optional() }),
  z.object({ ability: z.literal('use-inspiration'), targetSave:inspirationSaveLink.optional(), moteHp:z.enum(['keep','replace']).optional(), grantId: z.string().uuid(), purpose: inspirationUseSchema, base,
    roll: physicalDie, timingConfirmed: z.literal(true), reactionAvailable: z.boolean().default(false), spellTarget: target.optional(),
    moteReroll: z.boolean().default(false), moteKeep: z.enum(['higher', 'lower', 'first', 'second']).default('higher'), secondRoll: physicalDie, moteAttack: z.object({ target, nearby: z.array(target).max(39).default([]), visibleWithin5: z.literal(true) }).optional() }),
  z.object({ ability: z.literal('inspiration-outcome'), grantId: z.string().uuid(), rollId: z.string().uuid(), succeeded: z.boolean() }),
  z.object({ ability: z.literal('end-inspiration'), grantId: z.string().uuid() }),
  z.object({ ability: z.literal('inspiration-time'), minutes: z.number().int().min(1).max(600) }),
  z.object({ ability: z.literal('superior-inspiration'), rollingInitiative: z.literal(true) }),
  z.object({ ability: z.literal('cutting-words'), target, purpose: z.enum(['attack', 'check', 'damage']), base,
    roll: physicalDie, eligibleTarget: z.literal(true), timingConfirmed: z.literal(true) }),
  z.object({ ability: z.literal('peerless-skill'), check: target, base, roll: physicalDie, timingConfirmed: z.literal(true) }),
  z.object({ ability: z.literal('countercharm'), canPerform: z.literal(true) }),
  z.object({ ability: z.literal('end-countercharm'), reason: z.enum(['voluntary', 'silenced']) }),
  z.object({ ability: z.literal('countercharm-save'), save: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']),
    against: z.enum(['charmed', 'frightened']), canHear: z.literal(true), disadvantage: z.boolean().default(false),
    rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional() }),
] as const;
type Selection = z.infer<(typeof bardSelectionSchemas)[number]>;
export function isBardSelection(selection: { ability: string }): selection is Selection {
  return bardSelectionSchemas.some((schema) => schema.shape.ability.value === selection.ability);
}
export const bardProfiles = {
  'song-of-rest': { classId: 'bard', level: 2, category: 'other', name: '休憩曲', nameEn: 'Song of Rest' },
  'bardic-inspiration': { classId: 'bard', level: 1, category: 'bonus', name: '诗人激励', nameEn: 'Bardic Inspiration' },
  'superior-inspiration': { classId: 'bard', level: 20, category: 'other', name: '先发激励', nameEn: 'Superior Inspiration' },
  'cutting-words': { classId: 'bard', level: 3, category: 'reaction', name: '嘲讽话语', nameEn: 'Cutting Words' },
  'peerless-skill': { classId: 'bard', level: 14, category: 'other', name: '无双技艺', nameEn: 'Peerless Skill' },
  'countercharm': { classId: 'bard', level: 6, category: 'action', name: '反迷惑', nameEn: 'Countercharm' },
} as const;
export type BardAbility = keyof typeof bardProfiles;
export function isBardAbility(key: string): key is BardAbility { return Object.hasOwn(bardProfiles, key); }
export function bardDie(character: CharacterRecord): 6 | 8 | 10 | 12 {
  const level = classLevel(character, 'bard');
  return level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6;
}
export function makeBardInspiration(character: CharacterRecord, id: string, target: string): CombatState['classState']['bard']['grants'][number] {
  return { id, target, sides: bardDie(character), roundsLeft: 100, pending: null, mote: hasCombatFeature(character, 'bard', 3, MOTE),
    valor: hasCombatFeature(character, 'bard', 3, 'valor--combat-inspiration--lvl3'),
    magical: hasCombatFeature(character, 'bard', 2, 'tcoe2020--bard-magical-inspiration'),
    unfailing: hasCombatFeature(character, 'bard', 6, 'eloquence--unfailing-inspiration--lvl6') };
}
const pool = 'rule:bard:bardic-inspiration';
const targetKey = (value: string) => value.trim().toLocaleLowerCase();

export function resolveBardCombat(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  selection: Selection, requestId: string, die: (sides: number) => number) {
  let runtime = current;
  let name = '诗人激励'; let nameEn = 'Bardic Inspiration'; let summary = ''; let summaryEn = '';
  const state = combat.classState.bard;
  const resource = runtime.featureResources[pool];
  const spend = () => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: pool }); };
  const record = (sides: number, manual: number | undefined, modifier: number, subtract = false, purpose: RollRecord['purpose'] | 'damage' = 'check', reroll?: { second?: number; keep: 'higher' | 'lower' | 'first' | 'second' }) => {
    const dice = [manual ?? die(sides)];
    if (reroll) dice.push(reroll.second ?? die(sides));
    if (dice.some((value) => !Number.isInteger(value) || value < 1 || value > sides)) throw new CharacterRuntimeError(`Invalid d${sides} result`);
    const rolled = reroll?.keep === 'first' ? dice[0] : reroll?.keep === 'second' ? dice[1] : reroll?.keep === 'lower' ? Math.min(...dice) : Math.max(...dice);
    if (!Number.isInteger(rolled) || rolled < 1 || rolled > sides) throw new CharacterRuntimeError(`Invalid d${sides} result`);
    const rawTotal = modifier + (subtract ? -rolled : rolled);
    const damageFloor = subtract && selection.ability === 'cutting-words' && selection.purpose === 'damage';
    const total = damageFloor ? Math.max(0, rawTotal) : rawTotal;
    const formula = `${modifier} ${subtract ? '-' : '+'} ${dice.length}d${sides}${dice.length === 2 ? reroll?.keep === 'lower' ? 'kl1' : reroll?.keep === 'first' ? '[1]' : reroll?.keep === 'second' ? '[2]' : 'kh1' : ''}`;
    combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: purpose === 'damage' ? undefined : purpose,
      formula: damageFloor ? `max(0, ${formula})` : formula, total, manual: manual !== undefined, mode: dice.length === 2 && reroll?.keep === 'higher' ? 'advantage' : dice.length === 2 && reroll?.keep === 'lower' ? 'disadvantage' : 'normal', critical: false,
      rows: [{ name, nameEn, damageType: purpose === 'healing' ? 'healing' : '', dice, operation: subtract ? 'subtract' : 'add', bonus: modifier, total }] } satisfies RollRecord, ...combat.history].slice(0, 20);
    return { rolled, total };
  };
  switch (selection.ability) {
    case 'song-of-rest': {
      if (!state.shortRestReady) throw new CharacterRuntimeError('Complete a short rest before resolving Song of Rest for allies');
      if (targetKey(selection.target) === targetKey(character.name)) throw new CharacterRuntimeError('Resolve your own Song of Rest in the short-rest controls');
      if (state.restTargets.includes(targetKey(selection.target))) throw new CharacterRuntimeError('This target already received Song of Rest at this rest');
      if (state.restTargets.length >= 40) throw new CharacterRuntimeError('Too many Song of Rest targets');
      const roll = recordSongOfRest(character, combat, selection.target, requestId, selection.roll, die);
      state.restTargets.push(targetKey(selection.target)); name = '休憩曲'; nameEn = 'Song of Rest';
      summary = `${selection.target} 短休额外恢复 ${roll} HP；在目标卡落实，本次休息不能重复`;
      summaryEn = `${selection.target} regains ${roll} extra HP at this short rest; apply on target sheet, once per rest`;
      break;
    }
    case 'bardic-inspiration': {
      if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Inspire on your own turn');
      if (targetKey(selection.target) === targetKey(character.name)) throw new CharacterRuntimeError('Bardic Inspiration must target another creature');
      if (state.grants.some((grant) => targetKey(grant.target) === targetKey(selection.target))) throw new CharacterRuntimeError('This target already has an inspiration die');
      if (state.grants.length >= 40) throw new CharacterRuntimeError('Too many active inspiration targets');
      spend();
      const sides = bardDie(character);
      const grant = makeBardInspiration(character, requestId, selection.target);
      grant.mote = grant.mote && selection.mote; state.grants.push(grant);
      if (selection.dancingCommand) commandDancingItem(character, combat, selection.dancingCommand);
      summary = `附赠动作授予 ${selection.target} 1d${sides}，消耗 1 次；10 分钟内使用，授予时不掷骰`;
      summaryEn = `Bonus action: gave ${selection.target} 1d${sides}; spent 1 use. Use within 10 minutes; do not roll when granted`;
      break;
    }
    case 'use-inspiration': {
      const grant = state.grants.find((entry) => entry.id === selection.grantId);
      if (!grant || grant.pending) throw new CharacterRuntimeError('Choose an unused inspiration die; resolve any pending outcome first');
      const use = selection.purpose;
      if (['weapon-damage', 'ac'].includes(use) && !grant.valor) throw new CharacterRuntimeError('This die does not grant Combat Inspiration');
      if (use.startsWith('spell-') && (!grant.magical || !selection.spellTarget)) throw new CharacterRuntimeError('Magical Inspiration requires a spell target and the granted option');
      if (use === 'ac' && !selection.reactionAvailable) throw new CharacterRuntimeError('The inspired creature must spend its reaction');
      if (['weapon-damage', 'ac', 'spell-damage', 'spell-healing'].includes(use) && selection.base < 0) throw new CharacterRuntimeError('Invalid damage, healing or AC total');
      if ((selection.moteReroll || selection.secondRoll !== undefined) && (!grant.mote || use !== 'check')) throw new CharacterRuntimeError('Only a Mote ability check may reroll its inspiration die');
      if (selection.moteKeep !== 'higher' && (!grant.mote || use !== 'check' || !selection.moteReroll)) throw new CharacterRuntimeError('Only a Mote reroll can choose between two dice');
      if (selection.secondRoll !== undefined && !selection.moteReroll) throw new CharacterRuntimeError('Choose the Mote reroll before entering a second die');
      if (grant.mote && use === 'attack' && !selection.moteAttack) throw new CharacterRuntimeError('Choose the attack target for Mote thunder');
      name = `${grant.target} · 激励`; nameEn = `${grant.target} · Inspiration`;
      const result = record(grant.sides, selection.roll, selection.base, false, use === 'spell-healing' ? 'healing' : ['weapon-damage', 'spell-damage'].includes(use) ? 'damage' : 'check', selection.moteReroll ? { second: selection.secondRoll, keep: selection.moteKeep } : undefined);
      let moteSummary = '', moteSummaryEn = '';
      if (grant.mote && use === 'attack') {
        const attack = selection.moteAttack!; const names = [attack.target, ...attack.nearby];
        if (new Set(names.map(targetKey)).size !== names.length) throw new CharacterRuntimeError('Choose distinct Mote thunder targets');
        if (state.creation.bursts.length >= 40) throw new CharacterRuntimeError('Resolve earlier Mote thunder results first');
        state.creation.bursts.push({ id: requestId, source: grant.target, dc: 8 + combatProficiency(character) + combatAbilityModifier(character, 'cha'), damage: result.rolled, targets: names.map((name) => ({ name, save: 'pending' })) });
        moteSummary = `；潜能微尘：目标进行体质豁免，失败受 ${result.rolled} 雷鸣伤害，不要求攻击命中`;
        moteSummaryEn = `; Mote: targets make CON saves or take ${result.rolled} thunder damage, even if the attack misses`;
      } else if (grant.mote && use === 'save') {
        const hp = Math.max(1, result.rolled + combatAbilityModifier(character, 'cha'));
        moteSummary = `；${grant.target} 获得 ${hp} 临时生命，在目标卡选择新旧值，不叠加`;
        moteSummaryEn = `; ${grant.target} gains ${hp} temporary HP; choose old or new on target sheet, never stack`;
      }
      if (['check', 'attack', 'save'].includes(use)) grant.mote = false;
      const retainPending = (grant.unfailing || hasCombatFeature(character, 'bard', 14, 'eloquence--infectious-inspiration--lvl14')) && ['check', 'attack', 'save'].includes(use);
      if (retainPending) grant.pending = { id: requestId, purpose: use, total: result.total, bonus: result.rolled };
      else state.grants = state.grants.filter((entry) => entry.id !== grant.id);
      summary = `${grant.target}：${selection.base} + ${result.rolled} = ${result.total}${selection.spellTarget ? `（法术目标：${selection.spellTarget}）` : ''}；${retainPending ? grant.unfailing ? '待登记成败，失败保留激励骰' : '待登记成败，成功可触发启悟传播' : '该激励骰已使用'}${use === 'ac' ? '；消耗目标的反应，仅用于这次攻击' : ''}${moteSummary}`;
      summaryEn = `${grant.target}: ${selection.base} + ${result.rolled} = ${result.total}${selection.spellTarget ? ` (spell target: ${selection.spellTarget})` : ''}; ${retainPending ? grant.unfailing ? 'record outcome; keep die on failure' : 'record outcome for Infectious Inspiration' : 'die consumed'}${use === 'ac' ? '; target spends its reaction, against this attack only' : ''}${moteSummaryEn}`;
      break;
    }
    case 'inspiration-outcome': {
      const grant = state.grants.find((entry) => entry.id === selection.grantId);
      if (!grant || !grant.pending || grant.pending.id !== selection.rollId) throw new CharacterRuntimeError('No matching pending inspiration roll');
      if(grant.pending.targetSave)throw new CharacterRuntimeError('The linked saving throw must determine this inspiration outcome');
      if (selection.succeeded || !grant.unfailing) state.grants = state.grants.filter((entry) => entry.id !== grant.id);
      else grant.pending = null;
      if (selection.succeeded && hasCombatFeature(character, 'bard', 14, 'eloquence--infectious-inspiration--lvl14')) state.infectious = { id: requestId, target: grant.target };
      summary = `${grant.target}：${selection.succeeded ? '成功，激励骰已使用' : grant.unfailing ? '失败，不竭鼓舞保留激励骰，持续时间不重置' : '失败，激励骰已使用'}`;
      summaryEn = `${grant.target}: ${selection.succeeded ? 'success; die consumed' : grant.unfailing ? 'failure; Unfailing Inspiration retains the die without resetting its duration' : 'failure; die consumed'}`;
      break;
    }
    case 'end-inspiration': {
      const grant = state.grants.find((entry) => entry.id === selection.grantId);
      if (!grant) throw new CharacterRuntimeError('Inspiration is no longer active');
      state.grants = state.grants.filter((entry) => entry.id !== grant.id);
      summary = `${grant.target} 的激励记录已结束；不返还次数`; summaryEn = `Ended ${grant.target}'s inspiration record; no use refunded`;
      break;
    }
    case 'inspiration-time':
      advanceBardTime(combat, selection.minutes * 60);
      summary = `激励与学院效果计时推进 ${selection.minutes} 分钟`; summaryEn = `Advanced inspiration and college effects by ${selection.minutes} minutes`;
      break;
    case 'superior-inspiration':
      if (!resource || resource.used !== resource.max) throw new CharacterRuntimeError('Superior Inspiration requires no remaining uses when rolling initiative');
      runtime = applyCharacterRuntimeAction(runtime, { type: 'returnFeatureResource', resourceId: pool });
      name = '先发激励'; nameEn = 'Superior Inspiration'; summary = '掷先攻时恢复 1 次诗人激励'; summaryEn = 'Restored 1 Bardic Inspiration use when rolling initiative';
      break;
    case 'cutting-words': {
      if (combat.classState.reactionUsed) throw new CharacterRuntimeError('Reaction already used');
      if (selection.purpose === 'damage' && selection.base < 0) throw new CharacterRuntimeError('Invalid damage total');
      spend(); combat.classState.reactionUsed = true;
      name = '嘲讽话语'; nameEn = 'Cutting Words';
      const { rolled, total } = record(bardDie(character), selection.roll, selection.base, true, selection.purpose === 'damage' ? 'reduction' : 'check');
      summary = `${selection.target} 的${selection.purpose === 'damage' ? '伤害' : selection.purpose === 'attack' ? '攻击' : '检定'}：${selection.base} − ${rolled}${selection.purpose === 'damage' && selection.base < rolled ? ' → 0（伤害最低为 0）' : ` = ${total}`}；消耗反应及 1 次激励`;
      summaryEn = `${selection.target}'s ${selection.purpose}: ${selection.base} − ${rolled}${selection.purpose === 'damage' && selection.base < rolled ? ' → 0 (damage floor)' : ` = ${total}`}; spent reaction and 1 inspiration use`;
      break;
    }
    case 'peerless-skill': {
      spend(); name = '无双技艺'; nameEn = 'Peerless Skill';
      const { rolled, total } = record(bardDie(character), selection.roll, selection.base);
      summary = `${selection.check}：${selection.base} + ${rolled} = ${total}；消耗 1 次激励`; summaryEn = `${selection.check}: ${selection.base} + ${rolled} = ${total}; spent 1 inspiration use`;
      break;
    }
    case 'countercharm':
      if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Start Countercharm on your own turn');
      if (state.countercharmEnds) throw new CharacterRuntimeError('Countercharm is already active');
      state.countercharmEnds = 2; name = '反迷惑'; nameEn = 'Countercharm';
      summary = '开始反迷惑，持续到自己下回合结束；30 尺内能听见的友方与自身对魅惑／恐惧豁免具有优势';
      summaryEn = 'Countercharm until the end of your next turn; you and friendly creatures within 30 ft who can hear have advantage on charm/fear saves';
      break;
    case 'end-countercharm':
      if (!state.countercharmEnds) throw new CharacterRuntimeError('Countercharm is not active');
      state.countercharmEnds = 0; name = '反迷惑'; nameEn = 'Countercharm';
      summary = selection.reason === 'silenced' ? '被噤声，反迷惑结束' : '自愿结束反迷惑，不消耗动作';
      summaryEn = selection.reason === 'silenced' ? 'Silenced; Countercharm ended' : 'Voluntarily ended Countercharm; no action';
      break;
    case 'countercharm-save': {
      if (!state.countercharmEnds || activeConditions(character, combat).has('deafened')) throw new CharacterRuntimeError('Countercharm must be active and audible');
      if (automaticallyFailsSave(character, selection.save, combat)) throw new CharacterRuntimeError('This saving throw automatically fails');
      const count = selection.disadvantage || savingThrowMode(character, combat, selection.save, 'advantage') === 'normal' ? 1 : 2;
      const dice = selection.rolls ?? Array.from({ length: count }, () => die(20));
      if (dice.length !== count || dice.some((value) => !Number.isInteger(value) || value < 1 || value > 20)) throw new CharacterRuntimeError('Invalid Countercharm saving throw dice');
      const bonus = combatSaveBonus(character, selection.save); const total = Math.max(...dice) + bonus;
      name = '反迷惑豁免'; nameEn = 'Countercharm save';
      combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'check',
        formula: `${count === 2 ? '2d20kh1' : '1d20'} ${bonus >= 0 ? '+' : '-'} ${Math.abs(bonus)}`, total,
        manual: !!selection.rolls, mode: count === 2 ? 'advantage' : 'normal', critical: false,
        rows: [{ name, nameEn, dice, bonus, total, damageType: '' }] } satisfies RollRecord, ...combat.history].slice(0, 20);
      summary = `${selection.save.toUpperCase()} 豁免 ${total}，${count === 2 ? '反迷惑优势' : '优势与劣势抵消'}；按效果 DC 判定`;
      summaryEn = `${selection.save.toUpperCase()} save ${total}, ${count === 2 ? 'Countercharm advantage' : 'advantage and disadvantage cancel'}; compare with the effect DC`;
      break;
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
