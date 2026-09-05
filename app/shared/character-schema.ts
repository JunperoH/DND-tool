import { z } from 'zod';
import {
  CHARACTER_DATA_VERSION,
  CHARACTER_EXPORT_FORMAT,
} from './character-document.js';
import { CHARACTER_OVERRIDE_KEYS } from './character-action.js';

const jsonString = z.string().refine((value) => {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}, 'must be valid JSON');

const nullableJson = jsonString.nullable();
const portraitDataUrl = z.string()
  .max(1_500_000)
  .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/);

export const characterClassDocumentSchema = z.object({
  class_id: z.string().min(1),
  subclass_id: z.string().min(1).nullable().optional(),
  level: z.number().int().min(1).max(20),
  hit_die_rolls: nullableJson.optional(),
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
  equipment_id: z.string().min(1).nullable().optional(),
  custom_name: z.string().min(1).nullable().optional(),
  quantity: z.number().int().min(1).optional(),
  is_equipped: z.number().int().min(0).max(1).optional(),
  notes: z.string().nullable().optional(),
});

const characterPayloadShape = {
  name: z.string().trim().min(1).max(200).optional(),
  portrait_data_url: portraitDataUrl.nullable().optional(),
  player_name: z.string().max(200).nullable().optional(),
  rule_version: z.string().min(1).optional(),
  race_id: z.string().min(1).nullable().optional(),
  subrace_id: z.string().min(1).nullable().optional(),
  background_id: z.string().min(1).nullable().optional(),
  class_id: z.string().min(1).nullable().optional(),
  subclass_id: z.string().min(1).nullable().optional(),
  level: z.number().int().min(1).max(20).optional(),
  ability_scores_json: jsonString.optional(),
  custom_ability_scores_json: nullableJson.optional(),
  max_hp: z.number().int().nullable().optional(),
  current_hp: z.number().int().nullable().optional(),
  temp_hp: z.number().int().min(0).nullable().optional(),
  death_save_successes: z.number().int().min(0).max(3).optional(),
  death_save_failures: z.number().int().min(0).max(3).optional(),
  hit_dice_used: z.number().int().min(0).nullable().optional(),
  proficiency_bonus: z.number().int().nullable().optional(),
  custom_proficiency_bonus: z.number().int().nullable().optional(),
  skill_prof_json: nullableJson.optional(),
  saving_throw_prof_json: nullableJson.optional(),
  armor_prof_json: nullableJson.optional(),
  weapon_prof_json: nullableJson.optional(),
  tool_prof_json: nullableJson.optional(),
  language_json: nullableJson.optional(),
  spellcasting_ability_id: z.string().min(1).nullable().optional(),
  spell_slots_total_json: nullableJson.optional(),
  spell_slots_used_json: nullableJson.optional(),
  pact_slots_used: z.number().int().min(0).optional(),
  feature_resources_json: nullableJson.optional(),
  custom_traits_json: nullableJson.optional(),
  gold: z.number().int().min(0).optional(),
  silver: z.number().int().min(0).optional(),
  copper: z.number().int().min(0).optional(),
  notes: z.string().nullable().optional(),
  data_version: z.number().int().min(1).optional(),
  input_json: nullableJson.optional(),
  computed_snapshot_json: nullableJson.optional(),
  custom_overrides_json: nullableJson.optional(),
  _classes: z.array(characterClassDocumentSchema).optional(),
  _level_choices: z.array(characterLevelChoiceDocumentSchema).optional(),
  _features: z.array(characterFeatureDocumentSchema).optional(),
  _rule_choices: z.array(characterRuleChoiceDocumentSchema).optional(),
  _spells: z.array(characterSpellDocumentSchema).optional(),
  _inventory: z.array(characterInventoryDocumentSchema).optional(),
};

export const characterPayloadSchema = z.object(characterPayloadShape)
  .superRefine((payload, context) => {
    if (!payload._classes) return;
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

export const characterExportDocumentSchema = z.object({
  format: z.literal(CHARACTER_EXPORT_FORMAT),
  version: z.union([z.literal(1), z.literal(CHARACTER_DATA_VERSION)]),
  exportedAt: z.string().optional(),
  character: characterPayloadSchema,
});

const positiveInteger = z.number().int().positive();
const resourceId = z.string().trim().min(1).max(120);
const runtimeActionSchemas = [
  z.object({ type: z.literal('takeDamage'), amount: positiveInteger }),
  z.object({ type: z.literal('heal'), amount: positiveInteger }),
  z.object({ type: z.literal('gainTempHp'), amount: positiveInteger }),
  z.object({
    type: z.literal('recordDeathSave'),
    outcome: z.enum(['success', 'failure', 'criticalSuccess', 'criticalFailure']),
  }),
  z.object({ type: z.literal('resetDeathSaves') }),
  z.object({ type: z.literal('spendSpellSlot'), pool: z.literal('regular'), level: positiveInteger.max(9) }),
  z.object({ type: z.literal('spendSpellSlot'), pool: z.literal('pact') }),
  z.object({ type: z.literal('spendHitDie'), healing: positiveInteger }),
  z.object({ type: z.literal('useFeatureResource'), resourceId }),
  z.object({ type: z.literal('shortRest') }),
  z.object({ type: z.literal('longRest') }),
] as const;

export const characterActionSchema = z.union([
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
  z.object({
    type: z.literal('addInventory'),
    equipmentId: z.string().trim().min(1).max(120).optional(),
    customName: z.string().trim().min(1).max(200).optional(),
    quantity: positiveInteger,
    notes: z.string().max(1000).optional(),
  }).refine((action) => action.equipmentId || action.customName, {
    message: 'equipmentId or customName is required',
  }),
  z.object({
    type: z.literal('updateInventory'),
    itemId: positiveInteger,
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
