import {dimensionDoorArrival} from './dimension-door-state.js';
import { spellGlyphsSchema } from './spell-glyph-record.js';
import { spellSummonsSchema } from './spell-summon-state.js';
import { spellFaithfulHoundsSchema } from './spell-faithful-hound-state.js';
import {hasteStateSchema} from './haste-state.js';
import {longstriderStateSchema} from './longstrider-state.js';
import {movementStateSchema} from './movement-state.js';
import {inspirationSaveEvidence} from './inspiration-save-state.js';
import {saveSpellAdjustmentSchema} from './save-spell-adjustment-state.js';
import {bendLuckSaveEvidence} from './bend-luck-state.js';
import {incomingAttackEvidence} from './incoming-attack-state.js';
import { customAttackStateSchema } from './custom-attack-state.js';
import { initiativeStateSchema } from './initiative-state.js';
import { spellTempHpRecordsSchema, tempHpSourceSchema } from './temp-hp-state.js';
import { toolCheckEvidenceSchema } from './tool-check-state.js';
import { concentrationChecksSchema } from './concentration-check-state.js';
import { artificerStateSchema, geniusEvidenceSchema, geniusSaveWindowSchema } from './artificer-state.js';
import { wizardRitualsSchema } from './wizard-ritual-state.js';
import { wizardSpellStateSchema, emptyWizardSpells } from './wizard-spell-state.js';
import { wizardStateSchema } from './wizard-state.js';
import { foeSlayerSpellSourceSchema } from './foe-slayer-state.js';
import { foeSlayerEvidenceSchema } from './foe-slayer-state.js';
import { savedEnemySchema } from './ranger-enemy-state.js';
import { rangerEnemyStateSchema, enemyEvidenceSchema } from './ranger-enemy-state.js';
import { favoredFoeStateSchema, favoredFoeEvidenceSchema } from './favored-foe-state.js';
import { markAttackSnapshotSchema } from './mark-attack-state.js';
import { targetMarkSchema } from './target-mark-state.js';
import { spellSaveSessionsSchema } from './spell-save-state.js';
import { spellRollSessionsSchema } from './spell-roll-state.js';
import { spellCastsSchema } from './spell-cast-state.js';
import { spellTwinSessionsSchema } from './spell-twin-state.js';
import { emptySorcererState, sorcererStateSchema } from './sorcerer-state.js';
import { clericStateSchema, emptyClericState } from './cleric-state.js';
import { attackStateSchema, emptyAttackState } from './attack-state.js';
import { z } from 'zod';
import { markCheckEvidenceSchema, abilityChecksSchema } from './ability-check-state.js';
import { bardStateSchema, emptyBardState } from './bard-state.js';
import { selfEffectSchema } from './effect-state.js';
import { druidStateSchema, emptyDruidState } from './druid-state.js';
import {polymorphStateSchema} from './polymorph-state.js';

import { ABILITIES, dicePartSchema } from './dice-state.js';
export { ABILITIES, DAMAGE_TYPES, dicePartSchema } from './dice-state.js';
const id = z.string().min(1).max(160);
const bonus = z.number().int().min(-1000).max(1000);
export const weaponOptionsSchema = z.object({
  divineStrike: z.object({ featureId: id, damageType: z.enum(['weapon', 'radiant', 'cold', 'fire', 'lightning', 'thunder', 'poison', 'psychic', 'necrotic']) }).optional(),
  grip: z.enum(['one', 'two']).optional(),
  offhand: z.object({ otherWeaponId: z.string().min(1).max(160) }).optional(),
  delivery: z.enum(['melee', 'ranged']).optional(), ability: z.enum(['str', 'dex', 'int']).optional(),
  mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'), critical: z.boolean().default(false),
  sneak: z.boolean().default(false), allyNearby: z.boolean().default(false),
  psychic: z.boolean().default(false),
  flourish: z.object({ kind: z.enum(['defensive', 'slashing', 'mobile']), master: z.boolean().default(false) }).optional(),
  stunning: z.boolean().default(false),
  smite: z.object({ pool: z.enum(['regular', 'pact', 'created']), level: z.number().int().min(1).max(9), undeadOrFiend: z.boolean().default(false) }).optional(),
});
export const dicePresetSchema = z.object({
  id, name: z.string().trim().min(1).max(120),
  sourceType: z.enum(['weapon', 'spell', 'feature', 'custom']), sourceId: z.string().max(160),
  enabledParts: z.array(id).max(24).default([]),
  category: z.enum(['action', 'bonus', 'reaction', 'other']),
  attack: z.boolean(), attackAbility: z.enum(ABILITIES), attackProficiency: z.boolean(), attackBonus: bonus,
  parts: z.array(dicePartSchema).max(12),
  weaponOptions: weaponOptionsSchema.optional(),
}).refine((value) => value.sourceType === 'custom' || value.sourceId.length > 0)
  .refine((value) => new Set(value.parts.map((part) => part.id)).size === value.parts.length);
