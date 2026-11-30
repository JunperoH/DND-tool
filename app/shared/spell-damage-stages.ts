import { isSpellAreaActive, type SpellCastRecord } from './spell-cast-state.js';
import type { CombatState } from './combat.js';
import type { SPELL_DAMAGE_TYPES, SpellRollSession } from './spell-roll-state.js';
import type { SAVE_ABILITIES, SpellSaveSession } from './spell-save-state.js';
import { spellSaveTriggers } from './spell-save-triggers.js';
import { prismaticRays, prismaticRayStageId } from './prismatic-spray.js';
import { realityBreakOutcome } from './spell-reality-break.js';

type DamageType = typeof SPELL_DAMAGE_TYPES[number];
type SaveAbility = typeof SAVE_ABILITIES[number];
type Names = readonly [zh: string, en: string];
type Part = { type: DamageType | readonly DamageType[]; count: number; sides: number; bonus: number; countPerUnit?: number; bonusPerUnit?: number; divisor?: number; repeat?: number };
export type SpellDamageStage = {
  id: string;
  label: Names;
  parts: Part[];
  save?: { ability: SaveAbility; success: 'half' | 'none' | 'full'; outcome?: 'passed' | 'failed'; timing?: 'first' | 'later'; trigger?: string };
  requiresSave?: { ability: SaveAbility; outcome: 'failed' };
  critical?: number;
  limit?: { group: string; count: number; perTarget?: boolean };
  units?: { label: Names; min: number; max: number };
  exclusive?: string;
  after?: string;
  typeGroup?: string;
  chaos?: true;
  self?: true;
  result?: 'temporary-hp';
  onlyPreset?: true;
  concentration?: true;
  prismatic?: {target: string; saveId: string};
  symbol?: {event: 'activation'} | {event: 'entry' | 'turn-end'; target: string; saveId: string};
  realityBreak?: { index: number; target: string; saveId?: string };
  requiresRayRoll?: true;
  note?: Names;
};
type Scaling = { upcast: number; slot: number; tier: number; modifier: number };
type Options = Omit<SpellDamageStage, 'id' | 'label' | 'parts'>;
type Definition = (scaling: Scaling) => SpellDamageStage[];

const elements = ['acid', 'cold', 'fire', 'lightning', 'thunder'] as const;
const physical = ['bludgeoning', 'piercing', 'slashing'] as const;
const weaponTypes = [...physical, ...elements, 'force', 'necrotic', 'poison', 'psychic', 'radiant'] as const;
const radiantOrNecrotic = ['radiant', 'necrotic'] as const;
export const chaosBoltTypes = ['acid', 'cold', 'fire', 'force', 'lightning', 'poison', 'psychic', 'thunder'] as const;
const prismaticTypes = ['fire', 'acid', 'lightning', 'poison', 'cold'] as const;
const prismaticColors = [['红光', 'Red'], ['橙光', 'Orange'], ['黄光', 'Yellow'], ['绿光', 'Green'], ['蓝光', 'Blue']] as const;

const dice = (type: Part['type'], count: number, sides: number, bonus = 0): Part => ({ type, count, sides, bonus });
const stage = (id: string, zh: string, en: string, parts: Part[], options: Options = {}): SpellDamageStage => ({ id, label: [zh, en], parts, ...options });
const one = (zh: string, en: string, part: Part, options?: Options) => stage('damage', zh, en, [part], options);
const save = (ability: SaveAbility, success: 'half' | 'none' = 'half', trigger?: string): Options =>
  ({ save: { ability, success, ...(trigger ? {trigger} : {}) } });
const hit = { critical: 2 } as const;
const once = (group: string, perTarget = false): Options => ({ limit: { group, count: 1, perTarget } });
const limited = (group: string, count: number): Options => ({ limit: { group, count } });
const reduced = (part: Part): Part => ({ ...part, divisor: 2 });
const amount = (zh: string, en: string, min: number, max: number): Options => ({ units: { label: [zh, en], min, max } });
const sameType = (typeGroup: string): Options => ({ typeGroup });

