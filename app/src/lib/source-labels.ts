export const RULE_SOURCE_LABELS: Record<string, string> = {
  phb2014: '玩家手册 2014',
  srd2014: 'SRD 5.1',
  xgte2017: '珊娜萨的万事指南',
  tcoe2020: '塔莎的万事坩埚',
  mtof2018: '魔邓肯的众敌卷册',
  vgm2016: '瓦罗的怪物指南',
  motm2022: '多元宇宙的怪物',
  ftod2021: '费资本的巨龙宝库',
  scc2021: '斯翠海文：混沌课程',
  gotg2023: '毕格比巨献：巨人之荣耀',
  scag2015: '剑湾冒险者指南',
  egw2020: 'Wildemount 探索者指南',
  dmg2014: '城主指南 2014',
}

export const RULE_SOURCE_LABELS_EN: Record<string, string> = {
  phb2014: 'Player’s Handbook 2014',
  srd2014: 'SRD 5.1',
  xgte2017: "Xanathar's Guide to Everything",
  tcoe2020: "Tasha's Cauldron of Everything",
  mtof2018: "Mordenkainen's Tome of Foes",
  vgm2016: "Volo's Guide to Monsters",
  motm2022: "Mordenkainen Presents: Monsters of the Multiverse",
  ftod2021: "Fizban's Treasury of Dragons",
  gotg2023: "Bigby Presents: Glory of the Giants",
  scag2015: 'Sword Coast Adventurer’s Guide',
  egw2020: 'Explorer’s Guide to Wildemount',
  scc2021: 'Strixhaven: A Curriculum of Chaos',
  dmg2014: 'Dungeon Master’s Guide 2014',
}

export const DEFAULT_EXPANSION_RULE_SOURCES = [
  'xgte2017',
  'tcoe2020',
  'mtof2018',
  'vgm2016',
  'motm2022',
  'ftod2021',
  'gotg2023',
] as const

export const EXPANSION_RULE_SOURCES = [
  ...DEFAULT_EXPANSION_RULE_SOURCES,
  'scag2015',
  'egw2020',
  'scc2021',
  'dmg2014',
] as const

export type ExpansionRuleSource = typeof EXPANSION_RULE_SOURCES[number]

const EXPANSION_RULE_SOURCE_SET = new Set<string>(EXPANSION_RULE_SOURCES)

export function isExpansionRuleSource(
  source: string | null | undefined,
): boolean {
  return Boolean(source && EXPANSION_RULE_SOURCE_SET.has(source))
}

export function ruleSourceLabel(source: string | null | undefined): string {
  if (!source) return '未知来源'
  return RULE_SOURCE_LABELS[source] ?? source
}
