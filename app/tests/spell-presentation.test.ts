import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from 'sql.js'
import { parseFeatureDescription } from '../src/lib/feature-description.js'
import {
  getSpecialCastingNotices,
  getSpellCastingMethods,
  localizeSpellCastingTime,
  localizeSpellComponents,
  localizeSpellDuration,
  localizeSpellRange,
} from '../src/lib/spell-presentation.js'

assert.deepEqual(
  parseFeatureDescription(
    '规则说明。\n扩展法术列表\n1环\n灾祸术 Bane虚假生命 False Life\n2环\n目盲/耳聋术 Blindness/Deafness魅影之力 phantasmal force',
    'hexblade--expanded-spell-list--lvl1',
    'zh',
  ),
  [
    { kind: 'paragraph', text: '规则说明。' },
    {
      kind: 'table',
      headers: ['法术环位', '法术'],
      rows: [
        ['1环', '灾祸术 Bane、虚假生命 False Life'],
        ['2环', '目盲/耳聋术 Blindness/Deafness、魅影之力 phantasmal force'],
      ],
    },
  ],
)

assert.deepEqual(
  parseFeatureDescription(
    '规则说明。\n1st\n哈达之臂不谐低语\n3rd\n安定心神侦测思想',
    'aberrant-mind--psionic-spells--lvl1',
    'zh',
  ).at(-1),
  {
    kind: 'table',
    headers: ['职业等级', '法术'],
    rows: [['1级', '哈达之臂不谐低语'], ['3级', '安定心神侦测思想']],
  },
)

assert.deepEqual(
  parseFeatureDescription(
    '说明文字。 法术环阶 法术 1 环 妖火 faerie fire，睡眠术 sleep 2 环 安定心神 calm emotions，魅影之力 phantasmal force',
    'archfey--expanded-spell-list--lvl1',
    'zh',
  ),
  [
    { kind: 'paragraph', text: '说明文字。' },
    {
      kind: 'table',
      headers: ['法术环位', '法术'],
      rows: [
        ['1环', '妖火 faerie fire、睡眠术 sleep'],
        ['2环', '安定心神 calm emotions、魅影之力 phantasmal force'],
      ],
    },
  ],
)

assert.equal(
  localizeSpellCastingTime(
    '1 reaction, which you take in response to being damaged by a creature within 60 feet of you that you can see',
    'zh',
  ),
  '1个反应，当你受到60尺内一个你能看见的生物造成的伤害时使用',
)
assert.equal(localizeSpellDuration('Concentration, up to 1 minute', 'zh'), '专注，至多1分钟')
assert.equal(localizeSpellDuration('Concentration, up to 1 hour.', 'zh'), '专注，至多1小时')
assert.equal(localizeSpellRange('Self (15-foot cone)', 'zh'), '自身（15尺锥形）')
assert.equal(localizeSpellComponents('["V", "S", "M"]', 'zh'), '言语、姿势、材料')

assert.deepEqual(
  getSpellCastingMethods({
    spellLevel: 1,
    regularSlots: [2, 0, 0, 0, 0, 0, 0, 0, 0],
    regularSlotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    pactSlotsTotal: 2,
    pactSlotsUsed: 0,
    pactLevel: 1,
    ritual: false,
    canRitualCast: false,
  }),
  [
    { kind: 'regular', remaining: 2, total: 2 },
    { kind: 'pact', remaining: 2, total: 2, slotLevel: 1 },
  ],
  '多职业角色的一环法术应同时标明普通位与契约位',
)

assert.deepEqual(
  getSpellCastingMethods({
    spellLevel: 2,
    regularSlots: [4, 2],
    regularSlotsUsed: [1, 1],
    pactSlotsTotal: 2,
    pactSlotsUsed: 0,
    pactLevel: 1,
    ritual: true,
    canRitualCast: true,
  }),
  [
    { kind: 'regular', remaining: 1, total: 2 },
    { kind: 'ritual' },
  ],
  '契约位环位不足时不得标为可用，仪式施法应作为独立方式显示',
)

assert.deepEqual(
  getSpellCastingMethods({
    spellLevel: 1,
    regularSlots: [4],
    regularSlotsUsed: [0],
    pactSlotsTotal: 2,
    pactSlotsUsed: 0,
    pactLevel: 1,
    ritual: false,
    canRitualCast: false,
    allowSpellSlots: false,
    featureCasting: true,
  }),
  [{ kind: 'feature' }],
  '未声明为职业法术的种族、专长或职业特性法术不得擅自标为可消耗普通位或契约位',
)

assert.deepEqual(
  getSpellCastingMethods({
    spellLevel: 0,
    regularSlots: [2],
    regularSlotsUsed: [0],
    pactSlotsTotal: 2,
    pactSlotsUsed: 0,
    pactLevel: 1,
    ritual: false,
    canRitualCast: false,
  }),
  [{ kind: 'cantrip' }],
)