// 2014 spell descriptions from the installed catalog. Decisions made at the table
// are explicit phase choices; only the rule determines the amount or dice.
const stagedDamage: Record<string, Definition> = {
  'kinetic-jaunt': () => [one('在其他生物空间内结束回合', 'End your turn sharing another creature’s space', dice('force', 1, 8), {
    self: true, note: ['返回本次移动经过的最后一个空位。', 'Return to the last unoccupied space you passed through.'],
  })],
  'gravity-fissure': ({ upcast }) => [
    stage('fissure-line', '位于裂隙直线内 · 成功半伤', 'In the fissure line · half on success',
      [dice('force', 8 + upcast, 8)], { ...save('con', 'half', 'fissure-line'), ...once('fissure', true) }),
    stage('fissure-nearby', '位于直线外 10 尺内 · 失败时拉入', 'Within 10 ft outside the line · pulled in on failure',
      [dice('force', 8 + upcast, 8)], { ...save('con', 'none', 'fissure-nearby'), ...once('fissure', true) }),
  ],
  'dark-star': () => [one('本回合首次进入暗星，或在其中开始回合', 'First entry this turn, or start a turn in the Dark Star',
    dice('force', 8, 10), save('con', 'half', 'dark-star-contact'))],
  'booming-blade': ({ tier }) => [
    ...(tier > 1 ? [stage('hit', '近战武器命中附伤', 'Melee weapon hit bonus', [dice('thunder', tier - 1, 8)], { ...hit, ...once('hit') })] : []),
    stage('move', '目标自愿移动至少 5 尺', 'Target willingly moves at least 5 ft', [dice('thunder', tier, 8)], once('move')),
  ],
  'create-bonfire': ({ tier }) => [one('篝火出现、进入或在火中结束回合', 'Bonfire appears, entered, or turn ends in it', dice('fire', tier, 8), save('dex', 'none'))],
  'green-flame-blade': ({ tier, modifier }) => [
    ...(tier > 1 ? [stage('hit', '近战武器命中附伤', 'Melee weapon hit bonus', [dice('fire', tier - 1, 8)], { ...hit, ...once('hit') })] : []),
    stage('leap', '命中后火焰跃向另一目标', 'Flame leaps to a different creature after a hit', [dice('fire', tier - 1, 8, modifier)], once('leap')),
  ],
  'magic-stone': ({ modifier }) => [one('魔石命中', 'Magic stone hits', dice('bludgeoning', 1, 6, modifier), { ...hit, ...limited('stones', 3) })],
  'toll-the-dead': ({ tier }) => [
    stage('full-hp', '未失去生命值的目标', 'Target missing no hit points', [dice('necrotic', tier, 8)], { ...save('wis', 'none'), ...once('toll') }),
    stage('injured', '已失去生命值的目标', 'Target missing hit points', [dice('necrotic', tier, 12)], { ...save('wis', 'none'), ...once('toll') }),
  ],
  'absorb-elements': ({ slot }) => [one('下回合首次近战命中 · 选择吸收的类型', 'First melee hit next turn · choose absorbed type', dice(elements, slot, 6), { ...hit, ...once('absorb') })],
  'armor-of-agathys': ({ slot }) => [one('仍有该法术临时生命时被近战命中', 'Melee hit while these temporary hit points remain', dice('cold', 0, 6, slot * 5))],
  'chaos-bolt': ({ slot }) => [stage('hit', '混乱箭命中', 'Chaos Bolt hits', [dice('acid', 2, 8), dice('acid', slot, 6)], { ...hit, chaos: true,
    note: ['前两颗基础 d8 的最终点数相同才可跳跃；同一次施法每个目标最多命中一次。', 'The final values of the two base d8s must match to leap. Each creature can be hit once per cast.'], ...once('chaos-hit', true) })],
  'divine-favor': () => [one('武器命中附伤', 'Weapon hit bonus', dice('radiant', 1, 4), hit)],
  'ensnaring-strike': ({ slot }) => [one('被藤蔓束缚的目标开始回合', 'Restrained target starts its turn', dice('piercing', slot, 6))],
  'hail-of-thorns': ({ slot }) => [one('远程武器命中后棘雹爆发', 'Thorns burst after a ranged weapon hit', dice('piercing', Math.min(slot, 6), 10), { ...save('dex'), ...once('burst') })],
  hex: () => [one('外部攻击命中受诅咒目标', 'External attack hit the cursed target', dice('necrotic', 1, 6), { ...hit, note: ['仅在攻击结果尚未计入脆弱诅咒时使用。', 'Use only if the attack result did not already include Hex.'] })],
  'hunters-mark': () => [one('外部武器命中被标记目标', 'External weapon attack hit the marked target', dice(weaponTypes, 1, 6), { ...hit, note: ['选择武器造成的伤害类型。已在攻击中结算的印记附伤无需重复掷。', 'Choose the weapon’s damage type. Skip this if the attack already included Hunter’s Mark.'] })],
  'ice-knife': ({ upcast }) => [
    stage('hit', '冰刃命中 · 穿刺伤害', 'Knife hit · piercing', [dice('piercing', 1, 10)], { ...hit, ...once('hit') }),
    stage('burst', '冰刃爆裂 · 寒冷伤害', 'Knife explodes · cold', [dice('cold', 2 + upcast, 6)], { ...save('dex', 'none'), ...once('burst') }),
  ],
  'magic-missile': ({ slot }) => [one('飞弹全部命中同一目标', 'All darts hit one target', { ...dice('force', 1, 4, 1), repeat: slot + 2 }, { ...once('volley'), note: [`${slot + 2} 枚共用这一组 1d4+1。`, `All ${slot + 2} darts share this 1d4+1.`] })],
  'searing-smite': ({ slot }) => [
    stage('hit', '首次近战武器命中', 'First melee weapon hit', [dice('fire', slot, 6)], { ...hit, ...once('hit') }),
    stage('burn', '目标回合开始仍在燃烧', 'Burning target starts its turn', [dice('fire', 1, 6)], { ...save('con', 'none'), after: 'hit' }),
  ],
  'tasha-caustic-brew': ({ slot }) => [one('被强酸覆盖的目标开始回合', 'Acid-covered target starts its turn', dice('acid', 2 * slot, 4))],
  'thunderous-smite': () => [one('首次近战武器命中', 'First melee weapon hit', dice('thunder', 2, 6), { ...hit, ...once('hit') })],
  'witch-bolt': ({ slot }) => [
    stage('hit', '巫术箭首次命中', 'Initial Witch Bolt hit', [dice('lightning', slot, 12)], { ...hit, ...once('hit') }),
    stage('sustain', '连线未断并用动作维持', 'Ongoing link used with an action', [dice('lightning', 1, 12)], { after: 'hit' }),
  ],
  'wrathful-smite': () => [one('首次近战武器命中', 'First melee weapon hit', dice('psychic', 1, 6), { ...hit, ...once('hit') })],
  'zephyr-strike': () => [one('本次选定的优势攻击命中', 'Chosen attack with advantage hits', dice('force', 1, 8), { ...hit, ...once('hit') })],
  'alter-self': () => [one('变身术天然武器命中', 'Alter Self natural weapon hits', dice(physical, 1, 6, 1), { ...hit, ...sameType('natural-weapon') })],
  'branding-smite': ({ slot }) => [one('首次武器命中', 'First weapon hit', dice('radiant', slot, 6), { ...hit, ...once('hit') })],
  'cloud-of-daggers': ({ slot }) => [one('进入匕首云或在其中开始回合', 'Enter the cloud or start a turn there', dice('slashing', 2 * slot, 4))],
  'cordon-of-arrows': ({ upcast }) => [one('警戒箭发射一枚弹药', 'Cordon fires one piece of ammunition', dice('piercing', 1, 6), { ...save('dex', 'none'), ...limited('arrows', 4 + 2 * upcast) })],
  'dragon-breath': ({ upcast }) => [one('喷吐龙息 · 选择原伤害类型', 'Exhale · choose the original damage type', dice(['acid', 'cold', 'fire', 'lightning', 'poison'], 3 + upcast, 6), { ...save('dex'), ...sameType('breath') })],
  'dust-devil': ({ upcast }) => [one('目标在尘暴 5 尺内结束回合', 'Target ends its turn within 5 ft of the devil', dice('bludgeoning', 1 + upcast, 8), save('str'))],
  'enlarge-reduce': () => [one('变大的武器命中附伤', 'Enlarged weapon hit bonus', dice(weaponTypes, 1, 4), hit)],
  'flame-blade': ({ upcast }) => [one('火焰刀近战法术攻击命中', 'Flame Blade melee spell attack hits', dice('fire', 3 + Math.floor(upcast / 2), 6), hit)],
  'flaming-sphere': ({ upcast }) => [one('法球撞击或目标在 5 尺内结束回合', 'Sphere rams a target or it ends its turn nearby', dice('fire', 2 + upcast, 6), save('dex'))],
  'heat-metal': ({ upcast }) => [
    stage('initial', '施法时接触高热金属', 'Contact with the heated metal at casting', [dice('fire', 2 + upcast, 8)], once('initial')),
    stage('sustain', '后续用附赠动作再次灼烧', 'Bonus action reheats the metal', [dice('fire', 2 + upcast, 8)]),
  ],
  'maximilian-earthen-grasp': () => [
    stage('grab', '抓住目标成功', 'Initial grasp restrains the target', [dice('bludgeoning', 2, 6)], save('str', 'none')),
    stage('crush', '用动作挤压已束缚的目标', 'Use an action to crush a restrained target', [dice('bludgeoning', 2, 6)], save('str')),
  ],
  'acid-arrow': ({ upcast }) => [
    stage('hit', '强酸箭命中 · 初始全伤', 'Arrow hits · full initial damage', [dice('acid', 4 + upcast, 4)], { ...hit, ...once('impact'), exclusive: 'miss' }),
    stage('miss', '强酸箭未命中 · 初始半伤', 'Arrow misses · half initial damage', [reduced(dice('acid', 4 + upcast, 4))], { ...once('impact'), exclusive: 'hit' }),
    stage('linger', '命中目标的下回合结束', 'Hit target ends its next turn', [dice('acid', 2 + upcast, 4)], { ...once('linger'), exclusive: 'miss', after: 'hit' }),
  ],
  moonbeam: ({ upcast }) => [one('进入月华或在其中开始回合', 'Enter the beam or start a turn there', dice('radiant', 2 + upcast, 10), save('con'))],
  'phantasmal-force': () => [one('有伤害能力的幻象再次伤害目标', 'The harmful phantasm damages the target', dice('psychic', 1, 6))],
  'shadow-blade': ({ slot }) => [one('幽影刃武器命中', 'Shadow Blade weapon attack hits', dice('psychic', slot >= 7 ? 5 : slot >= 5 ? 4 : slot >= 3 ? 3 : 2, 8), hit)],
  'spike-growth': () => [one('在荆棘中实际移动', 'Movement through the spikes', { ...dice('piercing', 0, 4), countPerUnit: 2 }, amount('走过的 5 尺段数', 'Number of 5-ft increments', 1, 25))],
  'spiritual-weapon': ({ upcast, modifier }) => [one('灵体武器近战法术攻击命中', 'Spiritual Weapon melee spell attack hits', dice('force', 1 + Math.floor(upcast / 2), 8, modifier), hit)],
  web: () => [one('目标在燃烧蛛网中开始回合', 'Target starts its turn in burning webs', dice('fire', 2, 4))],
  'ashardalon-stride': ({ upcast }) => [one('热迹在本回合首次经过目标 5 尺内', 'Heat trail first passes within 5 ft of the target this turn', dice('fire', 1 + upcast, 6))],
  'bestow-curse': () => [one('选了附伤效果且攻击命中受诅咒目标', 'Chosen damage curse and an attack hits the cursed target', dice('necrotic', 1, 8), hit)],
  'blinding-smite': () => [one('首次近战武器命中', 'First melee weapon hit', dice('radiant', 3, 8), { ...hit, ...once('hit') })],
  'call-lightning': ({ upcast }) => [
    stage('normal', '普通环境引下闪电', 'Bolt in ordinary conditions', [dice('lightning', 3 + upcast, 10)], save('dex')),
    stage('storm', '使用已有风暴引下闪电', 'Bolt using an existing storm', [dice('lightning', 4 + upcast, 10)], save('dex')),
  ],
  'crusader-mantle': () => [one('光环内友方武器命中附伤', 'Allied weapon hit in the aura', dice('radiant', 1, 4), hit)],
  'elemental-weapon': ({ slot }) => [one('附魔武器命中 · 选择原伤害类型', 'Enchanted weapon hit · choose the original type', dice(elements, slot >= 7 ? 3 : slot >= 5 ? 2 : 1, 4), { ...hit, ...sameType('weapon') })],
  'flame-arrows': ({ upcast }) => [one('附魔弹药命中', 'Enchanted ammunition hits', dice('fire', 1, 6), { ...hit, ...limited('arrows', 12 + 2 * upcast) })],
  'glyph-of-warding': ({ upcast }) => [one('爆炸符文触发', 'Explosive runes trigger', dice(elements, 5 + upcast, 8), { ...save('dex'), ...once('runes') })],
  'hunger-of-hadar': () => [
    stage('start', '区域内开始回合 · 寒冷', 'Start turn in the area · cold', [dice('cold', 2, 6)]),
    stage('end', '区域内结束回合 · 强酸', 'End turn in the area · acid', [dice('acid', 2, 6)], save('dex', 'none')),
  ],
  'life-transference': ({ upcast }) => [one('以自身伤害转移生命', 'Sacrifice your health to heal', dice('necrotic', 4 + upcast, 8), { ...once('transfer'), self: true, note: ['这次自身伤害无法减免，另一目标获得等于其两倍的治疗。', 'This self damage cannot be reduced; the other creature heals twice this amount.'] })],
  'lightning-arrow': ({ upcast }) => [
    stage('hit', '主目标命中 · 替换武器伤害', 'Primary hit · replaces weapon damage', [dice('lightning', 4 + upcast, 8)], { ...hit, ...once('arrow'), exclusive: 'miss' }),
    stage('miss', '主目标未命中 · 半伤', 'Primary miss · half damage', [reduced(dice('lightning', 4 + upcast, 8))], { ...once('arrow'), exclusive: 'hit' }),
    stage('burst', '距主目标 10 尺内的爆发', 'Burst within 10 ft of the primary target', [dice('lightning', 2 + upcast, 8)], { ...save('dex'), ...once('burst') }),
  ],
  'meld-into-stone': () => [
    stage('partial', '岩石部分破坏或改变形状后挤出', 'Expelled by partial destruction or reshaping', [dice('bludgeoning', 6, 6)], { ...once('expelled'), self: true }),
    stage('destroyed', '岩石完全毁坏或变质后挤出', 'Expelled by complete destruction or transmutation', [dice('bludgeoning', 0, 6, 50)], { ...once('expelled'), self: true }),
  ],
  'melf-minute-meteors': ({ upcast }) => [one('一颗微流星爆炸', 'One meteor explodes', dice('fire', 2, 6), { ...save('dex'), ...limited('meteors', 6 + 2 * upcast) })],
  'spirit-guardians': ({ upcast }) => [one('进入灵体卫士区域或在其中开始回合', 'Enter the area or start a turn there', dice(radiantOrNecrotic, 3 + upcast, 8), { ...save('wis'), ...sameType('guardians') })],
  'spirit-shroud': ({ upcast }) => [one('10 尺内攻击命中 · 选择原伤害类型', 'Attack hits within 10 ft · choose the original type', dice(['radiant', 'necrotic', 'cold'], 1 + Math.floor(upcast / 2), 8), { ...hit, ...sameType('shroud') })],
  'vampiric-touch': ({ upcast }) => [one('吸血鬼之触近战法术攻击命中', 'Vampiric Touch melee spell attack hits', dice('necrotic', 3 + upcast, 6), { ...hit, note: ['施法者按目标实际受到的暗蚀伤害恢复一半生命值。', 'Heal the caster for half the necrotic damage actually dealt.'] })],
  'control-water': () => [
    stage('creature', '生物进入漩涡或在其中开始回合', 'Creature enters the whirlpool or starts a turn there', [dice('bludgeoning', 2, 8)], save('str')),
    stage('object', '物件进入漩涡或在其中停留一轮', 'Object enters the whirlpool or stays for a round', [dice('bludgeoning', 2, 8)]),
  ],
  'dimension-door': () => [one('传送目的地已被占据 · 撞击伤害', 'Occupied destination · collision damage', dice('force', 4, 6), once('collision'))],
  'elemental-bane': () => [one('受影响目标本回合首次受到所选类型伤害', 'Affected target first takes the chosen type this turn', dice(elements, 2, 6), sameType('bane'))],
  'black-tentacles': () => [
    stage('enter', '进入区域或在区域内开始回合', 'Enter or start a turn in the area', [dice('bludgeoning', 3, 6)], save('dex', 'none')),
    stage('restrained', '已被触手束缚并在区域内开始回合', 'Already restrained by the tentacles at turn start', [dice('bludgeoning', 3, 6)]),
  ],
  'fire-shield': () => [one('5 尺内攻击者近战命中 · 选择护盾类型', 'Melee hit from within 5 ft · choose shield type', dice(['fire', 'cold'], 2, 8), sameType('shield'))],
  'guardian-of-faith': () => [one('敌对生物本回合首次移动至 10 尺内', 'Hostile creature first moves within 10 ft this turn', dice('radiant', 0, 6, 20), { ...save('dex'), note: ['守卫累计造成 60 点实际伤害后消失。', 'The guardian vanishes after dealing 60 total damage.'] })],
  'guardian-of-nature': () => [one('原始野兽形态的近战武器命中', 'Melee weapon hit in Primal Beast form', dice('force', 1, 6), hit)],
  'faithful-hound': () => [one('忠犬咬击命中', 'Faithful Hound bite hits', dice('piercing', 4, 8), hit)],
  'phantasmal-killer': ({ upcast }) => [one('受惊惧目标回合结束时进行后续豁免', 'Frightened target makes its end-of-turn save', dice('psychic', 4 + upcast, 10), save('wis', 'none'))],
  'shadow-of-moil': () => [one('10 尺内的生物攻击命中你', 'Creature within 10 ft hits you with an attack', dice('necrotic', 2, 8))],
  'sickening-radiance': () => [one('进入辐射区域或在其中开始回合', 'Enter the radiance or start a turn there', dice('radiant', 4, 10), save('con', 'none'))],
  'staggering-smite': () => [one('首次近战武器命中', 'First melee weapon hit', dice('psychic', 4, 6), { ...hit, ...once('hit') })],
  'storm-sphere': ({ upcast }) => [
    stage('sphere', '法球出现或目标在其中结束回合', 'Sphere appears or a creature ends its turn inside', [dice('bludgeoning', 2 + upcast, 6)], save('str', 'none')),
    stage('bolt', '附赠动作闪电命中', 'Bonus-action lightning bolt hits', [dice('lightning', 4 + upcast, 6)], hit),
  ],
  'vitriolic-sphere': ({ upcast }) => [
    stage('burst', '浓酸球爆裂 · 初始伤害', 'Sphere bursts · initial damage', [dice('acid', 10 + 2 * upcast, 4)], { ...save('dex'), ...once('burst') }),
    stage('linger', '豁免失败的目标下回合结束', 'Failed target ends its next turn', [dice('acid', 5, 4)], { ...once('linger', true), after: 'burst', requiresSave: { ability: 'dex', outcome: 'failed' } }),
  ],
  'wall-of-fire': ({ upcast }) => [
    stage('appears', '火墙出现时在范围内', 'Creature in the wall when it appears', [dice('fire', 5 + upcast, 8)], { ...save('dex'), ...once('appears') }),
    stage('burn', '进入火墙或在灼热侧结束回合', 'Enter the wall or end a turn on the hot side', [dice('fire', 5 + upcast, 8)]),
  ],
  'animate-objects': () => [
    stage('tiny', '微型物件命中', 'Tiny animated object hits', [dice(physical, 1, 4, 4)], hit),
    stage('small', '小型物件命中', 'Small animated object hits', [dice(physical, 1, 8, 2)], hit),
    stage('medium', '中型物件命中', 'Medium animated object hits', [dice(physical, 2, 6, 1)], hit),
    stage('large', '大型物件命中', 'Large animated object hits', [dice(physical, 2, 10, 2)], hit),
    stage('huge', '巨型物件命中', 'Huge animated object hits', [dice(physical, 2, 12, 4)], hit),
  ],
  'banishing-smite': () => [one('首次武器命中', 'First weapon hit', dice('force', 5, 10), { ...hit, ...once('hit') })],
  'arcane-hand': ({ upcast, modifier }) => [
    stage('fist', '紧握之拳攻击命中', 'Clenched Fist hits', [dice('force', 4 + 2 * upcast, 8)], hit),
    stage('grip', '擒抱之手挤压擒抱目标', 'Grasping Hand crushes a grappled target', [dice('bludgeoning', 2 + 2 * upcast, 6, modifier)]),
  ],
  cloudkill: ({ upcast }) => [one('进入死云或在其中开始回合', 'Enter the cloud or start a turn there', dice('poison', 5 + upcast, 8), save('con'))],
  'contact-other-plane': () => [one('施法者智力豁免失败', 'Caster fails the Intelligence save', dice('psychic', 6, 6), { ...save('int', 'none'), ...once('failure'), self: true })],
  dawn: () => [one('光柱出现或目标在其中结束回合', 'Cylinder appears or a target ends its turn there', dice('radiant', 4, 10), save('con'))],
  'destructive-wave': () => [stage('wave', '湮灭波命中范围内的选定目标', 'Destructive Wave affects chosen creatures', [dice('thunder', 5, 6), dice(radiantOrNecrotic, 5, 6)], { ...save('con'), ...once('wave') })],
  dream: () => [one('噩梦豁免失败的目标醒来', 'Target wakes after failing the nightmare save', dice('psychic', 3, 6), once('nightmare'))],
  enervation: ({ upcast }) => [
    stage('passed', '初次豁免成功 · 法术结束', 'Initial save passes · spell ends', [dice('necrotic', 2 + upcast, 8)], { ...once('initial'), exclusive: 'failed', save: { ability: 'dex', success: 'full', outcome: 'passed' } }),
    stage('failed', '初次豁免失败 · 全伤', 'Initial save fails · full damage', [dice('necrotic', 4 + upcast, 8)], { ...once('initial'), exclusive: 'passed', save: { ability: 'dex', success: 'full', outcome: 'failed' } }),
    stage('sustain', '用动作对连接目标再次汲能', 'Use an action to drain the linked target again', [dice('necrotic', 4 + upcast, 8)], { exclusive: 'passed', after: 'failed' }),
  ],
  'flame-strike': ({ upcast }) => (upcast ? ['fire', 'radiant'] as const : ['fire'] as const).map(type => stage(type, upcast ? (type === 'fire' ? '焰击 · 升环增强火焰' : '焰击 · 升环增强光耀') : '焰击术爆发', upcast ? `Flame Strike · upcast ${type}` : 'Flame Strike erupts', [dice('fire', 4 + (type === 'fire' ? upcast : 0), 6), dice('radiant', 4 + (type === 'radiant' ? upcast : 0), 6)], { ...save('dex'), ...once('strike') })),
  geas: () => [one('受指使者当日首次违抗指令', 'Charmed target first disobeys the command today', dice('psychic', 5, 10))],
  'holy-weapon': () => [
    stage('hit', '神圣武器命中附伤', 'Holy Weapon hit bonus', [dice('radiant', 2, 8)], hit),
    stage('burst', '解除法术时引发光耀爆发', 'Radiant burst when dismissing the spell', [dice('radiant', 4, 8)], { ...save('con'), ...once('burst') }),
  ],
  immolation: () => [
    stage('initial', '最初燃焰', 'Initial flames', [dice('fire', 8, 6)], { save: { ability: 'dex', success: 'half', timing: 'first' }, ...once('initial') }),
    stage('burn', '后续回合结束时燃烧', 'Burn at the end of a later turn', [dice('fire', 4, 6)], { save: { ability: 'dex', success: 'none', timing: 'later' }, after: 'initial', requiresSave: { ability: 'dex', outcome: 'failed' } }),
  ],
  'insect-plague': ({ upcast }) => [one('虫群出现、进入或在其中结束回合', 'Swarm appears, entered, or turn ends there', dice('piercing', 4 + upcast, 10), save('con'))],
  maelstrom: () => [one('在大漩涡内开始回合', 'Start a turn in the maelstrom', dice('bludgeoning', 6, 6), save('str', 'none'))],
  'negative-energy-flood': () => [
    stage('living', '非亡灵受到暗蚀洪流', 'Non-undead receives the flood', [dice('necrotic', 5, 12)], { ...save('con'), ...once('flood') }),
    stage('undead', '亡灵获得临时生命值', 'Undead gains temporary hit points', [reduced(dice('necrotic', 5, 12))], { ...once('flood'), result: 'temporary-hp' }),
  ],
  'steel-wind-strike': () => [one('钢风斩近战法术攻击命中', 'Steel Wind Strike melee spell attack hits', dice('force', 6, 10), { ...hit, ...limited('targets', 5) })],
  'transmute-rock': () => [one('天花板变泥并坠落', 'Ceiling becomes mud and falls', dice('bludgeoning', 4, 8), { ...save('dex', 'half', 'ceiling'), ...once('ceiling') })],
  'wall-of-light': ({ upcast }) => [
    stage('appears', '光墙出现时在范围内', 'Creature in the wall when it appears', [dice('radiant', 4 + upcast, 8)], { ...save('con'), ...once('appears') }),
    stage('inside', '在光墙内结束回合', 'End turn within the wall', [dice('radiant', 4 + upcast, 8)]),
    stage('beam', '从墙上发出的射线命中', 'Beam from the wall hits', [dice('radiant', 4 + upcast, 8)], hit),
  ],
  'wrath-of-nature': () => [
    stage('trees', '树枝抽打附近敌人', 'Trees lash nearby enemies', [dice('slashing', 4, 6)], save('dex', 'none', 'trees')),
    stage('rock', '飞石远程法术攻击命中', 'Rock ranged spell attack hits', [dice('bludgeoning', 3, 8)], hit),
  ],
  'blade-barrier': () => [one('进入剑刃护壁或在其中开始回合', 'Enter the blade wall or start a turn there', dice('slashing', 6, 10), save('dex'))],
  'bones-of-the-earth': () => [one('石柱将生物挤压在障碍物上', 'Pillar pins a creature against an obstruction', dice('bludgeoning', 6, 6))],
  'create-homunculus': () => [one('施法时割伤自身', 'Cut yourself during casting', dice('piercing', 2, 4), { ...once('cut'), self: true, note: ['这次自身伤害无法减免。', 'This self damage cannot be reduced.'] })],
  forbiddance: () => [one('符合条件且未说口令的生物触发禁制', 'Eligible creature triggers ward without the password', dice(radiantOrNecrotic, 5, 10), sameType('ward'))],
  'investiture-of-flame': () => [
    stage('aura', '接近或在火焰赋权的 5 尺内结束回合', 'Approach or end a turn within 5 ft', [dice('fire', 1, 10)]),
    stage('line', '用动作喷出火线', 'Use an action to project a line of fire', [dice('fire', 4, 8)], save('dex')),
  ],
  'investiture-of-ice': () => [one('用动作喷出寒冰锥', 'Use an action to project a cone of ice', dice('cold', 4, 6), save('con'))],
  'investiture-of-wind': () => [one('用动作制造局部旋风', 'Use an action to create a localized whirlwind', dice('bludgeoning', 2, 10), save('con'))],
  'mental-prison': () => [
    stage('initial', '最初伤害 · 豁免结果不改变骰组', 'Initial damage · regardless of saving throw', [dice('psychic', 5, 10)], { ...once('initial'), save: { ability: 'int', success: 'full' } }),
    stage('break', '失败目标穿越幻象边界', 'Failed target crosses the illusory boundary', [dice('psychic', 10, 10)], { ...once('break'), after: 'initial', requiresSave: { ability: 'int', outcome: 'failed' } }),
  ],
  sunbeam: () => [one('发出一道阳炎射线', 'Project a beam of brilliant light', dice('radiant', 6, 8), save('con'))],
  'tenser-transformation': () => [one('变形期间武器命中附伤', 'Weapon hit during the transformation', dice('force', 2, 12), hit)],
  'wall-of-ice': ({ upcast }) => [
    stage('appears', '冰墙出现时穿过生物空间', 'The wall cuts through a creature’s space', [dice('cold', 10 + 2 * upcast, 6)], { ...save('dex', 'half', 'appears'), ...once('appears') }),
    stage('mist', '穿过冰墙破口的寒气', 'Move through frigid air at a breach', [dice('cold', 5 + upcast, 6)], save('con', 'half', 'mist')),
  ],
  'wall-of-thorns': ({ upcast }) => [
    stage('appears', '棘墙出现时在范围内 · 穿刺', 'Creature in the wall when it appears · piercing', [dice('piercing', 7 + upcast, 8)], { ...save('dex'), ...once('appears') }),
    stage('move', '进入或在棘墙中结束回合 · 挥砍', 'Enter or end a turn in the wall · slashing', [dice('slashing', 7 + upcast, 8)], save('dex')),
  ],
  'crown-of-stars': ({ upcast }) => [one('发射一颗星尘并命中', 'A launched mote hits', dice('radiant', 4, 12), { ...hit, ...limited('motes', 7 + 2 * upcast) })],
  'delayed-blast-fireball': ({ upcast }) => [one('火珠引爆', 'Bead detonates', { ...dice('fire', 12 + upcast, 6), countPerUnit: 1 }, { ...save('dex'), ...once('detonation'), ...amount('已累计增骰的回合数', 'Turns that added a die', 0, 10) })],
  'draconic-transformation': () => [one('施放时或后续附赠动作喷吐力场', 'Exhale at casting or with a later bonus action', dice('force', 6, 8), save('dex'))],
  etherealness: () => [one('回到原位面时被挤离占用空间', 'Shunted out of occupied space on return', { ...dice('force', 0, 6), bonusPerUnit: 2 }, { ...amount('被挤离的尺数', 'Feet shunted', 1, 10000), ...once('shunted', true) })],
  'arcane-sword': () => [one('魔邓肯之剑近战法术攻击命中', 'Arcane Sword melee spell attack hits', dice('force', 3, 10), hit)],
  'prismatic-spray': () => prismaticTypes.map((type, index) => stage(type, `${prismaticColors[index][0]}命中`, `${prismaticColors[index][1]} ray`, [dice(type, 10, 6)], save('dex', 'half', 'rays'))),
  symbol: () => [one('死亡徽记生效', 'Death symbol is triggered', dice('necrotic', 10, 10), save('con', 'half', 'death'))],
  teleport: () => [one('传送结果为意外事故', 'Teleport result is a mishap', dice('force', 3, 10))],
  whirlwind: () => [one('生物与旋风首次接触', 'Creature first contacts the whirlwind on a turn', dice('bludgeoning', 10, 6), save('dex', 'half', 'contact'))],
  earthquake: () => [
    stage('structure', '建筑受到地震冲击', 'Structure is hit by the quake', [dice('bludgeoning', 0, 6, 50)]),
    stage('collapse', '建筑倒塌波及生物', 'Structure collapses near a creature', [dice('bludgeoning', 5, 6)], save('dex', 'half', 'collapse')),
    stage('fall', '跌入地缝并着地', 'Fall into a fissure and land', [{ ...dice('bludgeoning', 0, 6), countPerUnit: 1 }], amount('跌落的 10 尺段数（上限 20）', '10-ft fall increments (max 20)', 1, 20)),
  ],
  feeblemind: () => [one('弱智术施放时直接造成伤害', 'Feeblemind deals damage at casting', dice('psychic', 4, 6), once('initial'))],
  'illusory-dragon': () => [one('幻影巨龙吐息 · 选择原伤害类型', 'Illusory Dragon breath · choose the original type', dice(['acid', 'cold', 'fire', 'lightning', 'necrotic', 'poison'], 7, 6), { ...save('int', 'half', 'breath'), ...sameType('breath') })],
  'incendiary-cloud': () => [one('焚云出现、进入或在其中结束回合', 'Cloud appears, entered, or turn ends there', dice('fire', 10, 8), save('dex'))],
  'maddening-darkness': () => [one('生物在疯狂之暗内开始回合', 'Creature starts a turn in the darkness', dice('psychic', 8, 6), save('wis'))],
  tsunami: () => [
    stage('appears', '海啸出现时在范围内', 'Creature in the wall when it appears', [dice('bludgeoning', 6, 10)], { ...save('str'), ...once('appears') }),
    stage('moving', '海啸推进时卷入目标', 'Creature caught in the moving wall', [{ ...dice('bludgeoning', 5, 10), countPerUnit: -1 }], { ...save('str', 'none'), ...amount('推进后已额外衰减的骰数', 'Further dice lost after the first advance', 0, 4) }),
  ],
  'blade-of-disaster': () => [one('灾厄之刃命中（18–20 暴击）', 'Blade of Disaster hits (critical on 18–20)', dice('force', 4, 12), { critical: 3 })],
  'ravenous-void': () => [stage('void-contact', '在虚空球体内开始回合，或本回合首次进入', 'Start a turn in the sphere or enter it for the first time this turn', [dice('force', 5, 10)], {
    concentration: true,
    note: [
      '仅在目标接触 20 尺半径的球体时结算；范围内抵抗拉拽的力量豁免单独记录。目标在离开球体前受束缚，空中的目标悬停。生物可花费动作，对自身或触及的目标进行力量检定（使用本次施法 DC）以解除束缚。伤害令目标降到 0 生命时，目标及其非魔法装备解体。',
      'Resolve this when the creature contacts the 20-ft-radius sphere. Resolve the Strength save against the pull separately. The creature is restrained until it leaves; an airborne creature hovers. As an action a creature can make a Strength check against the spell DC to free itself or a creature within reach. A creature reduced to 0 HP and its nonmagical gear disintegrate.',
    ],
  })],
  'prismatic-wall': () => prismaticTypes.map((type, index) => stage(type, `穿过${prismaticColors[index][0]}层`, `Pass through ${prismaticColors[index][1]} layer`, [dice(type, 10, 6)], save('dex', 'half', type))),
  'storm-of-vengeance': () => [
    stage('round-1', '第 1 轮 · 雷鸣', 'Round 1 · thunder', [dice('thunder', 2, 6)], { ...save('con', 'none', 'round-1'), ...once('first') }),
    stage('round-2', '第 2 轮 · 酸雨', 'Round 2 · acid rain', [dice('acid', 1, 6)], once('second')),
    stage('round-3', '第 3 轮 · 一束闪电击中目标', 'Round 3 · a lightning bolt hits a chosen target', [dice('lightning', 10, 6)], { ...save('dex', 'half', 'round-3'), ...limited('bolts', 6) }),
    stage('round-4', '第 4 轮 · 冰雹', 'Round 4 · hail', [dice('bludgeoning', 2, 6)], once('fourth')),
    stage('round-5-10', '第 5–10 轮 · 冻雨', 'Rounds 5–10 · freezing rain', [dice('cold', 1, 6)], limited('freezing-rain', 6)),
  ],
  weird: () => [one('受惊惧目标回合结束时进行后续豁免', 'Frightened target makes its end-of-turn save', dice('psychic', 4, 10), save('wis', 'none'))],
  wish: () => [one('处于祈愿代价期间又施放有环法术', 'Cast a leveled spell while under Wish stress', { ...dice('necrotic', 0, 10), countPerUnit: 1 }, { ...amount('后续法术的实际环级', 'Actual level of the later spell', 1, 9), self: true, exclusive: 'preset', note: ['用祈愿复制法术时不触发这种代价。此伤害无法减免。', 'Duplicating a spell does not impose this stress. This damage cannot be reduced.'] })],
};

