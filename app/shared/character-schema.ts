import { arcaneRecoveryChoiceSchema } from './wizard-state.js';
import { z } from 'zod';
import { combatStateSchema } from './combat.js';
import { classCombatCommandSchema } from './class-combat.js';
import {
  CHARACTER_DATA_VERSION,
  CHARACTER_EXPORT_FORMAT,
} from './character-document.js';
import { CHARACTER_OVERRIDE_KEYS } from './character-action.js';
import { MAX_SPELL_SAVE_DC_BONUS } from './magic-equipment.js';
import { restoredCharacterName, validCharacterNameLength, withCharacterName } from './character-name.js';

const jsonString = z.string().refine((value) => {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}, 'must be valid JSON');

const nullableJson = jsonString.nullable();
export const inventoryItemDetailsSchema = z.object({
  magical: z.boolean().optional(),
  rarity: z.enum(['common', 'uncommon', 'rare', 'very-rare', 'legendary', 'artifact', 'custom']).optional(),
  requiresAttunement: z.boolean().optional(),
  attuned: z.boolean().optional(),
  spellSaveDcBonus: z.number().int().min(1).max(MAX_SPELL_SAVE_DC_BONUS).optional(),
  charges: z.object({ current: z.number().int().min(0).max(10000), max: z.number().int().min(1).max(10000), recharge: z.string().max(300).optional() })
    .refine(value => value.current <= value.max, 'Remaining charges cannot exceed the maximum').optional(),
}).strict();
function encodedJson(schema: z.ZodType) {
  return z.string().refine((value) => {
    try { return schema.safeParse(JSON.parse(value)).success; } catch { return false; }
  }, 'JSON has an invalid structure');
}
const counters = z.array(z.number().int().min(0)).max(9);
const names = z.array(z.string());
const scores = z.object({ str: z.number(), dex: z.number(), con: z.number(), int: z.number(), wis: z.number(), cha: z.number() });
const jsonObject = z.record(z.string(), z.unknown());
const resources = z.record(z.string(), z.object({
  nameEn: z.string().optional(),
  sourceId: z.string().optional(),
  inactive: z.boolean().optional(),
  name: z.string().optional(), max: z.number().int().min(0), used: z.number().int().min(0), reset: z.enum(['short', 'long']),
}).refine((resource) => !!resource.sourceId || resource.used <= resource.max));
const computedSnapshot = z.object({
  version: z.union([z.literal(1), z.literal(2)]).optional(),
  abilityScores: scores.optional(), abilityModifiers: scores.optional(),
  spellSlots: counters.optional(), pactSlots: z.number().int().min(0).optional(),
  maxHp: z.number().int().min(0).optional(),
  skillBonuses: z.record(z.string(), z.number()).optional(),
  skillHalfProficiency: z.record(z.string(), z.enum(['up', 'down'])).optional(),
  generatedAt: z.string().optional(), totalLevel: z.number().int().min(1).max(20).optional(),
  proficiencyBonus: z.number().optional(), speed: z.number().optional(),
  armorClass: z.number().optional(), initiative: z.number().optional(),
  spellcastingAbility: z.string().nullable().optional(), effectiveCasterLevel: z.number().optional(),
  pactLevel: z.number().int().min(0).max(9).optional(),
  size: z.string().max(100).optional(), totalWeight: z.number().optional(), carryingCapacity: z.number().optional(),
  weaponAttacks: z.array(z.object({
    equipmentId: z.string(), name: z.string(), nameEn: z.string().optional(),
    ability: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']), proficient: z.boolean(),
    attackBonus: z.number(), damageDice: z.string(), damageBonus: z.number(),
    damageType: z.string().nullable(), properties: names,
    range: z.object({ normal: z.number().optional(), long: z.number().optional() }).nullable(),
    isEquipped: z.boolean(),
  })).optional(),
  skillProficiencies: names.optional(), skillExpertise: names.optional(),
  savingThrowProficiencies: names.optional(), armorProficiencies: names.optional(),
  weaponProficiencies: names.optional(), toolProficiencies: names.optional(),
  toolExpertise: names.optional(), languages: names.optional(),
  resistances: names.optional(), visions: names.optional(), capabilities: names.optional(), warnings: names.optional(),
}).passthrough();
const wizardInput = z.object({
  version: z.union([z.literal(1), z.literal(2)]).optional(),
  raceId: z.string().optional(), backgroundId: z.string().optional(),
  classes: z.array(z.object({
    classId: z.string(), subclassId: z.string().optional(), level: z.number().int().min(1).max(20),
    hitDieRolls: z.array(z.number().int().min(0)).optional(),
  })).optional(),
  subraceId: z.string().optional(), enabledExpansionSources: names.optional(),
  customBackground: z.object({
    name: z.string().optional(), skillProficiencies: names.optional(), toolProficiencies: names.optional(),
    languages: names.optional(), featureBackgroundId: z.string().optional(), equipmentBackgroundId: z.string().optional(),
  }).nullable().optional(),
  abilityMode: z.enum(['pointbuy', 'dice', 'manual']).optional(),
  abilityScoresAreFinal: z.boolean().optional(), racialBonusMode: z.enum(['default', 'tasha']).optional(),
  characterName: z.string().optional(), playerName: z.string().optional(),
  gold: z.number().int().min(0).optional(), silver: z.number().int().min(0).optional(), copper: z.number().int().min(0).optional(),
  equipmentMode: z.enum(['package', 'free']).optional(),
  equipmentPackageChoices: z.record(z.string(), z.string()).optional(),
  equipmentCategoryChoices: z.record(z.string(), names).optional(),
  baseAbilityScores: scores.optional(),
  featureChoices: z.record(z.string(), z.array(z.object({
    id: z.string(), choiceId: z.string(), ownerType: z.string(), ownerId: z.string(),
    optionType: z.string(), classId: z.string().optional(), level: z.number().int().min(0),
    name_zh: z.string().nullable(), name_en: z.string(), metadata_json: jsonString.nullable(),
  }))).optional(),
  inventory: z.array(z.object({ instanceId: z.string().max(100).optional(), equipmentId: z.string(), customName: z.string().optional(), customWeight: z.number().nonnegative().nullable().optional(), itemDetailsJson: encodedJson(inventoryItemDetailsSchema).nullable().optional(), notes: z.string().nullable().optional(), quantity: z.number().int().positive(), isEquipped: z.boolean() })).optional(),
  levelChoices: z.array(z.object({ classId: z.string(), level: z.number().int().min(1).max(20), type: z.enum(['asi', 'feat']), abilityIncreases: scores.partial().optional(), featId: z.string().optional() })).optional(),
  customRacialBonuses: z.array(z.object({ ability: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']), bonus: z.number().int() })).optional(),
  selectedSpells: names.optional(), skillProficiencies: names.optional(),
}).passthrough();
const portraitDataUrl = z.string()
  .max(1_500_000)
  .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/);

export const characterClassDocumentSchema = z.object({
  class_id: z.string().min(1),
  subclass_id: z.string().min(1).nullable().optional(),
  level: z.number().int().min(1).max(20),
  hit_die_rolls: encodedJson(z.array(z.number().int().min(0))).nullable().optional(),
  spellcasting_ability: z.string().min(1).nullable().optional(),
});

export const characterLevelChoiceDocumentSchema = z.object({
  class_id: z.string().min(1),
  level: z.number().int().min(1).max(20),
  choice_type: z.enum(['asi', 'feat']),
  ability_scores_json: nullableJson.optional(),
  feat_id: z.string().min(1).nullable().optional(),
  notes: z.string().nullable().optional(),
});

export const characterFeatureDocumentSchema = z.object({
  feature_id: z.string().min(1).nullable().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  source_type: z.string().nullable().optional(),
  is_custom: z.number().int().min(0).max(1).optional(),
  level_gained: z.number().int().min(0).max(20).nullable().optional(),
});

export const characterRuleChoiceDocumentSchema = z.object({
  choice_id: z.string().min(1),
  option_type: z.string().min(1),
  option_id: z.string().min(1),
  owner_type: z.string().nullable().optional(),
  owner_id: z.string().nullable().optional(),
  class_id: z.string().nullable().optional(),
  level: z.number().int().min(0).max(20).optional(),
  name: z.string().nullable().optional(),
  metadata_json: nullableJson.optional(),
});

export const characterSpellDocumentSchema = z.object({
  spell_id: z.string().min(1),
  is_prepared: z.number().int().min(0).max(1).optional(),
  is_always_prepared: z.number().int().min(0).max(1).optional(),
  casting_origin: z.enum(['class', 'feature']).nullable().optional(),
  spellcasting_source: z.string().nullable().optional(),
  grant_owner_type: z.string().nullable().optional(),
  grant_owner_id: z.string().nullable().optional(),
});

export const characterInventoryDocumentSchema = z.object({
  item_details_json: encodedJson(inventoryItemDetailsSchema).nullable().optional(),
  instance_id: z.string().trim().min(1).max(100).nullable().optional(),
  equipment_id: z.string().min(1).nullable().optional(),
  custom_name: z.string().min(1).nullable().optional(),
  custom_weight: z.number().nonnegative().nullable().optional(),
  quantity: z.number().int().min(1).optional(),
  is_equipped: z.number().int().min(0).max(1).optional(),
  notes: z.string().nullable().optional(),
});

const characterPayloadShape = {
  name: z.string().trim().min(1).refine(validCharacterNameLength, 'character name is too long').optional(),
  portrait_data_url: portraitDataUrl.nullable().optional(),
  player_name: z.string().refine(validCharacterNameLength, 'player name is too long').nullable().optional(),
  rule_version: z.string().min(1).optional(),
  race_id: z.string().min(1).nullable().optional(),
  subrace_id: z.string().min(1).nullable().optional(),
  background_id: z.string().min(1).nullable().optional(),
  class_id: z.string().min(1).nullable().optional(),
  subclass_id: z.string().min(1).nullable().optional(),
  level: z.number().int().min(1).max(20).optional(),
  ability_scores_json: encodedJson(scores).optional(),
  custom_ability_scores_json: encodedJson(scores.partial()).nullable().optional(),
  max_hp: z.number().int().nullable().optional(),
  current_hp: z.number().int().nullable().optional(),
  life_status: z.enum(['alive', 'dying', 'stable', 'dead']).optional(),
  temp_hp: z.number().int().min(0).nullable().optional(),
  death_save_successes: z.number().int().min(0).max(3).optional(),
  death_save_failures: z.number().int().min(0).max(3).optional(),
  hit_dice_used: z.number().int().min(0).nullable().optional(),
  hit_dice_pools_json: encodedJson(z.record(z.string(), z.object({
    inactive: z.boolean().optional(),
    die: z.number().int().min(1).max(100), total: z.number().int().min(0).max(20), used: z.number().int().min(0).max(20),
  }))).nullable().optional(),
  proficiency_bonus: z.number().int().nullable().optional(),
  custom_proficiency_bonus: z.number().int().nullable().optional(),
  skill_prof_json: encodedJson(names).nullable().optional(),
  saving_throw_prof_json: encodedJson(names).nullable().optional(),
  armor_prof_json: encodedJson(names).nullable().optional(),
  weapon_prof_json: encodedJson(names).nullable().optional(),
  tool_prof_json: encodedJson(names).nullable().optional(),
  language_json: encodedJson(names).nullable().optional(),
  spellcasting_ability_id: z.string().min(1).nullable().optional(),
  spell_slots_total_json: encodedJson(counters).nullable().optional(),
  spell_slots_used_json: encodedJson(counters).nullable().optional(),
  pact_slots_used: z.number().int().min(0).optional(),
  feature_resources_json: encodedJson(resources).nullable().optional(),
  custom_traits_json: encodedJson(jsonObject).nullable().optional(),
  gold: z.number().int().min(0).optional(),
  silver: z.number().int().min(0).optional(),
  copper: z.number().int().min(0).optional(),
  notes: z.string().nullable().optional(),
  data_version: z.number().int().min(1).max(CHARACTER_DATA_VERSION).optional(),
  input_json: encodedJson(wizardInput).nullable().optional(),
  computed_snapshot_json: encodedJson(computedSnapshot).nullable().optional(),
  custom_overrides_json: encodedJson(z.record(z.string(), z.number())).nullable().optional(),
  combat_state_json: encodedJson(combatStateSchema).nullable().optional(),
  _classes: z.array(characterClassDocumentSchema).optional(),
  _level_choices: z.array(characterLevelChoiceDocumentSchema).optional(),
  _features: z.array(characterFeatureDocumentSchema).optional(),
  _rule_choices: z.array(characterRuleChoiceDocumentSchema).optional(),
  _spells: z.array(characterSpellDocumentSchema).optional(),
  _inventory: z.array(characterInventoryDocumentSchema).optional(),
};

export const characterPayloadSchema = z.object(characterPayloadShape)
  .superRefine((payload, context) => {
    // Older records may have only the main class_id (or no class metadata).
    // Their portable export includes an empty relation array.
    if (!payload._classes?.length) return;
    const total = payload._classes.reduce((sum, item) => sum + item.level, 0);
    if (total < 1 || total > 20) {
      context.addIssue({
        code: 'custom',
        path: ['_classes'],
        message: 'total character level must be between 1 and 20',
      });
    }
    if (payload.level !== undefined && payload.level !== total) {
      context.addIssue({
        code: 'custom',
        path: ['level'],
        message: 'level must equal the sum of class levels',
      });
    }
  });

function normalizeLegacyCopy(input: unknown) {
  if (input === null || typeof input !== 'object' || !('name' in input) || typeof input.name !== 'string') return input;
  const name = restoredCharacterName(input.name);
  return name === input.name ? input : withCharacterName(input, name);
}

export const characterExportDocumentSchema = z.object({
  format: z.literal(CHARACTER_EXPORT_FORMAT),
  version: z.union([z.literal(1), z.literal(CHARACTER_DATA_VERSION)]),
  exportedAt: z.string().optional(),
  character: z.preprocess(normalizeLegacyCopy, characterPayloadSchema),
});

const positiveInteger = z.number().int().positive();
const resourceId = z.string().trim().min(1).max(120).refine((id) => !['__proto__', 'constructor', 'prototype'].includes(id));
const runtimeActionSchemas = [
  z.object({ type: z.literal('takeDamage'), amount: positiveInteger, critical: z.boolean().optional() }),
  z.object({ type: z.literal('heal'), amount: positiveInteger }),
  z.object({ type: z.literal('gainTempHp'), amount: positiveInteger, replace: z.boolean().optional() }),
  z.object({ type: z.literal('clearTempHp') }),
  z.object({ type: z.literal('stabilize') }),
  z.object({ type: z.literal('revive'), hitPoints: positiveInteger }),
  z.object({
    type: z.literal('recordDeathSave'),
    outcome: z.enum(['success', 'failure', 'criticalSuccess', 'criticalFailure']),
  }),
  z.object({ type: z.literal('resetDeathSaves') }),
  z.object({ type: z.literal('spendSpellSlot'), pool: z.enum(['regular', 'created']), level: positiveInteger.max(9) }),
  z.object({ type: z.literal('spendSpellSlot'), pool: z.literal('pact') }),
  z.object({ type: z.literal('returnSpellSlot'), pool: z.enum(['regular', 'created']), level: positiveInteger.max(9) }),
  z.object({ type: z.literal('returnSpellSlot'), pool: z.literal('pact') }),
  z.object({ type: z.literal('spendHitDie'), healing: z.number().int().min(0), requestId: z.string().uuid().optional(), expectedRevision: positiveInteger.optional() }),
  z.object({ type: z.literal('spendHitDie'), classId: resourceId, roll: positiveInteger.max(100), requestId: z.string().uuid().optional(), expectedRevision: positiveInteger.optional() }),
  z.object({ type: z.literal('allocateHitDice'), used: z.record(z.string(), z.number().int().min(0).max(20)) }),
  z.object({ type: z.literal('useFeatureResource'), resourceId, amount: positiveInteger.optional() }),
  z.object({ type: z.literal('returnFeatureResource'), resourceId, amount: positiveInteger.optional() }),
  z.object({ type: z.literal('shortRest'),requestId:z.string().uuid().optional(),expectedRevision:z.number().int().positive().optional(),arcaneRecovery:arcaneRecoveryChoiceSchema.optional(), songOfRest: z.object({ roll: z.number().int().min(1).max(12).optional() }).optional() }).refine(action=>(!action.arcaneRecovery&&!action.requestId&&action.expectedRevision===undefined)||(!!action.requestId&&action.expectedRevision!==undefined),'Arcane Recovery needs a request ID and expected revision'),
  z.object({ type: z.literal('longRest'), endConcentration: z.boolean().optional(), recoverHitDice: z.record(z.string(), z.number().int().min(0).max(20)).optional(), requestId: z.string().uuid().optional(), expectedRevision: positiveInteger.optional() }),
] as const;

export const characterActionSchema = z.union([
  classCombatCommandSchema,
  ...runtimeActionSchemas,
  z.object({
    type: z.literal('configureResource'),
    resourceId,
    name: z.string().trim().min(1).max(120).optional(),
    max: positiveInteger,
    reset: z.enum(['short', 'long']),
  }),
  z.object({ type: z.literal('removeResource'), resourceId }),
  z.object({
    type: z.literal('setCurrency'),
    gold: z.number().int().min(0),
    silver: z.number().int().min(0),
    copper: z.number().int().min(0),
  }),
  z.object({ type: z.literal('adjustCurrency'), direction: z.enum(['income', 'expense']),
    gold: z.number().int().min(0), silver: z.number().int().min(0), copper: z.number().int().min(0) }),
  z.object({
    type: z.literal('addInventory'),
    itemDetails: inventoryItemDetailsSchema.nullable().optional(),
    equipmentId: z.string().trim().min(1).max(120).optional(),
    customName: z.string().trim().min(1).max(200).optional(),
    customWeight: z.number().nonnegative().nullable().optional(),
    quantity: positiveInteger,
    notes: z.string().max(1000).optional(),
  }).refine((action) => action.equipmentId || action.customName, {
    message: 'equipmentId or customName is required',
  }),
  z.object({
    type: z.literal('updateInventory'),
    equipmentId: z.string().trim().min(1).max(120).nullable().optional(),
    itemDetails: inventoryItemDetailsSchema.nullable().optional(),
    itemId: positiveInteger,
    customName: z.string().trim().min(1).max(200).nullable().optional(),
    customWeight: z.number().nonnegative().nullable().optional(),
    quantity: positiveInteger.optional(),
    isEquipped: z.boolean().optional(),
    notes: z.string().max(1000).nullable().optional(),
  }),
  z.object({ type: z.literal('removeInventory'), itemId: positiveInteger }),
  z.object({
    type: z.literal('setOverride'),
    key: z.enum(CHARACTER_OVERRIDE_KEYS),
    value: z.number().int().min(-1000).max(1000),
  }),
  z.object({ type: z.literal('resetOverride'), key: z.enum(CHARACTER_OVERRIDE_KEYS) }),
]);
