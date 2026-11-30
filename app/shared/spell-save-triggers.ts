import type { SAVE_ABILITIES, SpellSaveSession, SpellTargetSave } from './spell-save-state.js';
import { prismaticRayReceipt } from './prismatic-spray.js';
import { symbolEffects, symbolEvents } from './spell-symbol.js';
import { realityBreakSavePhase } from './spell-reality-break.js';
import { nathairDirectionReceipt, nathairMischiefId, nathairSaveTrigger } from './spell-nathair-mischief.js';

type Ability = typeof SAVE_ABILITIES[number];
type Names = readonly [zh: string, en: string];
type Options = {
  damage?: 'half' | 'none';
  variant?: string;
  once?: true;
  untilSuccess?: true;
  threeResults?: true;
  after?: string;
  exclusive?: string;
  failed?: Names;
  passed?: Names;
};
type Trigger = Options & { id: string; ability: Ability; label: Names };
const trigger = (id: string, ability: Ability, zh: string, en: string, options: Options = {}): Trigger =>
  ({ id, ability, label: [zh, en], ...options });

const prone = ['目标倒地。', 'The target falls prone.'] as const;
const concentration = ['目标失去专注。', 'The target loses concentration.'] as const;
const restrained = ['记录目标受到束缚。', 'Record that the target is restrained.'] as const;
const blind = ['记录目标失明。', 'Record that the target is blinded.'] as const;
const frightened = ['记录目标受到恐慌。', 'Record that the target is frightened.'] as const;
const followIndigo = (after: string) =>
  trigger('petrify', 'con', '靛光束缚 · 目标回合结束', 'Indigo restraint · end of target’s turn', {
    after, threeResults: true,
  });
const followViolet = (after: string) =>
  trigger('banish', 'wis', '紫光失明 · 施法者下回合开始', 'Violet blindness · start of caster’s next turn', {
    after, once: true, failed: ['目标被传送到主持人指定的位面，失明结束。', 'The target moves to the plane the GM specifies and is no longer blinded.'],
    passed: ['失明结束。', 'The target’s blindness ends.'],
  });

