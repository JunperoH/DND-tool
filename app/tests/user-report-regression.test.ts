import assert from 'node:assert/strict'
import type { FeatureSummary, RuleChoiceOptionSummary } from '../src/lib/api.js'
import { localizeFeature } from '../src/lib/feature-localization.js'
import { skillAbilityIdForOption } from '../src/lib/race-choice-groups.js'
import { calculateWeaponAttackProfile } from '../src/engine/equipment.js'
import type { EquipmentData } from '../src/engine/types.js'

const skillOption: RuleChoiceOptionSummary = {
  choice_id: 'choice--subrace--variant-human--0--2',
  option_type: 'skill',
  option_id: 'persuasion',
  name_en: 'Persuasion',
  name_zh: '说服',
  sort_order: 0,
  is_default: 0,
  metadata_json: JSON.stringify({ ability_id: 'cha' }),
}

assert.equal(
  skillAbilityIdForOption(skillOption),
  'cha',
  '种族技能选项应暴露其关联属性',
)

const psionicSpells: FeatureSummary = {
  id: 'tcoe2020-aberrant-mind-psionic-spells',
  index_key: 'tcoe2020-aberrant-mind-psionic-spells',
  class_id: 'sorcerer',
  subclass_id: 'aberrant-mind',
  source: 'tcoe2020',
  name_en: 'Psionic Spells',
  name_zh: '灵能法术',
  level: 1,
  description_en: '1st-level Aberrant Mind feature.',
  description_zh: '达到相应术士等级时，你习得额外的灵能法术。',
  choices_json: null,
  feature_type: 'subclass',
}

const localized = localizeFeature(psionicSpells, 'zh')
assert.equal(localized.name, '灵能法术')
assert.match(localized.description, /心灵术士|灵能|法术/)
assert.doesNotMatch(localized.description, /1st-level Aberrant Mind feature/)

const telepathicSpeech = localizeFeature({
  ...psionicSpells,
  id: 'tcoe2020-aberrant-mind-telepathic-speech',
  name_en: 'Telepathic Speech',
  name_zh: '传心谈话',
  description_en: '1st-level Aberrant Mind feature. You can form a telepathic connection.',
  description_zh: '你可以与一个可见生物建立心灵感应连接并进行交谈。',
}, 'zh')
assert.equal(telepathicSpeech.name, '传心谈话')
assert.match(telepathicSpeech.description, /心灵感应|心灵交谈/)
assert.doesNotMatch(telepathicSpeech.description, /Telepathic Speech|Aberrant Mind/)

function weapon(
  id: string,
  subcategory: string,
  damageDice: string,
  damageType: string,
  properties: string[],
): EquipmentData {
  return {
    id,
    name_en: id,
    name_zh: null,
    category: 'weapon',
    subcategory,
    cost_cp: 0,
    weight: 1,
    damage_dice: damageDice,
    damage_type_id: damageType,
    properties_json: JSON.stringify(properties),
    weapon_range_json: JSON.stringify(
      subcategory.toLowerCase().includes('ranged')
        ? { normal: 80, long: 320 }
        : { normal: 5 },
    ),
    armor_class: null,
    dex_bonus_max: null,
    stealth_disadvantage: 0,
    str_minimum: 0,
  }
}

const abilityModifiers = { str: 3, dex: 4, con: 1, int: 0, wis: 0, cha: 0 }

const longsword = calculateWeaponAttackProfile(
  weapon('longsword', 'Martial Melee', '1d8', 'slashing', ['versatile']),
  abilityModifiers,
  2,
  ['martial-weapons'],
)
assert.equal(longsword.ability, 'str')
assert.equal(longsword.proficient, true)
assert.equal(longsword.attackBonus, 5)
assert.equal(longsword.damageBonus, 3)
assert.equal(longsword.damageDice, '1d8')
assert.equal(longsword.damageType, 'slashing')

const dagger = calculateWeaponAttackProfile(
  weapon('dagger', 'Simple Melee', '1d4', 'piercing', ['finesse', 'thrown']),
  abilityModifiers,
  2,
  ['simple-weapons'],
)
assert.equal(dagger.ability, 'dex')
assert.equal(dagger.attackBonus, 6)
assert.equal(dagger.damageBonus, 4)

const longbow = calculateWeaponAttackProfile(
  weapon('longbow', 'Martial Ranged', '1d8', 'piercing', ['ammunition', 'heavy']),
  abilityModifiers,
  2,
  ['martial-weapons'],
)
assert.equal(longbow.ability, 'dex')
assert.equal(longbow.attackBonus, 6)
assert.deepEqual(longbow.range, { normal: 80, long: 320 })

console.log('user-report regression tests passed')
