import type { RuleReferenceDetail } from '../../shared/rule-reference.js';
import { damageLabels } from '../../shared/combat-rolls.js';
import { parseFeatureDescription } from './feature-description.js';
import { localizeSpellCastingTime, localizeSpellComponents, localizeSpellDuration, localizeSpellRange } from './spell-presentation.js';

type Fact = { label: string; value: string };
type MonsterUsage =
  | { type: 'per day'; times: number }
  | { type: 'recharge on roll'; dice: string; min_value: number }
  | { type: 'recharge after rest'; rest_types: string[] };
type MonsterEntry = { name: string; desc: string; usage?: MonsterUsage };
interface MonsterStatBlock {
  armor_class?: { value: number }[];
  hit_points?: number;
  hit_points_roll?: string;
  speed?: Record<string, string | boolean>;
  strength?: number;
  dexterity?: number;
  constitution?: number;
  intelligence?: number;
  wisdom?: number;
  charisma?: number;
  xp?: number;
  proficiency_bonus?: number;
  alignment?: string;
  languages?: string;
  senses?: Record<string, string | number>;
  proficiencies?: { value: number; proficiency: { name: string } }[];
  damage_resistances?: string[];
  damage_vulnerabilities?: string[];
  damage_immunities?: string[];
  condition_immunities?: { name: string }[];
  special_abilities?: MonsterEntry[];
  actions?: MonsterEntry[];
  bonus_actions?: MonsterEntry[];
  reactions?: MonsterEntry[];
  legendary_actions?: MonsterEntry[];
}

const monsterSizes: Record<string, string> = {
  Tiny: '微型', Small: '小型', Medium: '中型', Large: '大型', Huge: '巨型', Gargantuan: '超巨型',
};
const creatureTypes: Record<string, string> = {
  aberration: '异怪', beast: '野兽', celestial: '天界生物', construct: '构装生物', dragon: '龙类',
  elemental: '元素生物', fey: '精类', fiend: '邪魔', giant: '巨人', humanoid: '类人生物',
  monstrosity: '怪兽', ooze: '泥怪', plant: '植物', undead: '不死生物',
};
const monsterTerms: Record<string, string> = {
  walk: '步行', burrow: '掘穴', climb: '攀爬', fly: '飞行', swim: '游泳', hover: '悬停',
  darkvision: '黑暗视觉', blindsight: '盲视', tremorsense: '颤动感知', truesight: '真实视觉', passive_perception: '被动察觉',
};
const fractionalCr = new Map([[0.125, '1/8'], [0.25, '1/4'], [0.5, '1/2']]);

export const formatRuleChallenge = (cr: number) => `CR ${fractionalCr.get(cr) ?? String(cr)}`;

const facts = (pairs: [string, string | number | null | undefined][]): Fact[] => pairs.flatMap(([label, value]) =>
  value == null || value === '' || value === '-' ? [] : [{ label, value: String(value) }]);

function readMonsterStats(text: string | null | undefined): MonsterStatBlock | undefined {
  if (!text) return undefined;
  try {
    const stats: unknown = JSON.parse(text);
    if (stats && typeof stats === 'object' && !Array.isArray(stats)) return stats as MonsterStatBlock;
  } catch {
    return undefined;
  }
}

function monsterUsageLabel(usage: MonsterUsage | undefined, zh: boolean): string {
  switch (usage?.type) {
    case 'per day':
      return zh ? `（${usage.times} 次/日）` : ` (${usage.times}/Day)`;
    case 'recharge on roll': {
      const sides = Number(usage.dice.match(/^1d(\d+)$/)?.[1]);
      const range = sides > usage.min_value ? `${usage.min_value}–${sides}` : String(usage.min_value);
      return zh ? `（充能 ${range}）` : ` (Recharge ${range})`;
    }
    case 'recharge after rest': {
      const rests = usage.rest_types.map(rest => zh ? (rest === 'short' ? '短休' : '长休') : `${rest} rest`);
      return zh ? `（${rests.join('或')}后恢复）` : ` (Recharges after a ${rests.join(' or ')})`;
    }
    default:
      return '';
  }
}