export const rollRecordSchema = z.object({
  inspirationSave:inspirationSaveEvidence.optional(),
  saveSpellAdjustments:z.array(saveSpellAdjustmentSchema).max(3).optional(),
  polymorphSaveId:z.string().uuid().optional(),
  externalSaveAdjustments:z.array(bendLuckSaveEvidence).max(40).optional(),
  incomingAttack:incomingAttackEvidence.optional(),
  d20Minimum:z.number().int().min(1).max(20).optional(),
  tableNaturalSave: z.literal(true).optional(),
  restoreBalanceId:z.string().uuid().optional(), psychicDefense:z.enum(['charmed','frightened']).optional(),
  favoredByGods: z.object({originalId:z.string().uuid(),dice:z.array(z.number().int().min(1).max(4)).length(2),bonus:z.number().int().min(2).max(8),dc:z.number().int().nullable(),outcome:z.enum(['pending','passed','failed'])}).optional(),
  spellDomain: z.object({castId: z.string().uuid(), index: z.number().int().min(0).max(39), damageId: z.string().uuid()}).optional(),
  customAttackId: z.string().uuid().optional(),
  tool: toolCheckEvidenceSchema.optional(),
  geniusSaveWindow: geniusSaveWindowSchema.optional(),
  genius: geniusEvidenceSchema.optional(),
  foeSlayer: foeSlayerEvidenceSchema.optional(),
  favoredEnemy: enemyEvidenceSchema.optional(),
  favoredFoe: favoredFoeEvidenceSchema.optional(),
  spellPreset: z.object({ castId: z.string().uuid(), id: z.string().min(1).max(160), name: z.string().min(1).max(120) }).optional(),
  markCheck: markCheckEvidenceSchema.optional(),
  markAttack: markAttackSnapshotSchema.optional(),
  weaponDamageOf: z.string().uuid().optional(),
  weaponSequence: z.object({ id: z.string().uuid(), source: z.enum(['action', 'magic', 'priest', 'guardian', 'missile']), index: z.number().int().min(0).max(3) }).optional(),
  target: z.string().max(100).optional(),
  sourceActionId: z.string().max(170).optional(),
  spellLevel: z.number().int().min(0).max(9).optional(),
  adjustmentOf: id.optional(),
  targetDamage: z.object({ target: z.string().max(100), base: z.number().int(), total: z.number().int(),
    groups: z.array(z.object({ type: z.string().max(40), base: z.number().int(), total: z.number().int(), resistant: z.boolean(), immune: z.boolean() })).max(20),
  }).optional(),
  id, name: z.string().max(180), nameEn: z.string().max(180).optional(), at: z.string().datetime(), kind: z.enum(['attack', 'damage']),
  purpose: z.enum(['healing', 'check', 'save', 'reduction', 'hp-loss']).optional(),
  magicalAttack: z.boolean().optional(),
  formula: z.string().max(2000), total: z.number().int(), manual: z.boolean(),
  mode: z.enum(['normal', 'advantage', 'disadvantage']), critical: z.boolean(),
  rows: z.array(z.object({ name: z.string().max(200), nameEn: z.string().max(200).optional(), damageType: z.string().max(40),
    operation: z.enum(['add', 'subtract']).optional(),
    maximized: z.boolean().optional(),
    dice: z.array(z.number().int().min(1).max(100)).max(100), bonus: z.number().int().min(-100000).max(100000), total: z.number().int() })).max(40),
});
const monkCombatStateSchema = z.object({
  bonusUsed: z.boolean().default(false), dodge: z.boolean().default(false),
  step: z.enum(['dash', 'disengage']).nullable().default(null),
  sequence: z.object({ id: z.string().uuid(), source: z.enum(['martial-arts', 'flurry-of-blows']),
    strikes: z.array(z.object({ markAttack: markAttackSnapshotSchema.optional(), attackId: z.string().uuid().nullable(), damageId: z.string().uuid().nullable(),
      outcome: z.enum(['pending', 'hit', 'miss', 'critical']).default('pending') })).min(1).max(2),
  }).nullable().default(null),
  stuns: z.array(z.object({ id: z.string().uuid(), target: z.string().max(100), dc: z.number().int(),
    save: z.enum(['pending', 'failed']), endsRemaining: z.number().int().min(1).max(2),
    roll: z.object({id: z.string().uuid(), dice: z.array(z.number().int().min(1).max(20)).min(1).max(2),
      mode: z.enum(['normal', 'advantage', 'disadvantage']), bonus: z.number().int(), total: z.number().int()}).optional(),
  })).max(40).default([]),
  emptyBodyRounds: z.number().int().min(0).max(10).default(0),
  missile: z.object({ markAttack: markAttackSnapshotSchema.optional(), id: z.string().uuid(), weaponId: z.string().max(160).nullable(),
    attackId: z.string().uuid().nullable(), damageId: z.string().uuid().nullable(),
    outcome: z.enum(['pending', 'hit', 'miss', 'critical']),
  }).nullable().default(null),
});
export const emptyMonkCombatState = () => monkCombatStateSchema.parse({});
const classStateSchema = z.object({
  haste:hasteStateSchema.optional(),
  longstrider:longstriderStateSchema.optional(),
  movement: movementStateSchema.optional(),
  customAttacks: customAttackStateSchema.optional(),
  artificer: artificerStateSchema,
  concentrationChecks: concentrationChecksSchema,
  wizardRituals: wizardRitualsSchema, wizardSpells: wizardSpellStateSchema, wizard: wizardStateSchema,
  foeSlayerWindows: z.array(z.object({spell:foeSlayerSpellSourceSchema.optional(),roll:rollRecordSchema,attack:markAttackSnapshotSchema,enemies:z.array(savedEnemySchema).max(3),closed:z.boolean(),adjustmentId:z.string().uuid().nullable(),weaponId:z.string(),attackId:z.string().uuid().nullable()})).max(40).default([]),
  rangerEnemies: rangerEnemyStateSchema,
  favoredFoe: favoredFoeStateSchema.nullable().default(null),
  targetMark: targetMarkSchema.nullable().default(null),
  druid: druidStateSchema.default(emptyDruidState),
  polymorph: polymorphStateSchema.optional(),
  abilityChecks: abilityChecksSchema,
  dimensionDoorArrivals:z.array(dimensionDoorArrival).max(40).optional(),
  spellCasts: spellCastsSchema, spellGlyphs: spellGlyphsSchema, spellSummons: spellSummonsSchema, spellSaves: spellSaveSessionsSchema, spellRolls: spellRollSessionsSchema, spellTwins: spellTwinSessionsSchema,
  spellFaithfulHounds: spellFaithfulHoundsSchema,
  sorcerer: sorcererStateSchema.default(emptySorcererState),
  attacks: attackStateSchema.default(emptyAttackState),
  twoWeapon: z.object({ markAttack: markAttackSnapshotSchema.optional(), id: z.string().uuid(), weaponId: id, otherWeaponId: id,
    attackId: z.string().uuid().nullable(), damageId: z.string().uuid().nullable(),
    attackAbility: z.enum(['str', 'dex', 'int']), delivery: z.enum(['melee', 'ranged']), expired: z.boolean().default(false),
    natural: z.number().int().min(1).max(20).nullable() }).nullable().default(null),
  spellTiming: z.object({ bonus: z.boolean(), other: z.boolean() }).default({ bonus: false, other: false }),
  turn: z.number().int().min(1), usedThisTurn: z.array(id).max(40),
  ownTurn: z.boolean().default(true), attackedThisTurn: z.boolean().default(false),
  reactionUsed: z.boolean().default(false),
  monk: monkCombatStateSchema.default(emptyMonkCombatState),
  bard: bardStateSchema.default(emptyBardState),
  cleric: clericStateSchema.default(emptyClericState),
  effects: z.object({
    rage: z.object({ roundsLeft: z.number().int().min(1).max(10), sustained: z.boolean() }).nullable(),
    reckless: z.boolean(), recklessAttackEnded: z.boolean().optional(), relentlessUses: z.number().int().min(0).max(100),
  }).default(() => ({ rage: null, reckless: false, relentlessUses: 0 })),
  requests: z.array(z.string().uuid()).max(64),
  events: z.array(z.object({ id, name: z.string().max(120), nameEn: z.string().max(120),
    summary: z.string().max(500), summaryEn: z.string().max(500), at: z.string().datetime() })).max(20),
});
export const emptyClassCombatState = () => ({ concentrationChecks: [], artificer: artificerStateSchema.parse({}), wizardRituals: [], wizardSpells: emptyWizardSpells(), wizard: {day:1,arcaneUsedDay:null,recoveries:[]}, foeSlayerWindows: [], rangerEnemies: {choices: []}, favoredFoe: null, targetMark: null, druid: emptyDruidState(), abilityChecks: [], spellCasts: [], spellGlyphs: [], spellSummons: [], spellFaithfulHounds: [], spellSaves: [], spellRolls: [], spellTwins: [], sorcerer: emptySorcererState(), cleric: emptyClericState(), attacks: emptyAttackState(), twoWeapon: null, spellTiming: { bonus: false, other: false }, turn: 1, usedThisTurn: [], requests: [], events: [], ownTurn: true, attackedThisTurn: false, reactionUsed: false, monk: emptyMonkCombatState(), bard: emptyBardState(),
  effects: { rage: null, reckless: false, relentlessUses: 0 } });