const triggerDefinitions: Record<string, readonly Trigger[]> = {
  'dark-star': [
    trigger('dark-star-contact', 'con', '本回合首次进入暗星，或在其中开始回合', 'First entry this turn, or start a turn in the Dark Star', { damage: 'half' }),
  ],
  'gravity-fissure': [
    trigger('fissure-line', 'con', '位于裂隙直线内', 'In the fissure line', { once: true, exclusive: 'fissure-nearby', damage: 'half' }),
    trigger('fissure-nearby', 'con', '位于直线外 10 尺内', 'Within 10 ft outside the line', {
      once: true, exclusive: 'fissure-line', damage: 'none',
      failed: ['目标被拉入裂隙。', 'The target is pulled into the fissure.'],
    }),
  ],
  'reality-break': [
    trigger('break-initial', 'wis', '施法时 · 初次感知豁免', 'Initial Wisdom save at casting', {
      once: true, failed: ['目标不能执行反应，并在其回合开始时结算随机效果。', 'The target cannot take reactions. Resolve a random effect at the start of its turn.'],
    }),
    trigger('break-rift', 'dex', '宇宙裂隙 · 敏捷豁免', 'Rending Rift · Dexterity save', { after: 'break-initial', damage: 'half' }),
    trigger('break-repeat', 'wis', '受影响目标回合结束', 'Affected target ends its turn', {
      after: 'break-initial', untilSuccess: true, passed: ['该目标的法术效果结束。', 'The spell ends for this target.'],
    }),
  ],
  'ravenous-void': [
    trigger('void-pull', 'str', '目标在虚空 100 尺内开始回合 · 抵抗拉拽', 'Target starts its turn within 100 ft of the void · resist the pull', {
      failed: ['目标被拉向虚空中心。若因此首次进入球体，另行掷球体伤害。', 'Pull the target toward the center. If that makes it enter the sphere for the first time this turn, roll its damage separately.'],
      passed: ['目标抵抗拉拽。若已经在球体内开始回合，仍需掷球体伤害。', 'The creature resists the pull. If it started its turn inside the sphere, still roll the sphere’s damage.'],
    }),
  ],
  contagion: [
    trigger('disease', 'con', '接触攻击命中且目标中毒 · 目标回合结束', 'After the touch attack poisons the target · end of its turn', {
      threeResults: true,
    }),
  ],
  'irresistible-dance': [
    trigger('break-dance', 'wis', '跳舞中的目标用动作挣脱', 'Dancing target spends an action to regain control', {
      untilSuccess: true, passed: ['舞蹈结束。', 'The dance ends.'],
    }),
  ],
  'nathair-mischief': [
    trigger('pie', 'wis', '恶作剧结果 1 · 苹果派香味', 'Mischief result 1 · scent of apple pie', { failed: ['目标被魅惑至施法者下回合开始。', 'The target is charmed until the caster’s next turn starts.'] }),
    trigger('flowers', 'dex', '恶作剧结果 2 · 花束喷水', 'Mischief result 2 · flowers spray water', { failed: ['目标失明至施法者下回合开始。', 'The target is blinded until the caster’s next turn starts.'] }),
    trigger('giggling', 'wis', '恶作剧结果 3 · 失控发笑', 'Mischief result 3 · uncontrollable giggling', { failed: ['目标失能，以全部移动力向随机方向移动。', 'The target is incapacitated and spends all its movement in a random direction.'] }),
  ],
  'sleet-storm': [
    trigger('ice', 'dex', '首次进入区域，或在区域内开始回合', 'First entry this turn, or start a turn in the area', { failed: prone }),
    trigger('concentration', 'con', '在区域内开始回合且正在专注', 'Start a turn in the area while concentrating', { failed: concentration }),
  ],
  earthquake: [
    trigger('tremor', 'dex', '地面震动 · 施放时或施法者回合结束', 'Tremor · casting or end of the caster’s turn', { failed: prone }),
    trigger('concentration', 'con', '接触震区地面且正在专注', 'Grounded in the quake and concentrating', { failed: concentration }),
    trigger('fissure', 'dex', '地裂在目标脚下打开', 'A fissure opens under the target', { once: true, failed: ['目标跌入裂缝。', 'The target falls into the fissure.'], passed: ['随裂缝边缘移开。', 'The target moves with the fissure’s edge.'] }),
    trigger('collapse', 'dex', '建筑倒塌波及目标', 'A structure collapses near the target', { damage: 'half', failed: ['目标倒地并被埋在瓦砾中。', 'The target falls prone and is buried in rubble.'] }),
  ],
  'illusory-dragon': [
    trigger('appearance', 'wis', '幻影出现时，敌人看见幻影', 'Enemy sees the dragon as it appears', { once: true, failed: frightened }),
    trigger('end-fear', 'wis', '恐慌目标回合结束时看不见幻影', 'Frightened target ends its turn out of sight of the dragon', {
      after: 'appearance', untilSuccess: true, passed: ['对幻影的恐慌结束。', 'Fear of the dragon ends.'],
    }),
    trigger('breath', 'int', '目标在幻影的吐息锥内', 'Target is in the dragon’s breath cone', { damage: 'half' }),
  ],
  'prismatic-spray': [
    trigger('rays', 'dex', '虹光喷射命中范围内的目标', 'Target is caught in the rays', { once: true, damage: 'half' }),
    followIndigo('rays'),
    followViolet('rays'),
  ],
  'prismatic-wall': [
    trigger('light', 'con', '能看见虹光墙并靠近至 20 尺内或在此开始回合', 'Sees the wall and approaches within 20 ft or starts a turn there', { failed: blind }),
    trigger('fire', 'dex', '穿过或伸进红光层', 'Pass or reach through the red layer', { damage: 'half' }),
    trigger('acid', 'dex', '穿过或伸进橙光层', 'Pass or reach through the orange layer', { damage: 'half' }),
    trigger('lightning', 'dex', '穿过或伸进黄光层', 'Pass or reach through the yellow layer', { damage: 'half' }),
    trigger('poison', 'dex', '穿过或伸进绿光层', 'Pass or reach through the green layer', { damage: 'half' }),
    trigger('cold', 'dex', '穿过或伸进蓝光层', 'Pass or reach through the blue layer', { damage: 'half' }),
    trigger('indigo', 'dex', '穿过或伸进靛光层', 'Pass or reach through the indigo layer', { failed: restrained }),
    trigger('violet', 'dex', '穿过或伸进紫光层', 'Pass or reach through the violet layer', { failed: blind }),
    followIndigo('indigo'),
    followViolet('violet'),
  ],
  'storm-of-vengeance': [
    trigger('round-1', 'con', '第 1 轮 · 初始雷鸣', 'Round 1 · thunder at casting', {
      once: true, damage: 'none', failed: ['目标耳聋 5 分钟。', 'The target is deafened for 5 minutes.'],
    }),
    trigger('round-3', 'dex', '第 3 轮 · 被选中的闪电目标', 'Round 3 · chosen lightning target', { once: true, damage: 'half' }),
  ],
  symbol: Object.entries(symbolEffects).map(([id, effect]) => trigger(id, effect.ability, effect.label[0], effect.label[1], {
    variant: id, ...('failed' in effect ? { failed: effect.failed } : { damage: 'half' as const }),
  })),
  'transmute-rock': [
    trigger('mud', 'str', '化石为泥 · 目标站在地上、进入或在泥中结束回合', 'Rock to mud · on the ground, entering, or ending a turn in it', {
      variant: 'rock-to-mud', failed: restrained,
    }),
    trigger('ceiling', 'dex', '化石为泥 · 天花板泥浆坠落', 'Rock to mud · mud falls from the ceiling', {
      variant: 'rock-to-mud', once: true, damage: 'half',
    }),
    trigger('harden', 'dex', '化泥为石 · 目标在硬化的淤泥里', 'Mud to rock · target in the hardening mud', {
      variant: 'mud-to-rock', once: true, failed: restrained, passed: ['目标移到空着的地表位置。', 'The target is shunted to an unoccupied spot on the surface.'],
    }),
  ],
  'wall-of-ice': [
    trigger('appears', 'dex', '冰墙出现，切过目标所占空间', 'The wall appears across the target’s space', { once: true, damage: 'half' }),
    trigger('mist', 'con', '本回合首次穿过破口的寒气', 'First passage through breach mist this turn', { damage: 'half' }),
  ],
  whirlwind: [
    trigger('contact', 'dex', '本回合首次与旋风接触', 'First contact with the whirlwind this turn', { damage: 'half' }),
    trigger('caught', 'str', '敏捷豁免失败后结算束缚 · 大型或更小', 'Restraint after a failed Dexterity save · Large or smaller', {
      after: 'contact', once: true, failed: restrained,
    }),
  ],
  'wrath-of-nature': [
    trigger('trees', 'dex', '施法者回合开始 · 敌人在树木 10 尺内', 'Start of caster’s turn · enemy within 10 ft of a tree', { damage: 'none' }),
    trigger('roots', 'str', '施法者回合结束 · 选中地面的目标', 'End of caster’s turn · choose a grounded target', { failed: restrained }),
    trigger('rock', 'str', '飞石远程法术攻击命中后', 'After the rock’s ranged spell attack hits', { failed: prone }),
  ],
};