function monsterPresentation(rule: RuleReferenceDetail, zh: boolean) {
  const stats = (zh ? readMonsterStats(rule.stat_block_zh_json) : undefined) ?? readMonsterStats(rule.stat_block_json) ?? {};
  const l = (cn: string, en: string) => zh ? cn : en;
  const measure = (values: Record<string, string | number | boolean> = {}) => Object.entries(values)
    .filter(([, value]) => value !== false && value !== '')
    .map(([mode, value]) => {
      const label = zh ? monsterTerms[mode] ?? mode : mode.replaceAll('_', ' ');
      return value === true ? label : `${label} ${zh ? String(value).replace(/\bft\.?/g, '尺') : value}`;
    }).join(' · ');
  const sections: [string, MonsterEntry[] | undefined][] = [
    [l('特性', 'Traits'), stats.special_abilities],
    [l('动作', 'Actions'), stats.actions],
    [l('附赠动作', 'Bonus actions'), stats.bonus_actions],
    [l('反应', 'Reactions'), stats.reactions],
    [l('传奇动作', 'Legendary actions'), stats.legendary_actions],
  ];
  const attributes = [stats.strength, stats.dexterity, stats.constitution, stats.intelligence, stats.wisdom, stats.charisma];
  return {
    kind: 'monster' as const,
    summary: [
      [zh ? monsterSizes[rule.size ?? ''] ?? rule.size : rule.size,
        zh ? creatureTypes[rule.creature_type ?? ''] ?? rule.creature_type : rule.creature_type,
        stats.alignment, rule.cr == null ? null : formatRuleChallenge(rule.cr)].filter(Boolean).join(' · '),
      [stats.armor_class?.[0] && `AC ${stats.armor_class[0].value}`,
        stats.hit_points == null ? null : `HP ${stats.hit_points}${stats.hit_points_roll ? ` (${stats.hit_points_roll})` : ''}`].filter(Boolean).join(' · '),
      measure(stats.speed),
      attributes.flatMap((value, index) => value == null ? [] : [`${['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'][index]} ${value}`]).join(' · '),
    ].filter(Boolean),
    facts: facts([
      [l('感官', 'Senses'), measure(stats.senses)],
      [l('语言', 'Languages'), stats.languages],
      [l('经验值', 'Experience'), stats.xp == null ? null : `${stats.xp} XP`],
      [l('熟练加值', 'Proficiency bonus'), stats.proficiency_bonus == null ? null : `+${stats.proficiency_bonus}`],
      [l('熟练项', 'Proficiencies'), stats.proficiencies?.map(({ value, proficiency }) => `${proficiency.name} ${value >= 0 ? '+' : ''}${value}`).join(' · ')],
      [l('伤害易伤', 'Damage vulnerabilities'), stats.damage_vulnerabilities?.join(' · ')],
      [l('伤害抗性', 'Damage resistances'), stats.damage_resistances?.join(' · ')],
      [l('伤害免疫', 'Damage immunities'), stats.damage_immunities?.join(' · ')],
      [l('状态免疫', 'Condition immunities'), stats.condition_immunities?.map(condition => condition.name).join(' · ')],
    ]),
    sections: sections.flatMap(([label, entries]) => entries?.length ? [{
      label,
      entries: entries.map(({ name, desc, usage }) => ({ name: name + monsterUsageLabel(usage, zh), desc })),
    }] : []),
  };
}

export function ruleReferencePresentation(rule: RuleReferenceDetail, locale: 'zh' | 'en') {
  const zh = locale === 'zh';
  if (rule.kind === 'monster') return monsterPresentation(rule, zh);
  const l = (cn: string, en: string) => zh ? cn : en;
  const description = zh ? rule.description_zh || rule.description_en : rule.description_en || rule.description_zh;
  const higherLevels = zh ? rule.higher_level_zh || rule.higher_level_en : rule.higher_level_en || rule.higher_level_zh;
  const embeddedUpcast = rule.kind === 'spell' ? description?.match(/(?:^|\s)升环施法[。:：]\s*(\S[\s\S]*)$/) : undefined;
  const effect = embeddedUpcast ? description?.slice(0, embeddedUpcast.index).trim() : description;
  // Imported entries can append the heading of the next spell after the upcast text.
  const upcast = rule.kind === 'spell' ? (embeddedUpcast?.[1] || higherLevels)?.replace(/^升环施法[。:：]\s*/, '')
    .replace(/(?<=[。！？）])\s+[\p{Script=Han}·]+[｜|]\s*$/u, '').trim() : undefined;
  const damageType = rule.damage_type_id && (damageLabels[rule.damage_type_id]?.[zh ? 0 : 1] ?? rule.damage_type_id);
  return {
    kind: 'rule' as const,
    facts: facts(rule.kind === 'spell' ? [
      [l('施法时间', 'Casting time'), localizeSpellCastingTime(rule.casting_time, locale)],
      [l('射程', 'Range'), localizeSpellRange(rule.range, locale)],
      [l('成分', 'Components'), localizeSpellComponents(rule.components, locale)],
      [l('持续时间', 'Duration'), localizeSpellDuration(rule.duration, locale)],
    ] : rule.kind === 'equipment' ? [
      [l('护甲等级', 'Armor Class'), rule.armor_class],
      [l('伤害', 'Damage'), [rule.damage_dice, damageType].filter(Boolean).join(' · ')],
      [l('重量', 'Weight'), rule.weight != null ? `${rule.weight} lb` : null],
      [l('稀有度', 'Rarity'), rule.rarity],
      [l('同调', 'Attunement'), rule.attunement],
      [l('最大充能', 'Maximum charges'), rule.max_charges],
      [l('充能恢复', 'Recharge'), rule.recharge],
    ] : []),
    qualifiers: rule.kind === 'spell' ? [
      rule.concentration === 1 ? l('需专注', 'Concentration') : '',
      rule.ritual === 1 ? l('可仪式施放', 'Ritual') : '',
    ].filter(Boolean) : [],
    material: rule.kind === 'spell' ? rule.material : undefined,
    blocks: effect ? parseFeatureDescription(effect, rule.id, locale) : [],
    upcast,
  };
}