export const combatStateSchema = z.object({
  turnMode: z.enum(['manual', 'tracked']).default('manual'),
  initiative: initiativeStateSchema.optional(),
  version: z.literal(1), presets: z.array(dicePresetSchema).max(40),
  notes: z.array(z.object({ id, at: z.string().datetime(), text: z.string().trim().min(1).max(300) })).max(20).optional(),
  tempHpSource: tempHpSourceSchema.optional(),
  spellTempHp: spellTempHpRecordsSchema.optional(),
  favorites: z.array(id).max(160), favoritesConfigured: z.boolean().default(false), history: z.array(rollRecordSchema).max(20),
  concentration: z.string().max(160),
  concentrationCastId: z.string().uuid().nullable().default(null),
  concentrationElapsedSeconds: z.number().int().min(0).max(1000000000).default(0),
  selfEffects: z.array(selfEffectSchema).max(40).default([]),
  classState: classStateSchema.default(emptyClassCombatState),
}).refine((value) => new Set(value.presets.map((preset) => preset.id)).size === value.presets.length)
  .refine((value) => new Set(value.selfEffects.map((effect) => effect.id)).size === value.selfEffects.length);
export type DicePart = z.infer<typeof dicePartSchema>;
export type DicePreset = z.infer<typeof dicePresetSchema>;
export type RollRecord = z.infer<typeof rollRecordSchema>;
export type CombatState = z.infer<typeof combatStateSchema>;
export const emptyCombatState = (): CombatState => ({ turnMode: 'manual', version: 1, presets: [], favorites: [], favoritesConfigured: false, history: [], concentration: '', concentrationCastId: null, concentrationElapsedSeconds: 0, selfEffects: [], classState: emptyClassCombatState() });
export function rollKindLabel(record: RollRecord, zh: boolean) {
  if (record.purpose === 'hp-loss') return zh ? '生命流失' : 'Hit point loss';
  return record.purpose === 'healing' ? zh ? '治疗' : 'Healing' : record.purpose === 'check' ? zh ? '检定' : 'Check'
    : record.purpose === 'save' ? zh ? '豁免' : 'Saving throw'
    : record.purpose === 'reduction' ? zh ? '减伤' : 'Damage reduction'
    : record.kind === 'attack' ? zh ? '命中' : 'Attack' : zh ? '伤害' : 'Damage';
}

const recentCombatStates = new Map<string, CombatState>();
const recentCombatStateLimit = 4;

function freezeCombatSnapshot(value: unknown): void {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
  for (const child of Object.values(value)) freezeCombatSnapshot(child);
  Object.freeze(value);
}

/** Share validated snapshots for projections. Use readCombatState before editing. */
export function inspectCombatState(json?: string | null): Readonly<CombatState> {
  if (!json) return emptyCombatState();
  const cached = recentCombatStates.get(json);
  if (cached) return cached;
  try {
    const state = combatStateSchema.parse(JSON.parse(json));
    freezeCombatSnapshot(state);
    recentCombatStates.set(json, state);
    if (recentCombatStates.size > recentCombatStateLimit) {
      const oldest = recentCombatStates.keys().next().value;
      if (oldest !== undefined) recentCombatStates.delete(oldest);
    }
    return state;
  } catch {
    return emptyCombatState();
  }
}

export function readCombatState(json?: string | null): CombatState {
  return json ? structuredClone(inspectCombatState(json)) : emptyCombatState();
}
