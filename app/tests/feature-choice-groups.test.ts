import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from 'sql.js'
import { resolveChoiceOptions } from '../server/choice-resolver.js'
import { queryAll } from '../server/db.js'
import { attachRuleRelationsToAll } from '../server/rule-relations.js'
import type {
  FeatureSummary,
  RuleChoiceOptionSummary,
} from '../src/lib/api.js'
import {
  buildStructuredFeatureResult,
  selectedOptionIdsOutsideChoice,
} from '../src/lib/feature-choice-groups.js'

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

function features(
  classId: string,
  level: number,
  subclassId?: string,
): FeatureSummary[] {
  const rows = queryAll(db, `
    SELECT * FROM class_features
    WHERE class_id = ? AND level <= ?
      AND (subclass_id IS NULL OR subclass_id = ?)
    ORDER BY level, id
  `, [classId, level, subclassId ?? ''])
  return attachRuleRelationsToAll(
    db,
    rows,
    'class_feature',
  ) as unknown as FeatureSummary[]
}

console.log('\n=== Structured Feature Choice Groups ===')

await test('Fighter level 1 uses one structured six-option fighting style choice', () => {
  const result = buildStructuredFeatureResult(
    features('fighter', 1),
    'fighter',
    '战士',
    1,
  )
  const group = result.choiceGroups.find(
    (choice) => choice.choiceId === 'choice--core--fighter-fighting-style--1',
  )
  assert.ok(group)
  assert.equal(group.maxPicks, 1)
  assert.equal(group.options.length, 6)
  assert.ok(
    !result.passiveFeatures.some(
      (feature) => feature.name_en.startsWith('Fighting Style:'),
    ),
  )
})

await test('Sorcerer level 10 gets 2 Metamagic picks at 3 and 1 at 10', () => {
  const result = buildStructuredFeatureResult(
    features('sorcerer', 10),
    'sorcerer',
    '术士',
    10,
  )
  const groups = result.choiceGroups.filter(
    (choice) => choice.choiceId.includes('choice--core--metamagic'),
  )
  assert.deepEqual(
    groups.map((choice) => [choice.level, choice.maxPicks, choice.options.length]),
    [[3, 2, 8], [10, 1, 8]],
  )
})

await test('Warlock level 5 gets invocation progression and Pact Boon', () => {
  const result = buildStructuredFeatureResult(
    features('warlock', 5),
    'warlock',
    '邪术师',
    5,
  )
  const invocations = result.choiceGroups.filter(
    (choice) => choice.choiceId.includes('eldritch-invocations'),
  )
  assert.deepEqual(
    invocations.map((choice) => [
      choice.level,
      choice.maxPicks,
      choice.options.length,
    ]),
    [[2, 2, 16], [5, 1, 20]],
  )
  const pact = result.choiceGroups.find(
    (choice) => choice.choiceId === 'choice--core--pact-boon--3',
  )
  assert.equal(pact?.options.length, 3)
})

await test('Four Elements level 3 filters disciplines by source prerequisite', () => {
  const result = buildStructuredFeatureResult(
    features('monk', 3, 'four-elements'),
    'monk',
    '武僧',
    3,
  )
  const discipline = result.choiceGroups.find(
    (choice) => choice.choiceId.endsWith('--3--1'),
  )
  assert.ok(discipline)
  assert.equal(discipline.options.length, 8)
  assert.ok(
    !discipline.options.some((option) => option.name_en === 'Breath of Winter'),
  )
})

await test('Battle Master level 7 keeps level-based pick counts', () => {
  const result = buildStructuredFeatureResult(
    features('fighter', 7, 'battle-master'),
    'fighter',
    '战士',
    7,
  )
  const maneuvers = result.choiceGroups.filter(
    (choice) => choice.choiceId.includes('combat-superiority'),
  )
  assert.deepEqual(
    maneuvers.map((choice) => [choice.level, choice.maxPicks]),
    [[3, 3], [7, 2]],
  )
})

await test('Champion additional fighting style hydrates from dynamic resolver', () => {
  const choiceId =
    'choice--class-feature--additional-fighting-style--10--1'
  const resolved = resolveChoiceOptions(db, choiceId)
  assert.ok(resolved)
  const optionMap = new Map<string, RuleChoiceOptionSummary[]>([
    [choiceId, resolved.options],
  ])
  const result = buildStructuredFeatureResult(
    features('fighter', 10, 'champion'),
    'fighter',
    '战士',
    10,
    optionMap,
  )
  const group = result.choiceGroups.find(
    (choice) => choice.choiceId === choiceId,
  )
  assert.equal(group?.options.length, 6)
})

await test('options selected at earlier levels are marked as unavailable later', () => {
  const selected = {
    first: [{ id: 'trip-attack' }],
    second: [{ id: 'riposte' }],
  }
  assert.deepEqual(
    [...selectedOptionIdsOutsideChoice(selected, 'second')],
    ['trip-attack'],
  )
})

db.close()

console.log('\n========================================')
console.log(`  Feature choice results: ${passed} passed, ${failed} failed`)
console.log('========================================\n')

if (failed > 0) process.exit(1)