const notices = getSpecialCastingNotices([
  { feature_id: 'arcane-recovery', name_zh: '奥术回想', name_en: 'Arcane Recovery' },
  { feature_id: 'aberrant-mind--psionic-sorcery--lvl6', name_zh: '灵能术法', name_en: 'Psionic Sorcery' },
  { feature_id: 'divine-smite', name_zh: '至圣斩', name_en: 'Divine Smite' },
  { feature_id: 'aberrant-mind--psionic-spells--lvl1', name_zh: '灵能法术', name_en: 'Psionic Spells' },
  { feature_id: 'tcoe2020--sorcerer-metamagic-seeking-spell', name_zh: '寻踪法术', name_en: 'Seeking Spell' },
  { feature_id: 'spellcasting-sorcerer', name_zh: '施法', name_en: 'Spellcasting' },
], 'zh')
assert.deepEqual(
  new Set(notices.map((notice) => notice.kind)),
  new Set(['slot-recovery', 'alternative-resource', 'slot-powered', 'expanded-list', 'spell-modifier', 'spellcasting']),
)
assert.equal(notices.some((notice) => notice.id === 'spellcasting-sorcerer'), true)

const here = dirname(fileURLToPath(import.meta.url))
const databasePath = process.env.DND5E_DB_PATH
  ? resolve(process.env.DND5E_DB_PATH)
  : resolve(here, '../../data/generated/dnd5e.db')
const SQL = await initSqlJs()
const db = new SQL.Database(readFileSync(databasePath))

function distinctValues(column: 'casting_time' | 'duration' | 'range' | 'components'): string[] {
  const statement = db.prepare(`SELECT DISTINCT ${column} AS value FROM spells WHERE ${column} IS NOT NULL`)
  const values: string[] = []
  try {
    while (statement.step()) values.push(String(statement.getAsObject().value))
  } finally {
    statement.free()
  }
  return values
}

for (const value of distinctValues('casting_time')) {
  const localized = localizeSpellCastingTime(value, 'zh')
  assert.doesNotMatch(localized, /\b(?:action|bonus|reaction|minute|hour)s?\b/i, `施法时间未翻译：${value}`)
}
for (const value of distinctValues('duration')) {
  const localized = localizeSpellDuration(value, 'zh')
  assert.doesNotMatch(localized, /\b(?:concentration|instantaneous|until|dispelled|triggered|special|minute|hour|day|round)s?\b/i, `持续时间未翻译：${value}`)
}
for (const value of distinctValues('range')) {
  const localized = localizeSpellRange(value, 'zh')
  assert.doesNotMatch(localized, /\b(?:self|sight|special|touch|unlimited|feet|foot|mile|radius|cone|cube|line|sphere|hemisphere)s?\b/i, `施法距离未翻译：${value}`)
}
for (const value of distinctValues('components')) {
  const localized = localizeSpellComponents(value, 'zh')
  assert.doesNotMatch(localized, /(?:^|、)[VSM](?:、|$)/, `法术成分未翻译：${value}`)
}

const specialFeatureStatement = db.prepare(`
  SELECT id, name_en, name_zh, description_en, description_zh
  FROM class_features
  WHERE lower(id) LIKE '%psionic-sorcery%'
     OR lower(id) LIKE '%flexible-casting%'
     OR lower(id) LIKE '%expanded-spell-list%'
     OR lower(id) LIKE '%psionic-spells%'
     OR lower(id) LIKE '%clockwork-magic%'
     OR lower(id) LIKE '%oath-spells%'
     OR lower(id) LIKE '%circle-spells%'
     OR lower(id) LIKE '%domain-spells%'
     OR lower(id) LIKE '%metamagic-%'
     OR lower(description_en) LIKE '%without expending a spell slot%'
     OR lower(description_en) LIKE '%expend a spell slot%'
     OR lower(description_en) LIKE '%expend one spell slot%'
     OR lower(description_en) LIKE '%regain one expended spell slot%'
     OR lower(description_en) LIKE '%regain expended spell slots%'
`)
const unclassifiedFeatures: string[] = []
try {
  while (specialFeatureStatement.step()) {
    const row = specialFeatureStatement.getAsObject() as {
      id: string
      name_en: string
      name_zh: string | null
      description_en: string | null
      description_zh: string | null
    }
    if (getSpecialCastingNotices([{ feature_id: row.id, ...row }], 'zh').length === 0) {
      unclassifiedFeatures.push(`${row.id} (${row.name_en})`)
    }
  }
} finally {
  specialFeatureStatement.free()
}
assert.deepEqual(
  unclassifiedFeatures,
  [],
  `存在尚未标注的职业施法例外：\n${unclassifiedFeatures.join('\n')}`,
)

db.close()
console.log('spell presentation tests passed')