export function spellDamageStages(cast: SpellCastRecord, characterLevel: number, modifier: number, saves?: SpellSaveSession): SpellDamageStage[] {
  if (cast.dimensionDoor) return [];
  if (cast.glyphRuneType) return [one('爆炸符文 · 掷共用伤害', 'Explosive runes · roll shared damage', dice(cast.glyphRuneType, 5 + cast.castLevel - cast.baseLevel, 8), {...save('dex'), ...once('runes')})];
  const tier = characterLevel >= 17 ? 4 : characterLevel >= 11 ? 3 : characterLevel >= 5 ? 2 : 1;
  const phases = cast.symbol ? [] : stagedDamage[cast.spellId]?.({ tier, modifier, slot: cast.castLevel, upcast: Math.max(0, cast.castLevel - cast.baseLevel) }) ?? [];
  if (cast.spellId === 'reality-break' && saves) {
    for (const [index, target] of saves.targets.entries()) {
      const turn = target.realityBreak;
      if (!turn || turn.damageId || turn.damageApplied) continue;
      const outcome = realityBreakOutcome(turn.face);
      const rift = outcome.id === 'rift';
      if (rift && !target.saves.some(row => row.id === turn.riftSaveId && row.result !== 'immune' && !row.applied)) continue;
      if (outcome.id === 'wormhole' && !turn.destination) continue;
      const id = `break-${index + 1}-${turn.number}`;
      phases.push(stage(id, `${outcome.label[0]} · ${target.name}`, `${outcome.label[1]} · ${target.name}`, [dice(outcome.type, outcome.count, 12)], {
        ...once(id, true), ...(rift ? save('dex', 'half', 'break-rift') : {}),
        realityBreak: {index, target: target.name, saveId: turn.riftSaveId}, note: outcome.effect,
      }));
    }
  }
  if (cast.symbol?.effect === 'death' && saves) {
    for (const [index, target] of saves.targets.entries()) {
      const latest = target.saves.at(-1);
      if (!latest?.symbolEvent || latest.result === 'immune' || latest.applied || latest.damage) continue;
      const part = dice('necrotic', 10, 10);
      if (latest.symbolEvent === 'activation') {
        if (!phases.some(phase => phase.symbol?.event === 'activation')) phases.push(stage('death-activation', '死亡徽记 · 初次触发伤害', 'Death Symbol · activation damage', [part], {
          ...save('con', 'half', 'death'), ...once('death-activation'), symbol: {event: 'activation'},
        }));
      } else {
        const id = `death-${index + 1}-${latest.number}`;
        phases.push(stage(id, `死亡徽记 · ${target.name}`, `Death Symbol · ${target.name}`, [part], {
          ...save('con', 'half', 'death'), ...once(id), symbol: {event: latest.symbolEvent, target: target.name, saveId: latest.id},
        }));
      }
    }
  }
  if (cast.prismaticSpray) phases.forEach(phase => { phase.requiresRayRoll = true; });
  if (cast.spellId === 'prismatic-spray' && saves) {
    for (const [index, target] of saves.targets.entries()) {
      const latest = target.saves.at(-1);
      if (!latest?.prismatic || latest.applied || latest.damage) continue;
      const rays = latest.prismatic.colors.map(face => prismaticRays[face - 1]).filter(ray => ray.damage !== null);
      if (!rays.length) continue;
      const zh = rays.map(ray => ray.label[0]).join('＋');
      const en = rays.map(ray => ray.label[1]).join(' + ');
      phases.push(stage(prismaticRayStageId(index), `光束伤害 · ${zh} · ${target.name}`, `Ray damage · ${en} · ${target.name}`,
        rays.map(ray => dice(ray.damage, 10, 6)), {
          ...save('dex', 'half', 'rays'), ...once(prismaticRayStageId(index), true),
          prismatic: {target: target.name, saveId: latest.id},
          note: ['每束分别掷 10d6，豁免成功时分别减半，再按各束伤害类型处理减免。', 'Roll 10d6 per ray. Halve each ray separately on a successful save, then apply its damage modifiers.'],
        }));
    }
  }
  if (cast.spellId === 'wish' && cast.preset?.parts.length) phases.unshift(stage('preset', '复制法术 · 掷预设效果', 'Duplicate a spell · roll preset effects', [dice('force', 0, 6)], { onlyPreset: true, exclusive: 'damage', ...once('preset') }));
  return phases;
}

