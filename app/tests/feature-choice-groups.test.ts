import {collectFeatures} from '../src/engine/features.js';
import {SqlRuleDataProvider} from '../server/character-derivation.js';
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
  deriveActiveFeatureIds,
  selectedOptionIdsOutsideChoice,
  isFeatureStepChoice,
  abilityImprovementOpportunities,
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

function resolveFeatureChoice(
  featureRows: FeatureSummary[],
  choiceId: string,
): {
  optionMap: Map<string, RuleChoiceOptionSummary[]>
  status: string
} {
  const choice = featureRows
    .flatMap((feature) => feature.choices ?? [])
    .find((item) => item.id === choiceId)
  assert.ok(choice, `missing feature choice ${choiceId}`)
  const resolved = resolveChoiceOptions(db, choiceId)
  assert.ok(resolved, `resolver did not recognize ${choiceId}`)
  return {
    optionMap: new Map([[choiceId, resolved.options]]),
    status: resolved.resolution.status,
  }
}

console.log('\n=== Structured Feature Choice Groups ===')

await test('Artificer learns 4/6/8/10/12 infusions at class levels 2/6/10/14/18', () => {
  const milestones = [0, 0, 4, 4, 4, 4, 6, 6, 6, 6, 8, 8, 8, 8, 10, 10, 10, 10, 12, 12, 12];
  for (let level = 1; level <= 20; level++) {
    const result = buildStructuredFeatureResult(features('artificer', level), 'artificer', '奇械师', level);
    const learning = result.choiceGroups.filter(group => group.ownerId === 'artificer--infuse-item--lvl2' && group.name_en.startsWith('Artificer Infusion (Level '));
    assert.equal(learning.reduce((count, group) => count + group.maxPicks, 0), milestones[level], `artificer ${level}`);
    assert.ok(learning.every(group => group.level <= level && group.minPicks === group.maxPicks));
    assert.ok(!learning.some(group => group.level === 16));
    if (level >= 2) {
      const first = learning.find(group => group.level === 2)!;
      assert.equal(first.options.some(option => option.id === 'tcoe2020--artificer-infusion-boots-of-the-winding-path'), level >= 6);
      assert.equal(first.options.some(option => option.id === 'tcoe2020--artificer-infusion-helm-of-awareness'), level >= 10);
    }
    for (const choice of features('artificer', level).filter(feature => feature.feature_type !== 'class_option' && !feature.subclass_id).flatMap(feature => feature.choices ?? [])) {
      if (isFeatureStepChoice(choice) && !choice.options?.length) {
        assert.equal(resolveChoiceOptions(db, choice.id)?.resolution.status, 'resolved', `active unresolved choice ${choice.id}`);
      }
    }
    if (level >= 18) {
      const final = learning.find(group => group.level === 18)!;
      assert.equal(final.name_en, 'Artificer Infusion (Level 18)');
      assert.equal(final.name_zh, '奇械师注法（18 级）');
      assert.equal(final.maxPicks, 2);
    }
  }
})

await test('Artificer only asks for a replicated item after that specific infusion is learned', () => {
  const rows = features('artificer', 18);
  const replicated = (active: Set<string>) => buildStructuredFeatureResult(rows, 'artificer', '奇械师', 18, new Map(), new Set(), active)
    .choiceGroups.filter(group => group.name_en.startsWith('Artificer Infusion, Replicate Magic Item'));
  assert.equal(replicated(deriveActiveFeatureIds(rows, {})).length, 0);
  const selections = {learned: [{id: 'tcoe2020--artificer-infusion-replicate-magic-item', optionType: 'class_feature'}]};
  const first = replicated(deriveActiveFeatureIds(rows, selections));
  assert.deepEqual(first.map(group => group.choiceId), ['choice--class-feature--artificer-infuse-item-lvl2--2--6']);
  selections.learned.push({id: 'tcoe2020--artificer-infusion-replicate-magic-item-2', optionType: 'class_feature'});
  assert.equal(replicated(deriveActiveFeatureIds(rows, selections)).length, 2);
})

