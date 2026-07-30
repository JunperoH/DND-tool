import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from 'sql.js'
import type {
  ClassSummary,
  RaceSummary,
  RuleChoiceSummary,
} from '../src/lib/api.js'
import { queryAll, queryOne } from '../server/db.js'
import {
  buildClassProficiencyGroups,
  fixedRacialSkillIds,
} from '../src/lib/skill-choice-groups.js'
import {
  fixedBackgroundToolIds,
  fixedClassToolIds,
} from '../src/lib/fixed-proficiencies.js'

const here = dirname(fileURLToPath(import.meta.url))
const databasePath = resolve(here, '../../data/generated/dnd5e.db')
const SQL = await initSqlJs()
const db = new SQL.Database(readFileSync(databasePath))

let passed = 0
let failed = 0

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn()
    passed += 1
    console.log(`  PASS ${name}`)
  } catch (error) {
    failed += 1
    console.error(`  FAIL ${name}:`, error)
  }
}

function loadClass(classId: string): ClassSummary {
  const classRow = queryOne(db, 'SELECT * FROM classes WHERE id=?', [classId])
  assert.ok(classRow)
  const choices = queryAll(
    db,
    `SELECT * FROM feature_choices
     WHERE owner_type='class' AND owner_id=?
     ORDER BY id`,
    [classId],
  ).map((choice) => ({
    ...choice,
    options: queryAll(
      db,
      `SELECT * FROM feature_choice_options
       WHERE choice_id=? ORDER BY sort_order, option_id`,
      [choice.id],
    ),
  })) as unknown as RuleChoiceSummary[]
  return { ...classRow, choices } as unknown as ClassSummary
}

console.log('\n=== Creation Proficiency Groups ===')

await test('all 12 classes have a stable skill choice', () => {
  const rows = queryAll(db, `
    SELECT owner_id, COUNT(*) AS count
    FROM feature_choices
    WHERE id LIKE 'choice--creation--class--%--skills'
    GROUP BY owner_id
  `)
  assert.equal(rows.length, 12)
  assert.ok(rows.every((row) => Number(row.count) === 1))
})

await test('first-class Bard gets 3 skills and 3 instruments', () => {
  const groups = buildClassProficiencyGroups(loadClass('bard'), 0)
  const skillGroup = groups.find((group) => group.optionType === 'skill')
  const toolGroup = groups.find((group) => group.optionType === 'equipment')
  assert.equal(skillGroup?.maxPicks, 3)
  assert.equal(skillGroup?.options.length, 18)
  assert.equal(toolGroup?.maxPicks, 3)
  assert.equal(toolGroup?.options.length, 10)
})

await test('multiclass Bard gets 1 skill but no starting instruments', () => {
  const groups = buildClassProficiencyGroups(loadClass('bard'), 1)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].optionType, 'skill')
  assert.equal(groups[0].maxPicks, 1)
})

await test('multiclass Fighter gets no extra skill choice', () => {
  assert.deepEqual(buildClassProficiencyGroups(loadClass('fighter'), 1), [])
})

await test('Stonecunning does not grant History, Menacing grants Intimidation', () => {
  const race = {
    id: 'test',
    subraces: [],
    traits_json: JSON.stringify(['stonecunning', 'menacing']),
  }
  assert.deepEqual(
    fixedRacialSkillIds(race as unknown as RaceSummary, ''),
    ['intimidation'],
  )
})

await test('fixed background and class tools use stable IDs', () => {
  assert.deepEqual(
    fixedBackgroundToolIds('charlatan'),
    ['disguise-kit', 'forgery-kit'],
  )
  assert.deepEqual(
    fixedClassToolIds(['druid', 'rogue']),
    ['herbalism-kit', 'thieves-tools'],
  )
})

db.close()

console.log('\n========================================')
console.log(`  Creation proficiency results: ${passed} passed, ${failed} failed`)
console.log('========================================\n')

if (failed > 0) process.exit(1)
