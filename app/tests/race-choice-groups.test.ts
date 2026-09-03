import assert from 'node:assert/strict'
import type {
  RaceDetail,
  RuleChoiceOptionSummary,
  RuleChoiceSummary,
} from '../src/lib/api.js'
import {
  activeRaceChoices,
  buildRaceChoiceGroups,
} from '../src/lib/race-choice-groups.js'
import {
  getDefaultRacialBonuses,
  getRacialBonusAmounts,
  raceRequiresSubrace,
  validateCustomRacialBonuses,
} from '../src/lib/racial.js'
import {
  selectedOptionIdsByType,
} from '../src/lib/rule-choice-selections.js'
import type { FeatureChoice } from '../src/stores/character-creation.js'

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

function choice(
  id: string,
  ownerType: string,
  ownerId: string,
  choiceType: string,
): RuleChoiceSummary {
  return {
    id,
    owner_type: ownerType,
    owner_id: ownerId,
    name_en: id,
    name_zh: null,
    choice_type: choiceType,
    level: 0,
    choose_count: 1,
    replace_count: 0,
    option_filter_json: null,
    condition_json: null,
    options: [],
  }
}

const raceLanguage = choice(
  'choice--race--human--0--1',
  'race',
  'human',
  'Language',
)
const raceVariant = choice(
  'choice--race--human--0--2',
  'race',
  'human',
  'Race Variant',
)
const subraceAbility = choice(
  'choice--subrace--variant-human--0--1',
  'subrace',
  'variant-human',
  'Racial Trait',
)
const traitSubrace = choice(
  'choice--race-trait--human-subrace--0--1',
  'race_trait',
  'human-subrace',
  'Sub Race',
)
const traitSkill = choice(
  'choice--race-trait--skillful--0--1',
  'race_trait',
  'skillful',
  'Proficiency',
)

const human: RaceDetail = {
  id: 'human',
  index_key: 'human',
  name_en: 'Human',
  name_zh: '人类',
  speed: 30,
  size: 'Medium',
  ability_bonuses_json: JSON.stringify([
    { ability: 'str', bonus: 1 },
    { ability: 'dex', bonus: 1 },
    { ability: 'con', bonus: 1 },
    { ability: 'int', bonus: 1 },
    { ability: 'wis', bonus: 1 },
    { ability: 'cha', bonus: 1 },
  ]),
  languages_json: '[]',
  traits_json: '[]',
  subraces_json: '[]',
  choices: [raceLanguage, raceVariant],
  traits: [{
    id: 'human-subrace',
    name_en: 'Human Subrace',
    name_zh: null,
    description_en: null,
    description_zh: null,
    choices: [traitSubrace],
  }],
  subraces: [{
    id: 'variant-human',
    index_key: 'variant-human',
    name_en: 'Human Variant',
    name_zh: '变体人类',
    ability_bonuses_json: '[]',
    traits_json: '[]',
    choices: [subraceAbility],
    traits: [{
      id: 'skillful',
      name_en: 'Skillful',
      name_zh: null,
      description_en: null,
      description_zh: null,
      choices: [traitSkill],
    }],
  }],
}

function selectedAbility(id: string): FeatureChoice {
  return {
    id,
    choiceId: subraceAbility.id,
    ownerType: 'subrace',
    ownerId: 'variant-human',
    optionType: 'ability_score',
    level: 0,
    name_en: id,
    name_zh: null,
    metadata_json: null,
  }
}

console.log('\n=== Race Choice Groups ===')

await test('active choices include race, selected subrace, and linked traits', () => {
  const ids = activeRaceChoices(human, 'variant-human').map((item) => item.id)
  assert.deepEqual(ids, [
    raceLanguage.id,
    subraceAbility.id,
    traitSkill.id,
  ])
})

await test('race-variant and sub-race pseudo choices stay in the card selector', () => {
  const ids = activeRaceChoices(human, 'variant-human').map((item) => item.id)
  assert.ok(!ids.includes(raceVariant.id))
  assert.ok(!ids.includes(traitSubrace.id))
})

