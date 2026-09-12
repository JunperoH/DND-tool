import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from 'sql.js'
import {
  checkFeatPrerequisites,
  computeFeatAwareAbilityScores,
  normalizedArmorProficiencies,
} from '../src/lib/feat-prerequisites.js'
import type { FeatSummary } from '../src/lib/api.js'

let passed = 0
let failed = 0
const here = dirname(fileURLToPath(import.meta.url))
const databasePath = resolve(here, '../../data/generated/dnd5e.db')
const SQL = await initSqlJs()
const db = new SQL.Database(readFileSync(databasePath))

function test(name: string, fn: () => void) {
  try {
    fn()
    passed += 1
    console.log(`  PASS ${name}`)
  } catch (error) {
    failed += 1
    console.error(`  FAIL ${name}`)
    console.error(error)
  }
}

function feat(
  prerequisite_en: string,
  prerequisite_zh = prerequisite_en,
  ability_increase_json: string | null = null,
): FeatSummary {
  return {
    id: 'test-feat',
    index_key: 'test-feat',
    name_en: 'Test Feat',
    name_zh: '测试专长',
    prerequisite_en,
    prerequisite_zh,
    description_zh: null,
    ability_increase_json,
  }
}

console.log('\n=== Feat Prerequisites ===')

test('ability prerequisite reports the current score', () => {
  const result = checkFeatPrerequisites(
    feat('Dexterity 13 or higher', '敏捷13或更高'),
    {
      abilityScores: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
      armorProficiencies: new Set(),
      canCastSpell: false,
    },
  )
  assert.equal(result.met, false)
  assert.match(result.reasons[0], /当前 12/)
})

test('either-ability prerequisite accepts one qualifying score', () => {
  const result = checkFeatPrerequisites(
    feat('Intelligence or Wisdom 13 or higher'),
    {
      abilityScores: { str: 10, dex: 10, con: 10, int: 11, wis: 14, cha: 10 },
      armorProficiencies: new Set(),
      canCastSpell: false,
    },
  )
  assert.equal(result.met, true)
})

test('all-armor proficiency expands to medium and heavy armor', () => {
  const proficiencies = normalizedArmorProficiencies(['all-armor', 'shields'])
  assert.equal(
    checkFeatPrerequisites(
      feat('Proficiency with heavy armor'),
      {
        abilityScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        armorProficiencies: proficiencies,
        canCastSpell: false,
      },
    ).met,
    true,
  )
})

test('spellcasting prerequisite uses actual casting capability', () => {
  const baseContext = {
    abilityScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    armorProficiencies: new Set<string>(),
  }
  const spellFeat = feat('The ability to cast at least one spell')
  assert.equal(
    checkFeatPrerequisites(spellFeat, {
      ...baseContext,
      canCastSpell: false,
    }).met,
    false,
  )
  assert.equal(
    checkFeatPrerequisites(spellFeat, {
      ...baseContext,
      canCastSpell: true,
    }).met,
    true,
  )
})

test('deep gnome prerequisite accepts the legacy MToF subrace id', () => {
  const context = {
    abilityScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    armorProficiencies: new Set<string>(),
    canCastSpell: false,
  }
  assert.equal(
    checkFeatPrerequisites(feat('Deep Gnome'), {
      ...context,
      raceIds: ['gnome', 'mtof2018-deep-gnome'],
    }).met,
    true,
  )
  assert.equal(
    checkFeatPrerequisites(feat('Deep Gnome'), {
      ...context,
      raceIds: ['gnome', 'rock-gnome'],
    }).met,
    false,
  )
})

test('final scores combine racial, ASI, fixed feat and feat-choice bonuses', () => {
  const scores = computeFeatAwareAbilityScores(
    { str: 15, dex: 10, con: 10, int: 10, wis: 10, cha: 15 },
    [{ ability: 'dex', bonus: 2 }],
    [{
      classId: 'fighter',
      level: 4,
      type: 'asi',
      abilityIncreases: { str: 2 },
    }],
    [feat('', '', '{"cha":1}')],
    ['wis'],
  )
  assert.deepEqual(scores, {
    str: 17,
    dex: 12,
    con: 10,
    int: 10,
    wis: 11,
    cha: 16,
  })
})

test('all 42 PHB feats load and every core prerequisite is recognized', () => {
  const result = db.exec(`
    SELECT id, index_key, name_en, name_zh, prerequisite_en,
           prerequisite_zh, description_zh, ability_increase_json
    FROM feats
    WHERE source = 'phb2014'
    ORDER BY id
  `)[0]
  const feats = result.values.map((values) => Object.fromEntries(
    result.columns.map((column, index) => [column, values[index]]),
  )) as unknown as FeatSummary[]
  assert.equal(feats.length, 42)
  const prerequisiteFeats = feats.filter(
    (item) => Boolean(item.prerequisite_en?.trim()),
  )
  assert.equal(prerequisiteFeats.length, 12)

  const permissiveContext = {
    abilityScores: { str: 20, dex: 20, con: 20, int: 20, wis: 20, cha: 20 },
    armorProficiencies: new Set(['light', 'medium', 'heavy']),
    canCastSpell: true,
  }
  for (const item of prerequisiteFeats) {
    const checked = checkFeatPrerequisites(item, permissiveContext)
    assert.equal(
      checked.met,
      true,
      `${item.id}: ${checked.reasons.join('；')}`,
    )
    assert.ok(
      !checked.reasons.some((reason) => reason.includes('暂时无法自动验证')),
      item.id,
    )
  }
})

test('Metamagic Adept requires a class feature, not merely a racial spell', () => {
  const context = {abilityScores:{str:10,dex:10,con:10,int:10,wis:10,cha:10},armorProficiencies:new Set<string>(),canCastSpell:true}
  assert.equal(checkFeatPrerequisites(feat('Spellcasting or Pact Magic feature'),context).met,false)
  assert.equal(checkFeatPrerequisites(feat('Spellcasting or Pact Magic feature'),{...context,hasSpellcastingFeature:false}).met,false)
  assert.equal(checkFeatPrerequisites(feat('Spellcasting or Pact Magic feature'),{...context,canCastSpell:false,hasSpellcastingFeature:true}).met,true)
})

db.close()

console.log(`\nFeat prerequisite results: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