export function boundSpellDamageStageTarget(stage: SpellDamageStage) {
  return stage.prismatic?.target ?? stage.realityBreak?.target ?? (stage.symbol?.event === 'activation' ? '' : stage.symbol?.target);
}

export function availableSpellDamageStages(session: SpellRollSession, stages: SpellDamageStage[], index: number, target: string) {
  const entries = session.instances.filter((_, i) => i !== index);
  const normalized = target.trim().toLowerCase();
  if (session.cast.glyphRuneType && normalized) return [];
  return stages.filter(stage => {
    const bound = boundSpellDamageStageTarget(stage);
    if (bound !== undefined && bound.toLowerCase() !== normalized) return false;
    const sameTarget = (entry: typeof entries[number]) => !normalized || !entry.damage?.stage?.target || entry.damage.stage.target.toLowerCase() === normalized;
    if (stage.exclusive && entries.some(entry => entry.damage?.stage?.id === stage.exclusive && sameTarget(entry))) return false;
    if (stage.after && !entries.some(entry => (entry.damage?.stage?.id === stage.after || entry.damage?.manual) && sameTarget(entry))) return false;
    if (stage.chaos) {
      const latest = entries.filter(entry => entry.damage?.stage?.id === stage.id).at(-1)?.damage;
      const dice = latest?.parts[0].dice;
      if (dice && (latest?.parts[0].maximized || dice[0]?.value !== dice[1]?.value)) return false;
    }
    if (!stage.limit) return true;
    const { group, count, perTarget } = stage.limit;
    const byTarget = perTarget || !!session.cast.twinTargets;
    return entries.filter(entry => entry.damage?.stage?.group === group && (!byTarget || entry.target.trim().toLowerCase() === normalized)).length < count;
  });
}