await test('resolved options retain stable database choice and option IDs', () => {
  const option: RuleChoiceOptionSummary = {
    choice_id: raceLanguage.id,
    option_type: 'language',
    option_id: 'draconic',
    name_en: 'Draconic',
    name_zh: '龙语',
    sort_order: 0,
    is_default: 0,
    metadata_json: null,
  }
  const groups = buildRaceChoiceGroups(
    [raceLanguage],
    new Map([[raceLanguage.id, [option]]]),
  )
  assert.equal(groups[0].choiceId, raceLanguage.id)
  assert.equal(groups[0].options[0].option_id, 'draconic')
})

await test('Variant Human replaces six fixed bonuses with two selected +1 bonuses', () => {
  const selections = {
    [subraceAbility.id]: [selectedAbility('str'), selectedAbility('wis')],
  }
  assert.deepEqual(
    getDefaultRacialBonuses(human, 'variant-human', selections),
    [
      { ability: 'str', bonus: 1 },
      { ability: 'wis', bonus: 1 },
    ],
  )
})

await test('Tasha allocation preserves the race original bonus package', () => {
  assert.deepEqual(
    getRacialBonusAmounts(human, '', {}),
    [1, 1, 1, 1, 1, 1],
  )
  const selections = {
    [subraceAbility.id]: [selectedAbility('str'), selectedAbility('wis')],
  }
  assert.deepEqual(
    getRacialBonusAmounts(human, 'variant-human', selections),
    [1, 1],
  )
})

await test('base race stays valid when expansion subraces are optional variants', () => {
  assert.equal(raceRequiresSubrace({
    id: 'tiefling',
    traits_json: JSON.stringify(['darkvision', 'infernal-legacy']),
    subraces: [{ id: 'mtof2018-tiefling-zariel' }],
  }), false)
  assert.equal(raceRequiresSubrace({
    id: 'human',
    traits_json: '[]',
    subraces: [{ id: 'variant-human' }],
  }), false)
  assert.equal(raceRequiresSubrace({
    id: 'dwarf',
    traits_json: JSON.stringify(['darkvision', 'dwarven-subrace']),
    subraces: [{ id: 'hill-dwarf' }],
  }), true)
  assert.equal(raceRequiresSubrace({
    id: 'motm2022-genasi',
    traits_json: '[]',
    subraces: [{ id: 'motm2022-air-genasi' }, { id: 'motm2022-fire-genasi' }],
  }), true)
})

await test('Tasha validation requires exact amounts, distinct abilities, and score cap', () => {
  const scores = { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 15 }
  assert.equal(
    validateCustomRacialBonuses(
      [2, 1],
      [{ ability: 'str', bonus: 2 }, { ability: 'wis', bonus: 1 }],
      scores,
    ).valid,
    true,
  )
  assert.equal(
    validateCustomRacialBonuses(
      [2, 1],
      [
        { ability: 'str', bonus: 1 },
        { ability: 'wis', bonus: 1 },
        { ability: 'cha', bonus: 1 },
      ],
      scores,
    ).valid,
    false,
  )
  assert.equal(
    validateCustomRacialBonuses(
      [2, 1],
      [{ ability: 'str', bonus: 2 }, { ability: 'str', bonus: 1 }],
      scores,
    ).valid,
    false,
  )
  assert.equal(
    validateCustomRacialBonuses(
      [2, 1],
      [{ ability: 'str', bonus: 2 }, { ability: 'wis', bonus: 1 }],
      { ...scores, str: 19 },
    ).valid,
    false,
  )
})

await test('selection extraction is restricted by owner type', () => {
  const selections = {
    [subraceAbility.id]: [selectedAbility('dex')],
    unrelated: [{
      ...selectedAbility('cha'),
      choiceId: 'unrelated',
      ownerType: 'feat',
    }],
  }
  assert.deepEqual(
    selectedOptionIdsByType(
      selections,
      'ability_score',
      ['race', 'subrace', 'race_trait'],
    ),
    ['dex'],
  )
})

console.log('\n========================================')
console.log(`  Race choice results: ${passed} passed, ${failed} failed`)
console.log('========================================\n')

if (failed > 0) process.exit(1)
