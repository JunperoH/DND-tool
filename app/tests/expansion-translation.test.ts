import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from 'sql.js'

const here = dirname(fileURLToPath(import.meta.url))
const databasePath = process.env.DND5E_DB_PATH
  ? resolve(process.env.DND5E_DB_PATH)
  : resolve(here, '../../data/generated/dnd5e.db')
const SQL = await initSqlJs()
const db = new SQL.Database(readFileSync(databasePath))

const expansionSources = [
  'xgte2017', 'tcoe2020', 'mtof2018', 'vgm2016',
  'motm2022', 'ftod2021', 'gotg2023',
]
const sourceList = expansionSources.map(() => '?').join(',')

interface TranslationAudit {
  table: string
  missingCondition: string
}

const audits: TranslationAudit[] = [
  { table: 'classes', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''" },
  { table: 'subclasses', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''" },
  { table: 'class_features', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''" },
  { table: 'races', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''" },
  { table: 'subraces', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''" },
  { table: 'race_traits', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)=''" },
  { table: 'backgrounds', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)='' OR (feature_name_en IS NOT NULL AND (feature_name_zh IS NULL OR trim(feature_name_zh)='')) OR (feature_desc_en IS NOT NULL AND (feature_desc_zh IS NULL OR trim(feature_desc_zh)=''))" },
  { table: 'feats', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR description_zh IS NULL OR trim(description_zh)='' OR (prerequisite_en IS NOT NULL AND trim(prerequisite_en)<>'' AND (prerequisite_zh IS NULL OR trim(prerequisite_zh)=''))" },
  { table: 'spells', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR desc_zh IS NULL OR trim(desc_zh)='' OR (higher_level_en IS NOT NULL AND trim(higher_level_en)<>'' AND (higher_level_zh IS NULL OR trim(higher_level_zh)=''))" },
  { table: 'equipment', missingCondition: "name_zh IS NULL OR trim(name_zh)='' OR (description_en IS NOT NULL AND trim(description_en)<>'' AND (description_zh IS NULL OR trim(description_zh)=''))" },
]

const failures: string[] = []
for (const audit of audits) {
  const statement = db.prepare(`
    SELECT id, name_en
    FROM ${audit.table}
    WHERE source IN (${sourceList}) AND (${audit.missingCondition})
    ORDER BY source, id
  `)
  try {
    statement.bind(expansionSources)
    const samples: string[] = []
    let count = 0
    while (statement.step()) {
      count += 1
      if (samples.length < 5) {
        const row = statement.getAsObject() as { id: string; name_en: string }
        samples.push(`${row.id} (${row.name_en})`)
      }
    }
    if (count > 0) failures.push(`${audit.table}: ${count} missing; ${samples.join(', ')}`)
  } finally {
    statement.free()
  }
}

assert.deepEqual(
  failures,
  [],
  `扩展规则存在未进入运行数据库的中文翻译：\n${failures.join('\n')}`,
)

console.log('expansion translation coverage passed')