export const spellSaveTriggers = (spellId: string): readonly Trigger[] => triggerDefinitions[spellId] ?? [];

export function spellSaveAbilities(spellId: string, fallback: Ability[]) {
  const typed = [...new Set(spellSaveTriggers(spellId).map(phase => phase.ability))];
  return typed.length ? typed : spellId === 'slow' ? ['wis' as const] : fallback;
}

type TriggerProgress = NonNullable<SpellSaveSession['targets'][number]['triggerProgress']>;
function canUsePhase(phase: Trigger, state: TriggerProgress, variant?: string) {
  if (phase.variant && variant && phase.variant !== variant) return false;
  if (phase.exclusive && state[phase.exclusive]) return false;
  const source = phase.after ? state[phase.after] : undefined;
  if (phase.after && source?.result !== 'failed') return false;
  const recorded = state[phase.id];
  const progress = recorded?.sourceNumber === source?.number ? recorded : undefined;
  if (!progress) return true;
  if (phase.once || (phase.untilSuccess && progress.result !== 'failed')) return false;
  return !phase.threeResults || (progress.passed < 3 && progress.failed < 3 && progress.result !== 'immune');
}

function rememberPhase(state: TriggerProgress, save: SpellTargetSave, phase: Trigger) {
  const sourceNumber = phase.after ? state[phase.after]?.number : undefined;
  const previous = state[phase.id]?.sourceNumber === sourceNumber ? state[phase.id] : undefined;
  state[phase.id] = {
    number: save.number, result: save.result, sourceNumber,
    passed: (previous?.passed ?? 0) + Number(save.result === 'passed'),
    failed: (previous?.failed ?? 0) + Number(save.result === 'failed'),
  };
}