export function canTriggerSpellDamage(session: SpellRollSession, combat: CombatState, stage: SpellDamageStage) {
  return !stage.concentration || isSpellAreaActive(session, combat);
}

function stageSaveTarget(session: SpellSaveSession, target: string) {
  const named = target.trim().toLowerCase();
  return session.targets.find(entry => entry.name.toLowerCase() === named) ?? (!named && session.targets.length === 1 ? session.targets[0] : undefined);
}

export function spellStageSaveBinding(stage: SpellDamageStage, session: SpellSaveSession | undefined, target: string) {
  if (stage.prismatic) return stage.prismatic.saveId;
  if (stage.symbol) return stage.symbol.event === 'activation' ? undefined : stage.symbol.saveId;
  if (stage.realityBreak) return stage.realityBreak.saveId;
  if (!session || !stage.save?.trigger || !target) return undefined;
  const last = stageSaveTarget(session, target)?.saves.at(-1);
  return last?.trigger === stage.save.trigger && !last.applied ? last.id : undefined;
}

export function spellStageMatchesRecordedSave(stage: SpellDamageStage, session: SpellSaveSession | undefined, target: string) {
  if (stage.requiresRayRoll) return false;
  if (stage.symbol) return !!session;
  if (!session) return true;
  const saveTarget = stageSaveTarget(session, target);
  if (session.cast.spellId === 'prismatic-spray' && stage.save?.trigger === 'rays') {
    const recorded = saveTarget?.saves.find(save => save.prismatic);
    if (stage.prismatic) return !!recorded && !recorded.damage && !recorded.applied && recorded.id === stage.prismatic.saveId;
    // Legacy receipts can still settle the known older roll. New saves determine
    // the ray colors themselves and are the only source for their damage stages.
    if (!saveTarget?.saves.some(save => save.ability === 'dex' && !save.prismatic && save.result !== 'immune' && !save.applied)) return false;
  }
  if (stage.save?.trigger) {
    const phase = spellSaveTriggers(session.cast.spellId).find(phase => phase.id === stage.save?.trigger);
    if (phase?.variant && session.triggerVariant && phase.variant !== session.triggerVariant) return false;
    const latest = saveTarget?.saves.at(-1);
    if (latest?.trigger && (latest.applied || latest.trigger !== stage.save.trigger ||
      latest.result === 'immune' || (latest.result === 'passed' && stage.save.success === 'none'))) return false;
  }
  const requirement = stage.requiresSave ?? stage.save;
  if (!requirement?.outcome) return true;
  const verdict = saveTarget?.saves.find(entry => entry.ability === requirement.ability)?.result;
  return !verdict || verdict === requirement.outcome;
}