await test('All 13 classes retain ASI opportunities including Artificer nested later grants', () => {
  for (const classId of ['artificer', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard']) {
    const expected = classId === 'fighter' ? [4, 6, 8, 12, 14, 16, 19] : classId === 'rogue' ? [4, 8, 10, 12, 16, 19] : [4, 8, 12, 16, 19];
    for (let level = 1; level <= 20; level++) {
      assert.deepEqual(abilityImprovementOpportunities(features(classId, level), level).map(item => item.level), expected.filter(item => item <= level), `${classId} ${level}`);
    }
  }
})

await test('Fighter level 1 includes core and Tasha fighting styles in one choice', () => {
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
  assert.ok(group.options.length >= 11)
  assert.ok(group.options.some((option) => option.name_en === 'Blind Fighting'))
  assert.ok(
    !result.passiveFeatures.some(
      (feature) => feature.name_en.startsWith('Fighting Style:'),
    ),
  )
})

await test('Swords bard exposes exactly its two fighting styles and one pick', () => {
  const rows = features('bard', 3, 'swords');
  const choiceId = 'choice--class-feature--swords-fighting-style-lvl3--3--1';
  const resolved = resolveFeatureChoice(rows, choiceId);
  assert.equal(resolved.status, 'resolved');
  const result = buildStructuredFeatureResult(rows, 'bard', '诗人', 3, resolved.optionMap);
  const group = result.choiceGroups.find((entry) => entry.choiceId === choiceId);
  assert.ok(group); assert.equal(group.maxPicks, 1);
  assert.deepEqual(group.options.map((entry) => entry.id).sort(), ['fighter-fighting-style-dueling', 'fighter-fighting-style-two-weapon-fighting']);
})

await test('nested option choices activate only after selecting their parent feature', () => {
  const rows = features('fighter', 1)
  const nestedChoiceId =
    'choice--class-feature--tcoe2020-fighting-style-superior-technique-maneuver-select--1--1'
  const inactiveIds = deriveActiveFeatureIds(rows, {})
  const inactive = buildStructuredFeatureResult(
    rows,
    'fighter',
    '战士',
    1,
    new Map(),
    new Set(),
    inactiveIds,
  )
  assert.ok(!inactive.choiceGroups.some((group) => group.choiceId === nestedChoiceId))

  const selections = {
    'choice--core--fighter-fighting-style--1': [{
      id: 'tcoe2020--fighting-style-superior-technique',
      optionType: 'class_feature',
    }],
  }
  const activeIds = deriveActiveFeatureIds(rows, selections)
  assert.ok(activeIds.has('tcoe2020--fighting-style-superior-technique'))
  assert.ok(activeIds.has('tcoe2020--fighting-style-superior-technique-maneuver-select'))

  const resolved = resolveChoiceOptions(db, nestedChoiceId)
  assert.ok(resolved)
  const active = buildStructuredFeatureResult(
    rows,
    'fighter',
    '战士',
    1,
    new Map([[nestedChoiceId, resolved.options]]),
    new Set(),
    activeIds,
  )
  assert.equal(
    active.choiceGroups.find((group) => group.choiceId === nestedChoiceId)?.options.length,
    16,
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
    groups.map((choice) => [choice.level, choice.maxPicks]),
    [[3, 2], [10, 1]],
  )
  assert.ok(groups.every((choice) => choice.options.length >= 10))
})

await test('Draconic Bloodline has exactly ten required ancestry options from level one', () => {
  const rows = features('sorcerer', 1, 'draconic');
  const choiceId = 'choice--class-feature--dragon-ancestor--1--1';
  const resolved = resolveFeatureChoice(rows, choiceId);
  assert.equal(resolved.status, 'resolved');
  const result = buildStructuredFeatureResult(rows, 'sorcerer', '术士', 1, resolved.optionMap);
  const group = result.choiceGroups.find(entry => entry.choiceId === choiceId)!;
  assert.ok(group); assert.equal(group.options.length, 10); assert.equal(group.minPicks, 1); assert.equal(group.maxPicks, 1);
  assert.ok(group.options.every(option => option.id.startsWith('draconic--option--') && option.optionType === 'class_feature'));
  assert.equal(result.passiveFeatures.filter(feature => feature.id.startsWith('dragon-ancestor-')).length, 0);
  const other = buildStructuredFeatureResult(features('sorcerer', 1, 'wild-magic'), 'sorcerer', '术士', 1, resolved.optionMap);
  assert.ok(!other.choiceGroups.some(entry => entry.choiceId === choiceId));
});

await test('Only the selected ancestor enters collected character features', async () => {
 const provider=new SqlRuleDataProvider(db),choiceId='choice--class-feature--dragon-ancestor--1--1';
 const options=resolveChoiceOptions(db,choiceId)!.options;
 const collect=(optionId?:string)=>collectFeatures([{classId:'sorcerer',subclassId:'draconic',level:1}],'human',undefined,'sage',provider,optionId?[{choiceId,optionType:'class_feature',optionId,ownerType:'class_feature',ownerId:'dragon-ancestor',classId:'sorcerer',level:1}]:[]);
 const ancestry=(id:string)=>id.startsWith('dragon-ancestor-')||id.startsWith('draconic--option--');
 assert.equal((await collect()).filter(f=>ancestry(f.id)).length,0);
 for(const option of options)assert.deepEqual((await collect(option.option_id)).filter(f=>ancestry(f.id)).map(f=>f.id),[option.option_id]);
});

await test('Sorcerer level 1 does not show later Metamagic options as passive features', () => {
  const result = buildStructuredFeatureResult(
    features('sorcerer', 1),
    'sorcerer',
    '术士',
    1,
  )
  assert.ok(
    !result.passiveFeatures.some(
      (feature) => feature.feature_type === 'class_option',
    ),
  )
  assert.ok(
    !result.passiveFeatures.some(
      (feature) => feature.name_en.startsWith('Metamagic:'),
    ),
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
    ]),
    [[2, 2], [5, 1]],
  )
  assert.ok(invocations[0].options.length >= 24)
  assert.ok(invocations[1].options.length >= 35)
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

await test('Lore Bard level 3 exposes all three bonus skill picks', () => {
  const rows = features('bard', 3, 'lore')
  const choiceId = 'choice--class-feature--bonus-proficiencies--3--1'
  const resolved = resolveFeatureChoice(rows, choiceId)
  assert.equal(resolved.status, 'resolved')
  const result = buildStructuredFeatureResult(
    rows,
    'bard',
    '吟游诗人',
    3,
    resolved.optionMap,
  )
  const group = result.choiceGroups.find((choice) => choice.choiceId === choiceId)
  assert.ok(group)
  assert.equal(group.choiceType, 'Proficiency')
  assert.equal(group.maxPicks, 3)
  assert.equal(group.options.length, 18)
  assert.ok(group.options.every((option) => option.optionType === 'skill'))
})

await test('Knowledge Cleric level 1 exposes two language picks', () => {
  const rows = features('cleric', 1, 'knowledge')
  const choiceId =
    'choice--class-feature--knowledge-blessings-of-knowledge-lvl1--1--1'
  const resolved = resolveFeatureChoice(rows, choiceId)
  assert.equal(resolved.status, 'resolved')
  const result = buildStructuredFeatureResult(
    rows,
    'cleric',
    '牧师',
    1,
    resolved.optionMap,
  )
  const group = result.choiceGroups.find((choice) => choice.choiceId === choiceId)
  assert.ok(group)
  assert.equal(group.maxPicks, 2)
  assert.ok(group.options.length >= 2)
  assert.ok(group.options.every((option) => option.optionType === 'language'))
})

await test('Battle Master level 3 exposes Student of War tool proficiency', () => {
  const rows = features('fighter', 3, 'battle-master')
  const choiceId =
    'choice--class-feature--battle-master-student-of-war-lvl3--3--1'
  const resolved = resolveFeatureChoice(rows, choiceId)
  assert.equal(resolved.status, 'resolved')
  const result = buildStructuredFeatureResult(
    rows,
    'fighter',
    '战士',
    3,
    resolved.optionMap,
  )
  const group = result.choiceGroups.find((choice) => choice.choiceId === choiceId)
  assert.ok(group)
  assert.equal(group.maxPicks, 1)
  assert.ok(group.options.length > 0)
  assert.ok(group.options.every((option) => option.optionType === 'equipment'))
})

await test('Beast Master level 3 supports a custom companion when data is unavailable', () => {
  const rows = features('ranger', 3, 'beast-master')
  const choiceId =
    'choice--class-feature--beast-master-ranger-companion-lvl3--3--1'
  const resolved = resolveFeatureChoice(rows, choiceId)
  assert.equal(resolved.status, 'missing_data')
  const result = buildStructuredFeatureResult(
    rows,
    'ranger',
    '游侠',
    3,
    resolved.optionMap,
    new Set([choiceId]),
  )
  const group = result.choiceGroups.find((choice) => choice.choiceId === choiceId)
  assert.ok(group)
  assert.equal(group.maxPicks, 1)
  assert.equal(group.options.length, 0)
  assert.equal(group.allowCustom, true)
})

await test('Champion additional fighting style includes installed expansion options', () => {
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
  assert.ok((group?.options.length ?? 0) >= 11)
  assert.ok(group?.options.some((option) => option.name_en === 'Blind Fighting'))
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