function priorPhaseProgress(target: SpellSaveSession['targets'][number], phases: readonly Trigger[]) {
  if (target.triggerProgress) return target.triggerProgress;
  // Ability-only receipts in older files can identify some phases. Leave
  // ambiguous results and spell variants for the player to confirm.
  const state: TriggerProgress = Object.create(null);
  for (const save of target.saves) {
    const matching = phases.filter(phase => save.trigger ? phase.id === save.trigger :
      !phase.variant && phase.ability === save.ability && canUsePhase(phase, state));
    if (matching.length === 1) rememberPhase(state, save, matching[0]);
  }
  return state;
}

export function availableSaveTriggers(session: SpellSaveSession, index: number) {
  if (session.symbolArea && session.symbolArea.phase !== 'active') return [];
  const phases = spellSaveTriggers(session.cast.spellId);
  if (!phases.length) return [];
  const target = session.targets[index];
  if (session.cast.spellId === nathairMischiefId) return phases.filter(phase => phase.id === nathairSaveTrigger(session, index));
  if (session.cast.spellId === 'reality-break') {
    const due = realityBreakSavePhase(target);
    return phases.filter(phase => phase.id === due);
  }
  const state = priorPhaseProgress(target, phases);
  const rays = session.cast.spellId === 'prismatic-spray' ? target.saves.find(save => save.prismatic)?.prismatic : undefined;
  return phases.filter(phase =>
    canUsePhase(phase, state, session.triggerVariant) &&
    (!rays || (phase.id !== 'petrify' || rays.colors.includes(6)) && (phase.id !== 'banish' || rays.colors.includes(7))));
}

export function recordSaveTrigger(session: SpellSaveSession, index: number, save: SpellTargetSave, phase: Trigger) {
  const target = session.targets[index];
  const state = target.triggerProgress ??= priorPhaseProgress(target, spellSaveTriggers(session.cast.spellId));
  rememberPhase(state, save, phase);
  if (phase.threeResults) save.triggerCount = {passed: state[phase.id].passed, failed: state[phase.id].failed};
  if (phase.variant) session.triggerVariant = phase.variant;
}

export function spellSaveTriggerReceipt(session: SpellSaveSession, save: SpellTargetSave) {
  const phase = spellSaveTriggers(session.cast.spellId).find(phase => phase.id === save.trigger);
  if (!phase) return undefined;
  let effect = save.result === 'passed' ? phase.passed : save.result === 'failed' ? phase.failed : undefined;
  if (save.triggerCount?.passed === 3) effect = phase.id === 'disease'
    ? ['三次成功，中毒与法术结束。', 'Three successes end the poison and the spell.']
    : ['三次成功，靛光的束缚效果结束。', 'Three successes end the indigo restraint.'];
  if (save.triggerCount?.failed === 3) effect = phase.id === 'disease'
    ? ['三次失败，中毒结束。为剩余持续时间选择并记录一种疾病。', 'Three failures end the poison. Choose and record a disease for the remaining duration.']
    : ['三次失败，目标被永久石化。', 'Three failures permanently petrify the target.'];
  return { label: phase.label, effect, count: save.triggerCount, event: save.symbolEvent && symbolEvents[save.symbolEvent],
    direction: nathairDirectionReceipt(save),
    rays: save.prismatic && prismaticRayReceipt(save.prismatic, save.result === 'failed'),
  };
}