export function lockedStageType(session: SpellRollSession, stage: SpellDamageStage) {
  return stage.typeGroup ? session.instances.find(entry => entry.damage?.stage?.typeGroup === stage.typeGroup)?.damage?.stage?.choice : undefined;
}

export function spellStagePartType(part: Part, choice: DamageType | undefined, cast: SpellCastRecord): DamageType | undefined {
  const selected = typeof part.type === 'string' ? part.type : choice && part.type.includes(choice) ? choice : undefined;
  const conversion = cast.damageConversion;
  return selected && conversion?.from === selected ? conversion.to : selected;
}

export function spellStageParts(stage: SpellDamageStage, cast: SpellCastRecord, choice?: DamageType, units = 0) {
  return stage.parts.map((part, index) => ({
    id: index ? `spell-base:${index}` : 'spell-base',
    type: spellStagePartType(part, choice, cast),
    count: part.count + (part.countPerUnit ?? 0) * units,
    sides: part.sides,
    bonus: part.bonus + (part.bonusPerUnit ?? 0) * units,
    divisor: part.divisor,
    repeat: part.repeat,
  }));
}

export function spellDamagePartTotal(part: { bonus: number; dice: readonly { value: number }[]; divisor?: number; repeat?: number }, multiplier = 1) {
  const total = part.dice.reduce((sum, die) => sum + die.value, part.bonus);
  return Math.floor(Math.max(0, total) / (part.divisor ?? 1)) * (part.repeat ?? 1) * multiplier;
}
