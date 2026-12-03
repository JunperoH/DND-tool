import {resolveDimensionDoorScene} from './dimension-door-scene.js';
import { manualActionState } from './manual-combat.js';
import { manualEffectSelection, resolveManualEffect } from './manual-effects.js';
import {dimensionDoorCompanionSelection,dimensionDoorSceneSelection,dimensionDoorMigrationSelection} from './dimension-door-state.js';
import {prepareDimensionDoorCompanion} from './dimension-door-companion.js';
import {planDimensionDoor} from './dimension-door.js';
import {effectiveCreatureSize,sizeCapacityRatio} from './creature-size.js';
import {recordLocalTeleport} from './planar-teleport.js';
import {hasteSelections,receiveHaste,endRecordedHaste,resolveHasteUtility} from './haste-actions.js';
import {hasteLethargy,finishHasteTurn,reconcileHasteConcentration} from './haste-state.js';
import {dashSelection,standSelection,resolveDash,resolveStand} from './movement-actions.js';
import {longstriderSelections} from './longstrider-state.js';
import {resolveLongstrider} from './longstrider.js';
import {ordinaryMovementSelection,resolveOrdinaryMovement} from './ordinary-movement.js';
import {pendingReincarnation} from './reincarnation.js';
import {polymorphSaveActionIssue} from './surge-polymorph-save.js';
import {glowOwnTurnEnd} from './surge-glow.js';
import {endAstralTurn} from './surge-astral.js';
import {grantMovementDash} from './movement-budget.js';
import {endGreaseTurn} from './surge-grease.js';
import {startSelfConfusionTurn,endSelfConfusionTurn,selfConfusionTurnIssue} from './self-confusion.js';
import {closeSurgeActions} from './surge-actions.js';
import {endSurgePlant} from './wild-surge-state.js';
import {startRecurringSurge} from './wild-surge.js';
import {cavalcadeSelections,isCavalcade} from './clockwork-cavalcade-state.js';
import {resolveCavalcade} from './clockwork-cavalcade.js';
import {activeTrance} from './trance-order-state.js';
import {incomingAttackSelection} from './incoming-attack-state.js';
import {rollIncomingAttack} from './incoming-attacks.js';
import {balanceSelections,isBalanceSelection} from './restore-balance-state.js';
import {resolveBalance} from './restore-balance.js';
import {bastionCreate,bastionExternal} from './bastion-law-state.js';
import {createBastion,spendBastion} from './bastion-law.js';
import {clockworkSpellRules,hasClockworkMagic} from './clockwork-spells.js';
import {implosionSelections,isImplosionSelection} from './warping-implosion-state.js';
import {resolveImplosion} from './warping-implosion.js';
import {fleshSelections} from './revelation-flesh-state.js';
import {isFleshSelection,resolveFlesh} from './revelation-flesh.js';
import {psionicReplaceSelection,clockworkReplaceSelection,clockworkManifestSelection} from './psionic-learning-state.js';
import {replacePsionicSpell} from './psionic-learning.js';
import {hasPsionicSpells} from './psionic-spells.js';
import {speechSelections,isSpeechSelection} from './telepathic-speech-state.js';
import {resolveSpeech} from './telepathic-speech.js';
import {surgeSelections,isSurgeSelection} from './wild-surge-state.js';
import {resolveSurge,closeSurgeWindow} from './wild-surge.js';
import {tidesSelection,armTides} from './tides-chaos.js';
import {bendLuckSelections,isBendLuckSelection} from './bend-luck-state.js';
import {resolveBendLuck} from './bend-luck.js';
import {shadowTransformSelections} from './shadow-transform-state.js';
import {activeUmbral,isShadowTransformSelection,resolveShadowTransform} from './shadow-transform.js';
import {houndSelections} from './hound-state.js';
import {isHoundSelection,resolveHound} from './hounds.js';
import {shadowDarknessTime} from './shadow-magic-state.js';
import {windSoulTime} from './wind-soul-state.js';
import {furySelections,isFurySelection} from './storm-fury-state.js';
import {resolveStormFury} from './storm-fury.js';
import {tempestuousAfterSchema} from './tempestuous-state.js';
import {finishTempestuousMagic} from './tempestuous-magic.js';
import {presenceSelections,isPresenceSelection} from './draconic-presence-state.js';
import {resolvePresence} from './draconic-presence.js';
import {affinityTimeSchema} from './elemental-affinity-state.js';
import {alliedHealingSelections,isAlliedHealing,resolveAlliedHealing} from './allied-healing.js';
import {healingSelections,isHealingSelection,resolveSpellHealing} from './spell-healing.js';
import {favoredWeaponSelection,resolveFavoredWeapon} from './sorcerer-favored-weapon.js';
import {favoredDeathSelections,isFavoredDeathSelection,resolveFavoredDeath} from './sorcerer-death.js';
import { favoredSpellAttackSelectionSchema, resolveFavoredSpellAttack, favoredSaveSelectionSchema, resolveFavoredSave } from './sorcerer-favored.js';
import { BLESSING_FEATURES, blessingSelectionSchema, ownsWarlockBlessing, resolveWarlockBlessing } from './warlock-blessing.js';
import { customAttackSelections } from './custom-attack-state.js';
import { resolveCustomAttack, resolveCustomAttackResult, applyCustomAttackResult, resetCustomAttackCosts, customAttacks } from './custom-attacks.js';
import { glimmerSelectionSchemas } from './infiltrator-glimmer-state.js';
import { declineGlimmerBonus, confirmGlimmerBonusApplied, confirmGlimmerDamage, rollGlimmerExternal, resolveGlimmerExternalHit } from './infiltrator-glimmer.js';
import { guardianSelectionSchemas } from './perfected-guardian-state.js';
import { activateGuardian, applyGuardianPull, closeGuardianWindows } from './perfected-guardian.js';
import { guardianStrikeSchema, resolveGuardianStrike } from './guardian-weapon.js';
import { rollInitiative, syncInitiativeResults, closeInitiative, initiativeTurnBoundary, currentInitiative, isSurprised } from './initiative.js';
import { rollInitiativeSelectionSchema, closeInitiativeSelectionSchema } from './initiative-state.js';
import { recordBootsPosition, teleportWindingPath, WINDING_PATH } from './winding-path.js';
import { attuneInfusion, endInfusionAttunement } from './infusion-attunement.js';
import { attuneInfusionSelectionSchema, endInfusionAttunementSelectionSchema, recordBootsPositionSelectionSchema, windingPathSelectionSchema } from './infusion-attunement-state.js';
import { CLASS_BONUS_SPENT, DEFENSIVE_FIELD, activateDefensiveField, syncDefensiveField, reconcileDefensiveField } from './defensive-field.js';
import { ARMOR_MODEL, ARCANE_ARMOR, arcaneArmorSelections } from './arcane-armor-state.js';
import { armorWeaponById, chooseArmorModel, expireArmorThunder } from './armor-model.js';
import { arcaneArmor, createArcaneArmor, requireArmorAction, reconcileArcaneArmor } from './arcane-armor.js';
import { activeRitual } from './ritual-progress.js';
import { artificerRitualSelections } from './artificer-ritual-state.js';
import { startArtificerRitual, requireArtificerRitual, consumeArtificerRitualMaterials, reconcileArtificerRitual } from './artificer-rituals.js';
import { artificerCantripSelectionSchema } from './artificer-cantrip-state.js';
import { learnArtificerCantrips } from './artificer-cantrips.js';
import { artificerPrepareSelectionSchema } from './artificer-preparation-state.js';
import { prepareArtificerSpells } from './artificer-preparation.js';
import { MAGICAL_TINKERING, tinkeringSelections } from './tinkering-state.js';
import { resolveTinkering } from './magical-tinkering.js';
import { restoreInfusionDawn } from './mind-sharpener.js';
import { concentrationCheckSelections } from './concentration-check-state.js';
import { isConcentrationSelection, reconcileConcentrationLife, requireConcentrationResolved, resolveConcentrationCheck } from './concentration-checks.js';
import { geniusSelectionSchema, geniusAfterSelectionSchema, resolveGenius, resolveGeniusAfter, closeGeniusSaveWindows } from './artificer-genius.js';
import { FLASH_OF_GENIUS } from './artificer-state.js';
import { INFUSE_ITEM, infuseItemSelectionSchema, infusionTimeSelectionSchema, infusionDawnSelectionSchema, type InfusionSplit } from './infusion-state.js';
import { resolveInfusion, reconcileInfusions } from './artificer-infusions.js';
import { consumeRitualMaterials,type InventoryConsumption } from './ritual-materials.js';
import { wizardRitualSelections } from './wizard-ritual-state.js';
import { activeWizardRitual, startWizardRitual, requireWizardRitual, reconcileWizardRitualOwnership } from './wizard-rituals.js';
import { wizardSpellSelectionSchema, wizardPrepareSelectionSchema } from './wizard-spell-state.js';
import { configureWizardSpells, prepareWizardSpells } from './wizard-spells.js';
import { advanceCombatTime } from './combat-time.js';
import { wizardSelectionSchemas } from './wizard-state.js';
import { startWizardDay } from './wizard-recovery.js';
import { foeSlayerSelectionSchemas } from './foe-slayer-state.js';
import { resolveFoeSlayerAfter,closeFoeSlayerRoll } from './foe-slayer.js';
import { configureEnemySchema, configureFavoredEnemy, ownsFavoredEnemy } from './ranger-enemies.js';
import { FAVORED_ENEMY_FEATURES } from './ranger-feature-choice.js';
import { ownsFavoredFoe, reconcileFavoredFoe } from './favored-foe.js';
import { FAVORED_FOE } from './ranger-feature-choice.js';
import { isTargetMarkSelection, targetMarkSelectionSchemas, resolveTargetMark, reconcileTargetMark, type TargetMarkCommand } from './target-marks.js';
import { setConcentration } from './concentration.js';
import { savingThrowSchema, saveRerollShape, ownSaveRoll, rerollOwnSave } from './saving-throws.js';
import { naturalSaveOutcome, savePassed } from './d20-outcome.js';
import { projectDruidCharacter } from './druid-view.js';
import {originalPolymorphCharacter} from './polymorph-view-state.js';
import {polymorphActionIssue} from './polymorph-actions.js';
import { completeTabletopFormResults, druidSelectionSchemas, druidProfiles, druidFeatureMatches, druidFollowups, isDruidSelection, resolveDruid } from './druid-combat.js';
import { reconcileDruidLife, syncDruidRuntime } from './druid-runtime.js';
import { advanceWildShapeLife } from './character-runtime.js';
import type { WildShapeForm } from './wild-shape-forms.js';
import { MAGICAL_GUIDANCE, closeAbilityCheckWindows, checkFollowups, checkSelectionSchemas, isCheckBookkeeping, isCheckSelection, resolveAbilityCheck } from './ability-checks.js';
import { spellRollFollowups, spellRollSelectionSchemas, isSpellRollSelection, resolveSpellRolls, retireOldSpellRoll } from './spell-rolls.js';
import { completeTabletopSpellResults, spellSaveFollowups, spellSaveSelectionSchemas, isSpellSaveSelection, resolveSpellSaves } from './spell-saves.js';
import { tableSaveTargetLimit } from './spell-save-repeat.js';
import { resolveSpellCast, spellCastSelectionSchema } from './spell-casting.js';
import { isSpellGlyphSelection, resolveSpellGlyph, spellGlyphSelections, spellGlyphFollowups } from './spell-glyph.js';
import { isSpellSummonSelection, resolveSpellSummon, spellSummonSelections, spellSummonFollowups } from './spell-summons.js';
import { isSpellWardSelection, resolveSpellWard, spellWardSelections, spellWardFollowups } from './spell-wards.js';
import { isSpellFaithfulHoundSelection, resolveSpellFaithfulHound, spellFaithfulHoundSelections } from './spell-faithful-hound.js';
import { spellFaithfulHoundTurnStart } from './spell-faithful-hound-state.js';
import { reconcileSpellTempHp, startHeroismTurn } from './spell-temp-hp.js';
import { sorcererProfiles, sorcererSelectionSchemas, sorcererFeatureMatches, isSorcererSelection, resolveSorcerer } from './sorcerer-combat.js';
import { spellPoolName } from './spell-slots.js';
import { clericBattleProfiles, clericBattleSelectionSchemas, clericBattleFeatureMatches, clericBattleFollowups, isClericBattleSelection, resolveClericBattle } from './cleric-battle.js';
import { domainProfiles, domainSelectionSchemas, domainFeatureMatches, domainFollowups, isDomainSelection, resolveDomain } from './cleric-domains.js';
import { closeAttackWindow } from './cleric-domain-effects.js';
import { isDivineStrikeFeature } from './cleric-weapons.js';
import { clericProfiles, clericSelectionSchemas, clericFeatureMatches, clericFollowups, isClericSelection, resolveCleric } from './cleric-combat.js';
import { clericOwnTurnEnd } from './cleric-state.js';
import { attackSelectionSchemas, isAttackSelection, resolveAttackAction } from './attack-actions.js';
import { emptyAttackState } from './attack-state.js';
import { creationProfiles, creationSelectionSchemas, creationFeatureMatches, isCreationSelection, resolveCreation } from './bard-creation.js';
import { creationTurnBoundary, closeDancingReaction } from './creation-state.js';
import { glamourProfiles, glamourSelectionSchemas, glamourFeatureMatches, isGlamourSelection, resolveGlamour } from './bard-glamour.js';
import { closeGlamourMovement } from './glamour-state.js';
import { bardCollegeProfiles, bardCollegeSelectionSchemas, bardCollegeFeatureMatches, isBardCollegeSelection, resolveBardCollege } from './bard-colleges.js';
import { bardSocialProfiles, bardSocialSelectionSchemas, bardSocialFeatureMatches, isBardSocialSelection, resolveBardSocial, advanceBardTime } from './bard-social.js';
import { bardWeaponProfiles, type BardWeaponAbility, BLADE_FLOURISH, PSYCHIC_BLADES } from './bard-weapons.js';
import { bardProfiles, bardSelectionSchemas, isBardSelection, resolveBardCombat } from './bard-combat.js';
import { z } from 'zod';
import { druidSpecialTurnStart } from './druid-special-effects.js';
import { druidTraitTurnStart } from './druid-trait-state.js';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, combatStateSchema, type CombatState, type RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { classLevel, hasCombatFeature, isRaging, wearsHeavyArmor, combatPactLevel, parseCombatJson as parse } from './combat-character.js';
import { resolveWeaponRoll, weaponRollSelectionSchema } from './weapon-combat.js';
import { UNARMED_STRIKE, unarmedStrike } from './martial-arts.js';
import { isMonkSelection, monkCombatProfiles, monkSelectionSchemas, resolveMonkCombat } from './monk-combat.js';
import { receiveDamageSchema, resolveIncomingDamage } from './incoming-damage.js';
import { defenseProfiles, defenseSelectionSchemas, isDefenseSelection, resolveDefenseCombat } from './defensive-combat.js';
import { conditionSelectionSchemas, isConditionSelection, resolveConditionCombat, restorativeProfiles } from './condition-combat.js';
import { advanceSelfEffects, attackConditionMode, applyConditionConsequences, automaticallyFailsSave, cannotAct, curableSelfEffects } from './conditions.js';
import { effectIdSchema } from './effect-state.js';
export { classLevel, combatAbilityModifier, combatSaveBonus } from './combat-character.js';

const ability = z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']);
const target = z.string().trim().min(1).max(100);
const weaponHit = { weaponId: z.string().min(1).max(160), hit: z.literal(true), critical: z.boolean(),
  target, damage: z.number().int().min(0).max(100000).optional() };
export const classCombatSelectionSchema = z.discriminatedUnion('ability', [
  ...hasteSelections, ...longstriderSelections, dashSelection, standSelection, ordinaryMovementSelection, affinityTimeSchema, blessingSelectionSchema, ...arcaneArmorSelections, ...tinkeringSelections, infuseItemSelectionSchema, infusionTimeSelectionSchema, infusionDawnSelectionSchema,
  ...concentrationCheckSelections, geniusSelectionSchema, geniusAfterSelectionSchema,
  ...wizardRitualSelections, ...artificerRitualSelections,
  weaponRollSelectionSchema,
  ...targetMarkSelectionSchemas,
  ...foeSlayerSelectionSchemas, ...wizardSelectionSchemas, wizardSpellSelectionSchema, wizardPrepareSelectionSchema, artificerPrepareSelectionSchema, artificerCantripSelectionSchema,
  configureEnemySchema,
  z.object({ ability: z.literal('end-favored-foe'), markId: z.string().uuid() }),
  ...attackSelectionSchemas,
  ...checkSelectionSchemas,
  savingThrowSchema, favoredSaveSelectionSchema, favoredSpellAttackSelectionSchema,
  ...druidSelectionSchemas,
  ...cavalcadeSelections, incomingAttackSelection,
  z.object({ability:z.literal('trance-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)}),
  z.object({ability:z.literal('wild-surge-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)}),
  ...balanceSelections, bastionCreate, bastionExternal, ...implosionSelections, ...fleshSelections, psionicReplaceSelection, clockworkReplaceSelection, clockworkManifestSelection, ...speechSelections, ...surgeSelections, tidesSelection, ...bendLuckSelections, ...shadowTransformSelections, ...houndSelections, shadowDarknessTime, windSoulTime, ...furySelections, tempestuousAfterSchema, ...presenceSelections, ...alliedHealingSelections, ...healingSelections, ...sorcererSelectionSchemas, ...favoredDeathSelections, favoredWeaponSelection,
  ...spellSaveSelectionSchemas,
  ...spellGlyphSelections,
  ...spellSummonSelections,
  ...spellWardSelections,
  ...spellFaithfulHoundSelections,
  ...spellRollSelectionSchemas,
  ...clericBattleSelectionSchemas,
  ...monkSelectionSchemas,
  ...defenseSelectionSchemas,
  ...conditionSelectionSchemas,
  ...bardSelectionSchemas,
  ...bardCollegeSelectionSchemas,
  ...bardSocialSelectionSchemas,
  ...glamourSelectionSchemas,
  attuneInfusionSelectionSchema, endInfusionAttunementSelectionSchema, recordBootsPositionSelectionSchema, windingPathSelectionSchema,
  rollInitiativeSelectionSchema, closeInitiativeSelectionSchema, ...guardianSelectionSchemas, ...glimmerSelectionSchemas, ...customAttackSelections, guardianStrikeSchema,
  ...creationSelectionSchemas,
  ...clericSelectionSchemas,
  ...domainSelectionSchemas,
  z.object({ ability: z.literal('second-wind'), roll: z.number().int().min(1).max(10).optional() }),
  z.object({ ability: z.literal('action-surge') }),
  z.object({ ability: z.literal('indomitable'), ...saveRerollShape, save: ability, failedSave: z.literal(true), roll: z.number().int().min(1).max(20).optional() }),
  z.object({ ability: z.literal('lay-on-hands'), amount: z.number().int().min(1).max(100), target,
    mode: z.enum(['heal-self', 'heal-other', 'cure', 'cure-self']), eligibleTarget: z.literal(true), effectIds: z.array(effectIdSchema).max(20).optional() }),
  z.object({ ability: z.literal('uncanny-dodge'), damage: z.number().int().min(1).max(100000), visibleAttacker: z.literal(true) }),
  z.object({ ability: z.literal('cunning-action'), maneuver: z.enum(['dash', 'disengage', 'hide']) }),
  z.object({ ability: z.literal('sneak-attack'), ...weaponHit,
    mode: z.enum(['normal', 'advantage', 'disadvantage']), allyNearby: z.boolean() }),
  z.object({ ability: z.literal('divine-smite'), ...weaponHit, meleeAttack: z.literal(true),
    pool: z.enum(['regular', 'pact', 'created']), slotLevel: z.number().int().min(1).max(9), undeadOrFiend: z.boolean() }),
  z.object({ ability: z.literal('rage'), end: z.boolean().default(false) }),
  z.object({ ability: z.literal('reckless-attack'), firstAttack: z.literal(true) }),
  manualEffectSelection,
  z.object({ ability: z.literal('next-turn'), sustainedRage: z.boolean().default(false) }),
  z.object({ ability: z.literal('start-own-turn'), sameRound: z.boolean().default(false) }),
  receiveDamageSchema,
  dimensionDoorMigrationSelection, dimensionDoorSceneSelection, dimensionDoorCompanionSelection, spellCastSelectionSchema,
]);
export const classCombatCommandSchema = z.object({
  type: z.literal('resolveClassAction'), requestId: z.string().uuid(), expectedRevision: z.number().int().min(1),
  tabletopResults: z.literal(true).optional(),
  selection: classCombatSelectionSchema,
});
export type ClassCombatCommand = z.input<typeof classCombatCommandSchema>;
export class ClassCombatConflictError extends CharacterRuntimeError {}
export type ClassCombatSelection = ClassCombatCommand['selection'];
export type ClassCombatAbility = 'perfected-infiltrator' | 'initiative' | 'spell-mastery' | 'signature-spell' | 'arcane-recovery' | 'foe-slayer' | 'favored-enemy' | 'favored-foe' | 'font-of-magic' | 'sorcerous-restoration' | 'divine-strike' | Exclude<ClassCombatSelection['ability'], typeof alliedHealingSelections[number]['shape']['ability']['value'] | typeof healingSelections[number]['shape']['ability']['value'] | typeof spellFaithfulHoundSelections[number]['shape']['ability']['value'] | 'manual-effect' | 'dimension-door-migrate' | 'dimension-door-scene' | 'dimension-door-companion' | 'ordinary-dash' | 'stand-up' | 'haste-receive' | 'haste-end' | 'haste-time' | 'haste-utility' | 'longstrider-receive' | 'longstrider-end' | 'longstrider-time' | 'ordinary-move' | 'custom-preset-attack' | 'custom-preset-result' | 'custom-preset-applied' | 'glimmer-decline-bonus' | 'glimmer-bonus-applied' | 'glimmer-actual-damage' | 'glimmer-external-attack' | 'glimmer-external-result' | 'glimmer-incoming' | 'guardian-pull' | 'guardian-strike' | 'close-guardian' | 'roll-initiative' | 'close-initiative-encounter' | 'attune-infusion' | 'end-infusion-attunement' | 'record-boots-position' | 'armor-thunder-applied' | 'wear-arcane-armor' | 'arcane-armor-helmet' | 'end-tinkering' | 'tap-tinkering' | 'infusion-dawn' | 'cavalcade-applied' | 'trance-minimum' | 'trance-incoming' | 'trance-time' | 'balance-roll' | 'balance-applied' | 'bastion-external' | 'implosion-save' | 'implosion-applied' | 'flesh-time' | 'flesh-escape' | 'flesh-move' | 'clockwork-manifestation' | 'clockwork-replace' | 'psionic-replace' | 'telepathic-speech-check' | 'telepathic-speech-time' | 'wild-surge-roll' | 'wild-surge-choose' | 'wild-surge-ignite' | 'wild-surge-levitate-support' | 'wild-surge-levitate-move' | 'wild-surge-glow-turn' | 'wild-surge-glow-sync' | 'wild-surge-veil-sync' | 'wild-surge-veil-ended' | 'wild-surge-polymorph-dispelled' | 'wild-surge-polymorph-resolve' | 'wild-surge-polymorph-save-spell' | 'wild-surge-flight-applied' | 'wild-surge-flight-dispelled' | 'wild-surge-flight-land' | 'wild-surge-aerial-dispelled' | 'wild-surge-aerial-settled' | 'wild-surge-astral-return' | 'wild-surge-flumph-count' | 'wild-surge-creature-departed' | 'wild-surge-area-ended' | 'wild-surge-appearance-end' | 'mirror-image-ended' | 'wild-surge-mirror-attack' | 'wild-surge-mirror-dismiss' | 'wild-surge-necrotic-self-record' | 'wild-surge-necrotic-self' | 'wild-surge-necrotic-target' | 'wild-surge-necrotic-heal' | 'wild-surge-piercing-applied' | 'wild-surge-poison-applied' | 'wild-surge-lightning-applied' | 'wild-surge-applied' | 'wild-surge-effect' | 'wild-surge-time' | 'wild-surge-teleport' | 'bend-luck-applied' | 'umbral-move' | 'umbral-position' | 'umbral-time' | 'hound-turn' | 'hound-position' | 'hound-move' | 'hound-hp' | 'hound-condition' | 'hound-target-zero' | 'hound-time' | 'hound-attack' | 'hound-bite-save' | 'hound-applied' | 'shadow-darkness-time' | 'wind-soul-time' | 'storm-fury-save' | 'storm-fury-applied' | 'tempestuous-after-cast' | 'presence-target' | 'presence-roll-save' | 'presence-save' | 'presence-end' | 'presence-time' | 'advance-affinity-time' | 'advance-infusion-time' | 'reroll-concentration-save' | 'roll-concentration-save' | 'favored-concentration-save' | 'genius-concentration-save' | 'end-concentration-check' | 'favored-by-gods-spell-attack' | 'roll-favored-death-save' | 'resolve-favored-death-save' | 'favored-weapon-attack' | 'favored-by-gods-save' | 'flash-of-genius-after' | 'consume-wizard-ritual-materials' | 'start-wizard-ritual' | 'finish-wizard-ritual' | 'cancel-wizard-ritual' | 'record-wizard-ritual-effect' | 'start-artificer-ritual' | 'finish-artificer-ritual' | 'advance-artificer-ritual' | 'cancel-artificer-ritual' | 'consume-artificer-ritual-materials' | 'record-artificer-ritual-effect' | 'learn-artificer-cantrips' | 'prepare-artificer-spells' | 'prepare-wizard-spells' | 'configure-wizard-spells' | 'wizard-new-day' | 'foe-slayer-after' | 'close-foe-slayer-roll' | 'configure-favored-enemy' | 'end-favored-foe' | TargetMarkCommand | typeof spellRollFollowups[number] | typeof checkFollowups[number] | typeof druidFollowups[number] | typeof spellSaveFollowups[number] | typeof spellGlyphFollowups[number] | typeof spellSummonFollowups[number] | typeof spellWardFollowups[number] | 'roll-hex-target-check' | 'roll-ability-check' | 'roll-saving-throw' | 'spell-grease-position' | 'spell-grease-identify-self' | 'spell-confusion-move' | 'spell-confusion-turn' | 'spell-confusion-applied' | 'spell-target-save' | 'spell-save-damage' | 'spell-save-applied' | 'spell-save-add-target' | 'close-spell-saves' | 'storm-save' | 'cleric-battle-receipt' | 'cleric-domain-damage' | 'grave-hit' | 'grave-external-damage' | 'end-grave' | 'channel-save' | 'channel-target-cr' | 'channel-target-end' | 'end-channel-area' | 'channel-healing-applied' | 'end-channel-healing' | 'intervention-ruling' | 'cleric-time' | 'start-attack-action' | 'finish-attack-action' | 'sequence-strike' | 'sequence-maneuver' | 'next-turn' | 'start-own-turn' | 'receive-damage' | 'cast-spell' | 'weapon-roll' | 'monk-strike' | 'monk-stun-save' | 'return-missile' | 'apply-self-effect' | 'end-self-effect' | 'use-inspiration' | 'inspiration-outcome' | 'end-inspiration' | 'inspiration-time' | 'end-countercharm' | 'countercharm-save' | 'swords-attack-action' | 'unsettling-save' | 'end-unsettling' | 'end-infectious' | 'use-whisper-shadow' | 'end-whisper-disguise' | 'whisper-disguise-check' | 'bard-social-save' | 'end-bard-influence' | 'bard-social-time' | 'glamour-move' | 'enthralling-save' | 'end-enthralling' | 'end-mantle-majesty' | 'majesty-command-save' | 'end-majesty-command' | 'unbreakable-attack' | 'unbreakable-save' | 'unbreakable-spell-save' | 'end-created-item' | 'command-dancing-item' | 'dancing-turn' | 'dancing-action' | 'dancing-attack' | 'dancing-damage' | 'dancing-hp' | 'dancing-condition' | 'dancing-speed' | 'mote-thunder-save' | 'end-mote-thunder'> | BardWeaponAbility;
type ClassProfile = { classId: string; level: number; category: 'action' | 'bonus' | 'reaction' | 'other'; name: string; nameEn: string };
export const classCombatProfiles: Record<ClassCombatAbility, ClassProfile> = {
  'perfected-infiltrator': {classId: 'artificer', level: 15, category: 'other', name: '完美装甲：渗透者', nameEn: 'Perfected Armor: Infiltrator'},
  'perfected-guardian': {classId: 'artificer', level: 15, category: 'reaction', name: '完美装甲：守护者', nameEn: 'Perfected Armor: Guardian'},
  'initiative': {classId: '', level: 0, category: 'other', name: '先攻与突袭', nameEn: 'Initiative & Surprise'},
  'winding-path': {classId: 'artificer', level: 6, category: 'bonus', name: '折返之靴', nameEn: 'Boots of the Winding Path'},
  'defensive-field': {classId: 'artificer', level: 3, category: 'bonus', name: '防护场', nameEn: 'Defensive Field'},
  'armor-model': {classId: 'artificer', level: 3, category: 'other', name: '护甲型号', nameEn: 'Armor Model'},
  'arcane-armor': {classId: 'artificer', level: 3, category: 'action', name: '奥术护甲', nameEn: 'Arcane Armor'},
  'magical-tinkering': {classId: 'artificer', level: 1, category: 'action', name: '魔法工艺', nameEn: 'Magical Tinkering'},
  'mind-sharpener': {classId: 'artificer', level: 2, category: 'reaction', name: '思维砥石', nameEn: 'Mind Sharpener'},
  'infuse-item': {classId: 'artificer', level: 2, category: 'other', name: '物品注法', nameEn: 'Infuse Item'},
  'flash-of-genius': { classId: 'artificer', level: 7, category: 'reaction', name: '灵光一闪', nameEn: 'Flash of Genius' },
  ...druidProfiles,
  'spell-mastery': {classId:'wizard',level:18,category:'other',name:'法术精通',nameEn:'Spell Mastery'},
  'signature-spell': {classId:'wizard',level:20,category:'other',name:'招牌法术',nameEn:'Signature Spells'},
  'arcane-recovery': {classId:'wizard',level:1,category:'other',name:'奥术回想',nameEn:'Arcane Recovery'},
  'foe-slayer': { classId:'ranger',level:20,category:'other',name:'屠灭众敌',nameEn:'Foe Slayer' },
  'favored-enemy': { classId: 'ranger', level: 1, category: 'other', name: '宿敌', nameEn: 'Favored Enemy' },
  'favored-foe': { classId: 'ranger', level: 1, category: 'other', name: '宿怨', nameEn: 'Favored Foe' },
  'magical-guidance': { classId: 'sorcerer', level: 5, category: 'other', name: '魔法指引', nameEn: 'Magical Guidance' },
  'divine-strike': { classId: 'cleric', level: 8, category: 'other', name: '神圣打击', nameEn: 'Divine Strike' },
  ...monkCombatProfiles,
  ...defenseProfiles,
  ...restorativeProfiles,
  ...bardProfiles,
  ...bardCollegeProfiles,
  ...bardSocialProfiles,
  ...glamourProfiles,
  ...creationProfiles,
  ...clericProfiles,
  ...domainProfiles,
  ...clericBattleProfiles,
  ...sorcererProfiles,
  ...bardWeaponProfiles,
  'dark-ones-blessing': { classId: 'warlock', level: 1, category: 'other', name: '黑暗祝福', nameEn: "Dark One's Blessing" },
  'second-wind': { classId: 'fighter', level: 1, category: 'bonus', name: '回气', nameEn: 'Second Wind' },
  'action-surge': { classId: 'fighter', level: 2, category: 'other', name: '动作如潮', nameEn: 'Action Surge' },
  'indomitable': { classId: 'fighter', level: 9, category: 'other', name: '不屈', nameEn: 'Indomitable' },
  'lay-on-hands': { classId: 'paladin', level: 1, category: 'action', name: '圣疗', nameEn: 'Lay on Hands' },
  'uncanny-dodge': { classId: 'rogue', level: 5, category: 'reaction', name: '直觉闪避', nameEn: 'Uncanny Dodge' },
  'cunning-action': { classId: 'rogue', level: 2, category: 'bonus', name: '灵巧动作', nameEn: 'Cunning Action' },
  'sneak-attack': { classId: 'rogue', level: 1, category: 'other', name: '偷袭', nameEn: 'Sneak Attack' },
  'divine-smite': { classId: 'paladin', level: 2, category: 'other', name: '至圣斩', nameEn: 'Divine Smite' },
  'rage': { classId: 'barbarian', level: 1, category: 'bonus', name: '狂暴', nameEn: 'Rage' },
  'reckless-attack': { classId: 'barbarian', level: 2, category: 'other', name: '鲁莽攻击', nameEn: 'Reckless Attack' },
};
const featureMatches = (id: string, key: string) => (key === 'armor-model' && id === ARMOR_MODEL) || (key === 'arcane-armor' && id === ARCANE_ARMOR) || (key === 'magical-tinkering' && id === MAGICAL_TINKERING) || (key === 'mind-sharpener' && id === 'tcoe2020--artificer-infusion-mind-sharpener') || (key === 'infuse-item' && id === INFUSE_ITEM) || (key === 'flash-of-genius' && id === FLASH_OF_GENIUS) || druidFeatureMatches(key, id) || (key === 'favored-enemy' && FAVORED_ENEMY_FEATURES.includes(id)) || (key === 'favored-foe' && id === FAVORED_FOE) || (key === 'dark-ones-blessing' && BLESSING_FEATURES.includes(id)) || id === key || (key === 'magical-guidance' && id === MAGICAL_GUIDANCE) || sorcererFeatureMatches(id, key) || clericBattleFeatureMatches(id, key) || (key === 'divine-strike' && isDivineStrikeFeature(id)) || domainFeatureMatches(id, key) || clericFeatureMatches(id, key) || creationFeatureMatches(id, key) || glamourFeatureMatches(id, key) || bardSocialFeatureMatches(id, key) || bardCollegeFeatureMatches(id, key) || (key === 'blade-flourish' && id === BLADE_FLOURISH) || (key === 'psychic-blades' && id === PSYCHIC_BLADES) || (key === 'song-of-rest' && /^song-of-rest-d(6|8|10|12)$/.test(id)) || (key === 'bardic-inspiration' && /^bardic-inspiration-d(6|8|10|12)$/.test(id)) || (key === 'superior-hunters-defense-evasion' && id === 'hunter--option--evasion') || (['action-surge', 'indomitable'].includes(key) && new RegExp(`^${key}-[123]-uses?$`).test(id));
export function classCombatAbilityFor(character: CharacterRecord, featureId: string): ClassCombatAbility | undefined {
  return (Object.keys(classCombatProfiles) as ClassCombatAbility[]).find((key) => {
    const profile = classCombatProfiles[key];
    return (key !== 'dark-ones-blessing' || ownsWarlockBlessing(character)) && (key !== 'favored-enemy' || (ownsFavoredEnemy(character) && classLevel(character,'ranger') >= ([1,6,14][FAVORED_ENEMY_FEATURES.indexOf(featureId)] ?? 1))) && (key !== 'favored-foe' || ownsFavoredFoe(character)) && featureMatches(featureId, key) && classLevel(character, profile.classId) >= profile.level
      && character.features.some((feature) => !feature.is_custom && feature.feature_id === featureId);
  });
}
export type CombatRules = { dimensionDoorCaster?: CharacterRecord; equipment: (id: string) => EquipmentData | null; spell: (id: string) => SpellData | null; spellClasses?: (id: string) => string[]; form?: (id: string) => WildShapeForm | null };

/** One command produces the complete new runtime, effect log and roll history.
 * The store persists these together. The caller cannot supply a resource cost,
 * healing amount for a rolled ability, or arbitrary state mutations.
 */
export function resolveClassCombat(character: CharacterRecord, current: CharacterRuntimeState, command: ClassCombatCommand,
  die: (sides: number) => number, rules?: CombatRules): { runtime: CharacterRuntimeState; combat: CombatState; replay: boolean; inventoryConsumption?: InventoryConsumption[]; infusionSplit?: InfusionSplit; unequipInventoryKeys?: string[]; armorEquip?: {itemKey: string; wear: boolean} } {
  const inventorySource = character;
  let combat = readCombatState(character.combat_state_json);
  const originalOwnTurn = combat.classState.ownTurn;
  const previouslyDropped = new Set(combat.classState.druid.droppedEquipment);
  if (combat.classState.requests.includes(command.requestId)) return { runtime: current, combat, replay: true };
  const reincarnation=combat.classState.sorcerer.surge?.reincarnation;
  if(reincarnation&&pendingReincarnation(reincarnation))throw new CharacterRuntimeError('Resolve immediate Reincarnate before continuing');
  if (command.expectedRevision !== character.revision) throw new ClassCombatConflictError('Character changed; refresh before resolving this action');
  if (command.selection.ability === 'manual-effect') {
    const updated = resolveManualEffect(combat, command.selection, command.requestId);
    if (command.selection.effect !== 'new-turn') return { runtime: current, combat: updated, replay: false };
    endSurgePlant(updated, 'turn-start');
    startRecurringSurge(character, updated, command.requestId, 0);
    const regeneration = updated.classState.sorcerer.surge?.regeneration;
    const runtime = regeneration && regeneration.seconds > 0 && current.lifeStatus !== 'dead'
      ? applyCharacterRuntimeAction(current, {type:'heal', amount:5}) : current;
    const restored = runtime.currentHp - current.currentHp;
    if (restored > 0) {
      const event = updated.classState.events[0];
      event.summary += `；浪涌恢复${restored}生命`;
      event.summaryEn += `; surge restored ${restored} HP`;
    }
    return { runtime, combat: updated, replay: false };
  }
  if (combat.turnMode === 'manual' && ['next-turn', 'start-own-turn'].includes(command.selection.ability)) throw new CharacterRuntimeError('Enable turn tracking before advancing turns');
  combat = manualActionState(combat);
  character = { ...character, combat_state_json: JSON.stringify(combat) };
  let runtime: CharacterRuntimeState = { ...current, createdSpellSlots: combat.classState.sorcerer.createdSlots };
  character = { ...projectDruidCharacter(character, rules?.equipment), current_hp: runtime.currentHp, life_status: runtime.lifeStatus };
  const selection = classCombatSelectionSchema.parse(command.selection);
  const key = selection.ability;
  if (command.tabletopResults && ['cast-spell', 'resume-spell-rolls', 'finish-wizard-ritual', 'finish-artificer-ritual'].includes(key))
    retireOldSpellRoll(combat, true);
  const pendingSaveIssue=polymorphSaveActionIssue(combat,selection);if(pendingSaveIssue)throw new CharacterRuntimeError(pendingSaveIssue);
  const polymorphIssue=polymorphActionIssue(combat,selection);if(polymorphIssue)throw new CharacterRuntimeError(polymorphIssue);
  closeSurgeWindow(combat,selection);
  if (!['guardian-pull','guardian-strike','close-guardian'].includes(key)) closeGuardianWindows(combat,'other-activity');
  reconcileArcaneArmor(originalPolymorphCharacter(character), combat);
  reconcileInfusions(originalPolymorphCharacter(character), combat);
  if (!['attune-infusion', 'end-infusion-attunement'].includes(key)) combat.classState.artificer.infusions.attunement.rest = null;
  if (!['infuse-item', 'armor-model', 'prepare-artificer-spells', 'learn-artificer-cantrips'].includes(key)) combat.classState.artificer.infusions.restId = null;
  if (!['infuse-item', 'prepare-artificer-spells', 'learn-artificer-cantrips'].includes(key)) combat.classState.artificer.preparation.open = false;
  reconcileConcentrationLife(character, combat);
  reconcileHasteConcentration(combat);
  if (!(isHoundSelection(selection)&&selection.ability!=='hound-of-ill-omen') && key !== 'monk-stun-save' && !isConcentrationSelection(selection) && !isSpellGlyphSelection(selection) && !isSpellSummonSelection(selection) && !isSpellWardSelection(selection) && !isSpellFaithfulHoundSelection(selection) && !['dimension-door-scene','dimension-door-companion','haste-receive','haste-end','haste-time','longstrider-receive','longstrider-end','longstrider-time','cavalcade-applied','trance-incoming','trance-time','restore-balance','balance-roll','balance-applied','bastion-external','implosion-save','implosion-applied','flesh-time','clockwork-manifestation','clockwork-replace','psionic-replace','telepathic-speech-check','telepathic-speech-time','wild-magic-surge','wild-surge-roll','wild-surge-choose','wild-surge-ignite','wild-surge-glow-turn','wild-surge-glow-sync','wild-surge-veil-sync','wild-surge-veil-ended','wild-surge-polymorph-dispelled','wild-surge-polymorph-resolve','wild-surge-polymorph-save-spell','wild-surge-flight-applied','wild-surge-flight-dispelled','wild-surge-flight-land','wild-surge-aerial-dispelled','wild-surge-aerial-settled','wild-surge-astral-return','wild-surge-flumph-count','wild-surge-creature-departed','wild-surge-area-ended','wild-surge-appearance-end','mirror-image-ended','wild-surge-mirror-attack','wild-surge-necrotic-self-record','wild-surge-necrotic-self','wild-surge-necrotic-target','wild-surge-necrotic-heal','wild-surge-piercing-applied','wild-surge-poison-applied','wild-surge-lightning-applied','wild-surge-applied','wild-surge-effect','wild-surge-time','tides-of-chaos','bend-luck','bend-luck-applied','umbral-time','umbral-position','storm-fury','storm-fury-save','storm-fury-applied','dark-ones-blessing','cancel-artificer-ritual','cancel-wizard-ritual','tap-tinkering','receive-damage','deflect-missiles','slow-fall','uncanny-dodge','apply-self-effect','end-self-effect','rage'].includes(key)) requireConcentrationResolved(combat);
  reconcileWizardRitualOwnership(originalPolymorphCharacter(character),combat,rules);
  reconcileArtificerRitual(originalPolymorphCharacter(character), combat, rules);
  reconcileTargetMark(character, combat);
  reconcileFavoredFoe(character, combat);
  const deathSaveReroll = selection.ability === 'diamond-soul' && selection.save === 'death' && runtime.lifeStatus === 'dying';
  if (!isAlliedHealing(selection) && !isHealingSelection(selection) && !deathSaveReroll && !druidFollowups.some(value => value === key) && !checkFollowups.some(value => value === key) && !spellRollFollowups.some((value) => value === key) && !spellSaveFollowups.some((value) => value === key) && !isSpellGlyphSelection(selection) && !isSpellSummonSelection(selection) && !isSpellWardSelection(selection) && !isSpellFaithfulHoundSelection(selection) && !clericBattleFollowups.includes(key) && !clericFollowups.includes(key) && !domainFollowups.includes(key) && !(isHoundSelection(selection)&&selection.ability!=='hound-of-ill-omen') && !['dimension-door-scene','dimension-door-companion','haste-receive','haste-end','haste-time','longstrider-receive','longstrider-end','longstrider-time','cavalcade-applied','trance-incoming','trance-time','restore-balance','balance-roll','balance-applied','bastion-external','implosion-save','implosion-applied','flesh-time','clockwork-manifestation','clockwork-replace','psionic-replace','telepathic-speech-check','telepathic-speech-time','wild-magic-surge','wild-surge-roll','wild-surge-choose','wild-surge-ignite','wild-surge-glow-turn','wild-surge-glow-sync','wild-surge-veil-sync','wild-surge-veil-ended','wild-surge-polymorph-dispelled','wild-surge-polymorph-resolve','wild-surge-polymorph-save-spell','wild-surge-flight-applied','wild-surge-flight-dispelled','wild-surge-flight-land','wild-surge-aerial-dispelled','wild-surge-aerial-settled','wild-surge-astral-return','wild-surge-flumph-count','wild-surge-creature-departed','wild-surge-area-ended','wild-surge-appearance-end','mirror-image-ended','wild-surge-mirror-attack','wild-surge-necrotic-self-record','wild-surge-necrotic-self','wild-surge-necrotic-target','wild-surge-necrotic-heal','wild-surge-piercing-applied','wild-surge-poison-applied','wild-surge-lightning-applied','wild-surge-applied','wild-surge-effect','wild-surge-time','tides-of-chaos','bend-luck-applied','umbral-time','umbral-position','shadow-darkness-time', 'wind-soul-time','storm-fury-save','storm-fury-applied','roll-favored-death-save','resolve-favored-death-save','favored-by-gods-save','dark-ones-blessing','custom-preset-result','custom-preset-applied','glimmer-decline-bonus','glimmer-bonus-applied','glimmer-actual-damage','glimmer-external-attack','glimmer-external-result','glimmer-incoming','close-initiative-encounter','armor-thunder-applied','tap-tinkering','infusion-dawn','presence-target','presence-roll-save','presence-save','presence-end','presence-time','advance-affinity-time','advance-infusion-time','end-concentration-check','consume-wizard-ritual-materials','cancel-wizard-ritual','record-wizard-ritual-effect','consume-artificer-ritual-materials','cancel-artificer-ritual','record-artificer-ritual-effect','wizard-new-day', 'configure-favored-enemy', 'roll-saving-throw', 'next-turn', 'start-own-turn', 'receive-damage', 'monk-stun-save', 'monk-evasion', 'rogue-evasion', 'superior-hunters-defense-evasion', 'apply-self-effect', 'end-self-effect', 'use-inspiration', 'inspiration-outcome', 'end-inspiration', 'inspiration-time', 'end-countercharm', 'unsettling-save', 'end-unsettling', 'end-infectious', 'bard-social-save', 'end-bard-influence', 'bard-social-time', 'glamour-move', 'enthralling-save', 'end-enthralling', 'end-mantle-majesty', 'majesty-command-save', 'end-majesty-command', 'unbreakable-save', 'unbreakable-spell-save', 'end-created-item', 'dancing-turn', 'dancing-action', 'dancing-attack', 'dancing-damage', 'dancing-hp', 'dancing-condition', 'dancing-speed', 'mote-thunder-save', 'end-mote-thunder'].includes(key) && (runtime.currentHp <= 0 || runtime.lifeStatus === 'dead')) throw new CharacterRuntimeError('This ability requires a conscious character');
  const profile = Object.hasOwn(classCombatProfiles, key) ? classCombatProfiles[key as ClassCombatAbility] : null;
  if (profile?.category === 'bonus' && ([DEFENSIVE_FIELD, WINDING_PATH].some(id => combat.classState.usedThisTurn.includes(id)) || customAttacks(combat).some(r => r.costActive && r.category === 'bonus'))) throw new CharacterRuntimeError('Your bonus action is already spent');
  if (['action-surge', 'second-wind', 'cunning-action', 'rage', 'reckless-attack'].includes(key) && !combat.classState.ownTurn) throw new CharacterRuntimeError('This ability is used on your own turn');
  if (profile && !['perfected-guardian', 'mind-sharpener', 'defensive-field', 'winding-path'].includes(key) && !character.features.some((feature) => feature.feature_id && classCombatAbilityFor(character, feature.feature_id) === key)) {
    throw new CharacterRuntimeError('The character does not have this class ability');
  }
  const actionRequired = key==='haste-utility' || key==='ordinary-dash' || key==='wild-surge-mirror-dismiss' || key==='spell-faithful-hound-dismiss' || (profile && ['action', 'bonus', 'reaction'].includes(profile.category)) || ['custom-preset-attack', 'guardian-strike', 'start-wizard-ritual', 'start-artificer-ritual', 'defensive-field', 'wear-arcane-armor', 'arcane-armor-helmet', 'end-tinkering', 'start-attack-action', 'finish-attack-action', 'sequence-strike', 'sequence-maneuver', 'weapon-roll', 'monk-strike', 'return-missile', 'cast-spell', 'action-surge', 'reckless-attack', 'song-of-rest', 'swords-attack-action', 'words-of-terror', 'use-whisper-shadow', 'end-whisper-disguise', 'enthralling-performance', 'command-dancing-item'].includes(key);
  if('confusion' in selection&&selection.confusion&&key!=='weapon-roll')throw new CharacterRuntimeError('Use the dedicated Confusion weapon attack');
  const hasteReaction=profile?.category==='reaction'||key==='return-missile'||(selection.ability==='cast-spell'&&/^1 reaction\b/i.test(rules?.spell(selection.spellId)?.casting_time??''));
  const hasteReceipt=key==='finish-attack-action'||(selection.ability==='sequence-strike'&&selection.kind!=='attack'&&combat.classState.attacks.action?.id===selection.sequenceId&&!!combat.classState.attacks.action.strikes[selection.index]?.attackId);
  if(actionRequired&&hasteLethargy(combat)&&!hasteReaction&&!hasteReceipt)throw new CharacterRuntimeError('Haste lethargy prevents actions and bonus actions until after your next turn');
  if(actionRequired){const issue=selfConfusionTurnIssue(combat,profile?.category==='bonus'?'bonus':'action');if(issue&&!(issue==='Confusion requires its single designated melee attack'&&(key==='cast-spell'||(selection.ability==='weapon-roll'&&selection.confusion))))throw new CharacterRuntimeError(issue);}
  if(actionRequired||key==='next-turn'||key==='start-own-turn')closeSurgeActions(combat,'wildActionId' in selection?selection.wildActionId:undefined);
  const ritualInProgress=activeRitual(combat);
  if(ritualInProgress&&(key==='haste-utility'||key==='ordinary-dash'||key==='wild-surge-mirror-dismiss'||(profile?.category==='action')||['custom-preset-attack','wear-arcane-armor','end-tinkering','prepare-artificer-spells','prepare-wizard-spells','configure-wizard-spells','start-attack-action','finish-attack-action','sequence-strike','sequence-maneuver','weapon-roll','monk-strike','swords-attack-action'].includes(key)||(selection.ability==='cast-spell'&&!/^1 reaction\b/i.test(rules?.spell(selection.spellId)?.casting_time??''))))throw new CharacterRuntimeError('Your action is committed to the ritual; cancel it before taking another action');
  const feralEscape = selection.ability === 'rage' && !selection.end && hasCombatFeature(character, 'barbarian', 7, 'feral-instinct') && currentInitiative(combat)?.firstTurnStarted && combat.classState.ownTurn;
  if (isSurprised(combat) && actionRequired && !feralEscape) throw new CharacterRuntimeError('Surprised: no actions, bonus actions or reactions until your first turn ends');
  if (actionRequired && cannotAct(character, combat)) throw new CharacterRuntimeError('Incapacitated characters cannot take actions, bonus actions or reactions');
  if ((selection.ability === 'indomitable' || selection.ability === 'diamond-soul') && automaticallyFailsSave(character, selection.save, combat)) throw new CharacterRuntimeError('This condition automatically fails that saving throw; a reroll cannot avoid it');
  if (!isCheckBookkeeping(key) && !['favored-weapon-attack','guided-strike', 'war-god-blessing', 'grave-hit'].includes(key)) closeAttackWindow(combat);
  if(!isHealingSelection(selection))for(const session of combat.classState.sorcerer.healing)for(const target of session.targets)if(target.roll)target.roll.windowOpen=false;
  if(!isSpellRollSelection(selection))for(const session of combat.classState.spellRolls)for(const instance of session.instances)if(instance.damage?.healingWindow)instance.damage.healingWindow.open=false;
  applyConditionConsequences(character, combat);
  const tempestuousWindow=combat.classState.sorcerer.tempestuousWindow;
  if(tempestuousWindow&&key!=='tempestuous-after-cast'&&!((spellRollFollowups.some(k=>k===key)||spellSaveFollowups.some(k=>k===key))&&'castId' in selection&&selection.castId===tempestuousWindow.castId))combat.classState.sorcerer.tempestuousWindow=undefined;
  if (!isCheckBookkeeping(key) && key !== 'glamour-move') closeGlamourMovement(combat);
  if (!isCheckBookkeeping(key) && key !== 'dancing-damage') closeDancingReaction(combat);
  if (!isCheckBookkeeping(key) && !['infectious-inspiration', 'end-infectious'].includes(key)) combat.classState.bard.infectious = null;
  if (!isCheckBookkeeping(key) && !['song-of-rest', 'use-inspiration', 'inspiration-outcome', 'end-inspiration', 'inspiration-time', 'end-countercharm', 'apply-self-effect', 'end-self-effect'].includes(key)) {
    combat.classState.bard.hitDiceHealed = false; combat.classState.bard.shortRestReady = false;
  }
  const spendResource = (resourceId: string, amount = 1) => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId, amount }); };
  const once = (id: string) => {
    if (combat.classState.usedThisTurn.includes(id)) throw new CharacterRuntimeError('This ability has already been used on this turn');
    combat.classState.usedThisTurn.push(id);
  };
  const inventoryConsumption:InventoryConsumption[]=[];
  let infusionSplit: InfusionSplit | undefined;
  let armorEquip: {itemKey: string; wear: boolean} | undefined;
  let summary = '';
  let summaryEn = '';
  let eventName = profile?.name ?? '回合推进';
  let eventNameEn = profile?.nameEn ?? 'Turn tracker';
  const record = (sides: number, bonus: number, manualRoll: number | undefined, purpose: 'healing' | 'check') => {
    const rolled = manualRoll ?? die(sides);
    if (!Number.isInteger(rolled) || rolled < 1 || rolled > sides) throw new CharacterRuntimeError('Invalid die result');
    const result: RollRecord = { id: command.requestId, name: eventName, nameEn: eventNameEn, at: new Date().toISOString(), kind: 'damage', purpose,
      formula: `1d${sides} ${bonus >= 0 ? '+' : '-'} ${Math.abs(bonus)}`, total: (purpose === 'healing' ? Math.max(0, rolled + bonus) : rolled + bonus),
      mode: 'normal', critical: false, manual: manualRoll !== undefined,
      rows: [{ name: eventName, nameEn: eventNameEn, damageType: purpose === 'healing' ? 'healing' : '', dice: [rolled], bonus, total: (purpose === 'healing' ? Math.max(0, rolled + bonus) : rolled + bonus) }] };
    combat.history = [result, ...combat.history].slice(0, 20);
    return result.total;
  };
  const adjustsMissile = selection.ability === 'favored-weapon-attack' && selection.attackId === combat.classState.monk.missile?.attackId;
  if (!isCheckBookkeeping(key) && key !== 'return-missile' && !adjustsMissile && !isSpellGlyphSelection(selection) && !isSpellSummonSelection(selection) && !isSpellWardSelection(selection) && !isSpellFaithfulHoundSelection(selection) && !spellSaveFollowups.some((value) => value === key)
    && !['wild-surge-ignite','wild-surge-glow-turn','wild-surge-glow-sync','wild-surge-veil-sync','wild-surge-veil-ended','wild-surge-polymorph-dispelled','wild-surge-polymorph-resolve','wild-surge-polymorph-save-spell','wild-surge-flight-applied','wild-surge-flight-dispelled','wild-surge-flight-land','wild-surge-aerial-dispelled','wild-surge-aerial-settled','wild-surge-astral-return','wild-surge-flumph-count','wild-surge-creature-departed','wild-surge-area-ended','wild-surge-appearance-end', 'mirror-image-ended', 'spell-twin-effect', 'close-spell-twin', 'spell-roll-applied', 'close-spell-rolls', 'spell-manual-damage', 'spell-manual-next', 'spell-roll-targets', 'resume-spell-rolls'].includes(key)) combat.classState.monk.missile = null;
  if (!isCheckBookkeeping(key)) closeAbilityCheckWindows(combat);
  if (!['flash-of-genius-after','favored-by-gods-save'].includes(key) && !(['indomitable','diamond-soul'].includes(key) && 'sourceRollId' in selection && selection.sourceRollId)) closeGeniusSaveWindows(combat);
  if (!['flash-of-genius-after','magical-guidance','ability-check-outcome','close-ability-check'].includes(key)) combat.classState.abilityChecks.forEach(check => {check.geniusOpen = false;});
  if ((('kind' in selection && selection.kind === 'attack') || key === 'spell-roll-attack' || key === 'custom-preset-attack') && combat.classState.druid.drains.some(e => e.attached && e.shapeId === combat.classState.druid.shape?.id)) {
    throw new CharacterRuntimeError('An attached stirge cannot attack; detach first');
  }
  if(selection.ability==='haste-receive'){
    if(runtime.lifeStatus==='dead')throw new CharacterRuntimeError('Haste requires a living willing target');receiveHaste(combat,selection,command.requestId);eventName='加速术';eventNameEn='Haste';summary='已记录自身加速术';summaryEn='Recorded Haste affecting yourself';
  } else if(selection.ability==='haste-end'){
    const ending=combat.classState.haste?.find(e=>e.id===selection.id);endRecordedHaste(combat,selection.id,selection.reason);if(selection.reason==='concentration-ended'&&ending?.castId&&combat.concentrationCastId===ending.castId)setConcentration(combat,'');eventName='加速术结束';eventNameEn='Haste ended';summary='加速术已结束，进入疲惫期限';summaryEn='Haste ended; lethargy begins';
  } else if(selection.ability==='haste-time'){
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='加速术计时';eventNameEn='Haste time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(selection.ability==='haste-utility'){
    const result=resolveHasteUtility(combat,selection);if(selection.action==='dash')grantMovementDash(combat,command.requestId);eventName='加速术额外动作';eventNameEn='Haste action';summary=result.summary;summaryEn=result.summaryEn;
  } else if(selection.ability==='longstrider-time'){
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='大步奔行计时';eventNameEn='Longstrider time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(selection.ability==='longstrider-receive'||selection.ability==='longstrider-end'){
    if(selection.ability==='longstrider-receive'&&runtime.lifeStatus==='dead')throw new CharacterRuntimeError('Longstrider requires a living creature target');
    const result=resolveLongstrider(combat,selection,command.requestId);eventName='大步奔行';eventNameEn='Longstrider';summary=result.summary;summaryEn=result.summaryEn;
  } else if(selection.ability==='ordinary-dash'){
    const result=resolveDash(combat,selection,command.requestId);eventName='疾走';eventNameEn='Dash';summary=result.summary;summaryEn=result.summaryEn;
  } else if(selection.ability==='stand-up'){
    const result=resolveStand(character,combat,selection,command.requestId);eventName='起身';eventNameEn='Stand up';summary=result.summary;summaryEn=result.summaryEn;
  } else if(selection.ability==='ordinary-move'){
    const result=resolveOrdinaryMovement(character,combat,selection,command.requestId);eventName='移动';eventNameEn='Movement';summary=result.summary;summaryEn=result.summaryEn;
  } else if (selection.ability === 'dark-ones-blessing') {
    const r = resolveWarlockBlessing(character, runtime, selection); runtime = r.runtime;
    summary = `确认你将敌对生物 ${selection.target} 降至 0 HP；黑暗祝福可获 ${r.amount} 临时生命；${selection.temporaryHp === 'replace' ? '替换' : '保留原值'} ${r.previous} → ${runtime.tempHp}；不恢复实际生命，无需动作或次数`;
    summaryEn = `Confirmed you reduced hostile creature ${selection.target} to 0 HP; Blessing offers ${r.amount} temporary HP; ${selection.temporaryHp === 'replace' ? 'replace' : 'keep existing'} ${r.previous} → ${runtime.tempHp}; no actual healing, action or limited use`;
  } else if (selection.ability === 'custom-preset-attack') {
    if (command.tabletopResults) {
      for (const attack of combat.classState.customAttacks ?? []) {
        if (attack.damage) attack.damage.applied = true;
      }
    }
    const r = resolveCustomAttack(character, combat, selection, command.requestId, die); eventName = r.name; eventNameEn = r.name;
    summary = `${r.target}：自定义攻击命中${r.total}；按预设分类记录${({action:'动作',bonus:'附赠动作',reaction:'反应',other:'无需动作'})[r.category]}，待确认命中结果`;
    summaryEn = `${r.target}: custom attack total ${r.total}; recorded ${r.category} cost from the preset; confirm the outcome`;
  } else if (selection.ability === 'custom-preset-result') {
    const result = resolveCustomAttackResult(character, runtime, combat, selection, command.requestId, die);
    const r = result.record; runtime = result.runtime; eventName = r.name; eventNameEn = r.name;
    if (command.tabletopResults && r.damage) r.damage.applied = true;
    summary = `${r.target}：${r.outcome === 'miss' ? '未命中' : r.outcome === 'critical' ? '暴击' : '命中'}；伤害${r.damage!.total}，治疗${r.damage!.healing}分开记录，不重复消耗动作`;
    summaryEn = `${r.target}: ${r.outcome}; damage ${r.damage!.total}, healing ${r.damage!.healing} recorded separately; no additional action cost`;
  } else if (selection.ability === 'custom-preset-applied') {
    const r = applyCustomAttackResult(combat, selection); eventName = r.name; eventNameEn = r.name;
    summary = `${r.target}：已在目标卡合并伤害组并处理减免／治疗，结果已应用`;
    summaryEn = `${r.target}: grouped damage, reductions and healing resolved on target sheet; results applied`;
  } else if (selection.ability === 'glimmer-decline-bonus') {
    const r = declineGlimmerBonus(combat, selection.effectId, selection.attackId, command.requestId); eventName = '结束发光附伤'; eventNameEn = 'Glimmer bonus closed';
    summary = `${r.target}：本击未命中或放弃附伤，不返还下一次攻击机会`;
    summaryEn = `${r.target}: this attack missed or its bonus was declined; next attack opportunity is not restored`;
  } else if (selection.ability === 'glimmer-bonus-applied') {
    const r = confirmGlimmerBonusApplied(combat, selection.effectId, selection.damageId); eventName = '发光伤害回执'; eventNameEn = 'Glimmer damage receipt';
    summary = `${r.target}：已在目标卡合并本次攻击与${r.claim!.bonus}点闪电附伤，处理减免并应用`;
    summaryEn = `${r.target}: combined this attack and ${r.claim!.bonus} extra lightning damage, resolved reductions and applied on target sheet`;
  } else if (selection.ability === 'glimmer-actual-damage') {
    const r = confirmGlimmerDamage(combat, selection); eventName = '渗透者发光'; eventNameEn = 'Infiltrator glimmer';
    summary = `${r.target}实际受到${r.actualLightning}点闪电伤害；${r.active ? '发光至本人下回合开始，下一次攻击优势且命中附加1d6闪电；目标攻击本人劣势' : '未造成闪电伤害，不触发发光'}`;
    summaryEn = `${r.target} took ${r.actualLightning} lightning damage; ${r.active ? 'glimmers until your next turn starts; next attack has advantage and +1d6 lightning on hit; target attacks against you have disadvantage' : 'no lightning damage, no glimmer'}`;
  } else if (selection.ability === 'glimmer-external-attack' || selection.ability === 'glimmer-incoming') {
    const r = rollGlimmerExternal(combat, selection, command.requestId, die, character.name, !!activeTrance(character,combat)); eventName = '发光效果攻击'; eventNameEn = 'Glimmer attack';
    summary = `${r.target}：${r.incoming ? '攻击本人，采用发光劣势' : '已消费下一次攻击机会，命中后结算附伤'}；命中结果${r.total}`;
    summaryEn = `${r.target}: ${r.incoming ? 'attacks armor owner with glimmer disadvantage' : 'next attack opportunity consumed; resolve bonus damage on hit'}; attack total ${r.total}`;
  } else if (selection.ability === 'glimmer-external-result') {
    const r = resolveGlimmerExternalHit(combat, selection, command.requestId, die); eventName = '发光附伤'; eventNameEn = 'Glimmer bonus damage';
    summary = `${r.target}：${selection.outcome === 'miss' ? '未命中' : selection.outcome === 'critical' ? '暴击' : '命中'}，${r.claim!.bonus}点额外闪电伤害；请在目标卡应用减免后的伤害`;
    summaryEn = `${r.target}: ${selection.outcome}, ${r.claim!.bonus} extra lightning damage; apply damage after reductions on the target sheet`;
  } else if (selection.ability === 'perfected-guardian') {
    const r = activateGuardian(character,combat,selection,command.requestId,die);
    summary = `${r.target}：力量豁免 ${r.save.total} / DC ${r.dc}，${r.save.passed?'成功，不拉拽':'失败，待确认实际拉拽'}；消耗反应及1次完美装甲`;
    summaryEn = `${r.target}: Strength save ${r.save.total} / DC ${r.dc}, ${r.save.passed?'passed, no pull':'failed, confirm the actual pull'}; spent reaction and 1 Perfected Armor use`;
  } else if (selection.ability === 'guardian-pull') {
    const r = applyGuardianPull(character,combat,selection); eventName='守护者拉拽';eventNameEn='Guardian pull';
    summary=`${r.target}直线拉拽${r.movement!.distance}尺至${r.movement!.destination}，现距离${r.movement!.remaining}尺；${r.status==='attack'?'可进行同一反应内的一次近战攻击':'无后续攻击'}`;
    summaryEn=`${r.target} pulled ${r.movement!.distance} ft in a straight line to ${r.movement!.destination}; now ${r.movement!.remaining} ft away; ${r.status==='attack'?'one melee attack available in this reaction':'no follow-up attack'}`;
  } else if (selection.ability === 'guardian-strike') {
    const r=resolveGuardianStrike(character,combat,runtime,selection,command.requestId,die,rules?.equipment); runtime=r.runtime;eventName='守护者反应攻击';eventNameEn='Guardian reaction attack';summary=r.summary;summaryEn=r.summaryEn;
  } else if (selection.ability === 'close-guardian') {
    const r=combat.classState.artificer.arcaneArmor.guardian?.records.find(r=>r.id===selection.pullId);
    if(!r || !['pull','attack'].includes(r.status)) throw new CharacterRuntimeError('Choose a pending Guardian reaction');
    r.status='closed';r.reason='declined-or-interrupted';eventName='结束守护者反应';eventNameEn='Guardian reaction ended';summary='放弃或中止后续，不返还已消耗次数和反应';summaryEn='Follow-up declined or interrupted; spent use and reaction are not refunded';
  } else if (selection.ability === 'defensive-field') {
    const previousHp = runtime.tempHp;
    runtime = activateDefensiveField(character, combat, runtime, selection.armorId, command.requestId);
    eventName = '防护场'; eventNameEn = 'Defensive Field';
    summary = `消耗附赠动作和1次防护场；临时生命 ${previousHp} → ${runtime.tempHp}，替换而不叠加；脱下此护甲时失去剩余值`;
    summaryEn = `Spent a bonus action and one Defensive Field use; temporary HP ${previousHp} → ${runtime.tempHp}, replaced rather than stacked; remaining field HP ends on doffing this armor`;
  } else if (selection.ability === 'armor-model') {
    const armor = chooseArmorModel(character, combat, selection);
    summary = `护甲型号：${armor.model === 'guardian' ? '守护者' : '渗透者'}；已核对铁匠工具`;
    summaryEn = `Armor model: ${armor.model === 'guardian' ? 'Guardian' : 'Infiltrator'}; smith’s tools confirmed`;
  } else if (selection.ability === 'armor-thunder-applied') {
    const effect = combat.classState.artificer.arcaneArmor.thunder.find(e => e.id === selection.effectId);
    if (!effect || !effect.active || effect.applied) throw new CharacterRuntimeError('Choose an active, unrecorded Thunder Gauntlets effect');
    effect.applied = true; eventName = '雷霆战拳'; eventNameEn = 'Thunder Gauntlets';
    summary = `${effect.target}：已在场景落实攻击其他目标的劣势，持续至本人下回合开始`;
    summaryEn = `${effect.target}: disadvantage on attacks against others applied in scene until your next turn starts`;
  } else if (selection.ability === 'arcane-armor') {
    const armor = createArcaneArmor(character, combat, selection.itemKey, selection.toolKey, command.requestId);
    summary = `${armor.name}已转化为奥术护甲，使用一个动作；穿着时可作奇械师法器并忽略该护甲的力量要求`;
    summaryEn = `${armor.nameEn} became Arcane Armor using an action; while worn it is an artificer focus and ignores its Strength requirement`;
  } else if (selection.ability === 'wear-arcane-armor' || selection.ability === 'arcane-armor-helmet') {
    requireArmorAction(character, combat);
    const binding = arcaneArmor(character, combat, selection.ability === 'arcane-armor-helmet');
    if (!binding || binding.armor.id !== selection.armorId) throw new CharacterRuntimeError('This Arcane Armor is unavailable');
    eventName = '奥术护甲'; eventNameEn = 'Arcane Armor';
    if (selection.ability === 'wear-arcane-armor') {
      if (!!binding.item.is_equipped === selection.wear) throw new CharacterRuntimeError('The armor already has this worn state');
      armorEquip = {itemKey: binding.armor.itemKey, wear: selection.wear};
      summary = `使用一个动作${selection.wear ? '穿上' : '脱下'}${binding.armor.name}；脱下仍保留奥术护甲身份`;
      summaryEn = `Used an action to ${selection.wear ? 'don' : 'doff'} ${binding.armor.nameEn}; doffing preserves its Arcane Armor identity`;
    } else {
      if (binding.armor.helmet === selection.deployed) throw new CharacterRuntimeError('The helmet already has this state');
      if (combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus) throw new CharacterRuntimeError('Your bonus action is already spent');
      combat.classState.attacks.bonusUsed = true; binding.armor.helmet = selection.deployed;
      summary = `使用附赠动作${selection.deployed ? '展开' : '收回'}头盔`;
      summaryEn = `Used a bonus action to ${selection.deployed ? 'deploy' : 'retract'} the helmet`;
    }
  } else if (selection.ability === 'magical-tinkering' || selection.ability === 'end-tinkering' || selection.ability === 'tap-tinkering') {
    const result = resolveTinkering(character, combat, selection, command.requestId);
    infusionSplit = 'split' in result ? result.split : undefined; summary = result.summary; summaryEn = result.summaryEn;
    eventName = '魔法工艺'; eventNameEn = 'Magical Tinkering';
  } else if (selection.ability === 'infuse-item') {
    const result = resolveInfusion(character, combat, selection, command.requestId);
    infusionSplit = result.split; summary = result.summary; summaryEn = result.summaryEn;
  } else if (selection.ability === 'roll-initiative') {
    const result = rollInitiative(character, combat, selection, command.requestId, die);
    if (!result.encounter) {
      eventName = '先攻'; eventNameEn = 'Initiative';
      summary = `先攻 ${result.total}`; summaryEn = `Initiative ${result.total}`;
    } else {
      eventName = '先攻与突袭'; eventNameEn = 'Initiative & Surprise';
      summary = `先攻 ${result.total}；${result.encounter.surprise === 'active' ? '遭受突袭，首回合结束前不能行动、附赠动作或反应' : result.encounter.surprise === 'prevented' ? '规则保护阻止突袭' : '未遭突袭'}`;
      summaryEn = `Initiative ${result.total}; ${result.encounter.surprise === 'active' ? 'surprised: no actions, bonus actions or reactions until first turn ends' : result.encounter.surprise === 'prevented' ? 'surprise prevented by a rule' : 'not surprised'}`;
    }
  } else if (selection.ability === 'close-initiative-encounter') {
    closeInitiative(combat, selection); eventName = '战斗记录结束'; eventNameEn = 'Combat record closed'; summary = '结束本次先攻与突袭记录，不恢复职业资源'; summaryEn = 'Closed this initiative and surprise record; class resources are not restored';
  } else if (selection.ability === 'attune-infusion') {
    const item = attuneInfusion(character, combat, selection);
    eventName = '完成物品调谐'; eventNameEn = 'Item attunement completed'; summary = `短休专注于 ${item.name}，占用1个调谐名额`; summaryEn = `Short rest focused on ${item.nameEn}; occupies one attunement slot`;
  } else if (selection.ability === 'end-infusion-attunement') {
    const item = endInfusionAttunement(character, combat, selection);
    eventName = '结束物品调谐'; eventNameEn = 'Item attunement ended';
    const reason = {released: ['短休主动解除', 'voluntary short-rest release'], distance: ['超过100尺至少24小时', 'more than 100 ft away for at least 24 hours'], 'other-creature': ['其他生物已完成调谐', 'another creature attuned']}[selection.reason];
    summary = `${item.name}：${reason[0]}`; summaryEn = `${item.nameEn}: ${reason[1]}`;
  } else if (selection.ability === 'record-boots-position') {
    const label = recordBootsPosition(character, combat, selection, command.requestId);
    eventName = '本回合位置'; eventNameEn = 'Position this turn'; summary = `确认当前占据：${label}`; summaryEn = `Confirmed currently occupied: ${label}`;
  } else if (selection.ability === 'winding-path') {
    const move = teleportWindingPath(character, combat, selection, command.requestId);
    summary = `附赠动作传送 ${move.distance}尺：${move.from} → ${move.to}；目的地可见、未被占据且本回合到过`; summaryEn = `Bonus-action teleport ${move.distance} ft: ${move.from} → ${move.to}; visible, unoccupied, visited this turn`;
  } else if (selection.ability === 'infusion-dawn') {
    const result = restoreInfusionDawn(combat, selection, command.requestId, die);
    eventName = '注法黎明恢复'; eventNameEn = 'Infusion dawn recovery'; summary = result.summary; summaryEn = result.summaryEn;
  } else if (selection.ability === 'advance-affinity-time') {
    if(!combat.classState.sorcerer.affinityResistance)throw new CharacterRuntimeError('No active Elemental Affinity resistance');
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);
    eventName='元素亲和持续时间';eventNameEn='Elemental Affinity duration';
    summary=`游戏内过去 ${selection.seconds} 秒`;summaryEn=`${selection.seconds} seconds elapsed in game`;
  } else if (selection.ability === 'advance-infusion-time') {
    if (!combat.classState.artificer.infusions.deathSeconds) throw new CharacterRuntimeError('There is no pending infusion expiry after death');
    advanceCombatTime(combat, selection.seconds); runtime = advanceWildShapeLife(runtime, selection.seconds);
    eventName = '注法持续时间'; eventNameEn = 'Infusion duration';
    summary = `游戏内已过去 ${selection.seconds} 秒；下一次消退剩余 ${combat.classState.artificer.infusions.deathSeconds ?? 0} 秒`;
    summaryEn = `${selection.seconds} seconds elapsed in game; ${combat.classState.artificer.infusions.deathSeconds ?? 0} seconds until the next expiry`;
  } else if (isConcentrationSelection(selection)) {
    const result = resolveConcentrationCheck(character, combat, selection, command.requestId, die, runtime);
    if (result.runtime) runtime = result.runtime;
    eventName = '专注豁免'; eventNameEn = 'Concentration save'; summary = result.summary; summaryEn = result.summaryEn;
  } else if (selection.ability === 'flash-of-genius-after') {
    const result = resolveGeniusAfter(character, combat, selection, command.requestId);
    eventName = '灵光一闪'; eventNameEn = 'Flash of Genius'; summary = result.summary; summaryEn = result.summaryEn;
  } else if (selection.ability === 'flash-of-genius') {
    const result = resolveGenius(character, runtime, combat, selection, command.requestId, die);
    summary = result.summary; summaryEn = result.summaryEn;
  } else if (selection.ability === 'start-artificer-ritual') {
    if (!rules) throw new CharacterRuntimeError('Ritual rules unavailable');
    const ritual = startArtificerRitual(character, combat, selection.spellId, command.requestId, selection.focus, rules);
    eventName = '开始奇械师仪式'; eventNameEn = 'Begin artificer ritual';
    summary = `开始${ritual.name}，需维持施法 ${ritual.seconds} 秒；法器与材料已绑定，不消耗法术位`;
    summaryEn = `Began ${ritual.nameEn}; maintain casting for ${ritual.seconds} seconds; focus and materials bound, no spell slot spent`;
  } else if (selection.ability === 'advance-artificer-ritual') {
    if (!rules) throw new CharacterRuntimeError('Ritual rules unavailable');
    const ritual = requireArtificerRitual(character, combat, selection.ritualId, rules);
    if (selection.seconds > Math.max(0, ritual.seconds - ritual.elapsed)) throw new CharacterRuntimeError('Record only the remaining casting time, then complete the ritual');
    advanceCombatTime(combat, selection.seconds); runtime = advanceWildShapeLife(runtime, selection.seconds);
    reconcileArtificerRitual(character, combat, rules);
    eventName = '奇械师仪式进度'; eventNameEn = 'Artificer ritual progress';
    summary = `已维持施法 ${selection.seconds} 秒；${ritual.status === 'casting' ? '仍在施法，尚未生成效果' : '施法条件失效，仪式中断'}`;
    summaryEn = `${selection.seconds} seconds of casting recorded; ${ritual.status === 'casting' ? 'still casting, no effect created yet' : 'casting requirements lost; ritual interrupted'}`;
  } else if (selection.ability === 'finish-artificer-ritual') {
    if (!rules) throw new CharacterRuntimeError('Ritual rules unavailable');
    const ritual = requireArtificerRitual(character, combat, selection.ritualId, rules);
    const remaining = Math.max(0, ritual.seconds - ritual.elapsed);
    advanceCombatTime(combat, remaining); runtime = advanceWildShapeLife(runtime, remaining);
    requireArtificerRitual(character, combat, selection.ritualId, rules);
    inventoryConsumption.push(...consumeArtificerRitualMaterials(character, combat, ritual, command.requestId));
    ritual.status = 'completed'; ritual.castId = command.requestId; setConcentration(combat, '');
    const result = resolveSpellCast(character, runtime, combat, {ability: 'cast-spell', spellId: ritual.spellId, castingClass: 'artificer', slotLevel: ritual.level}, command.requestId, die, rules, {castingId: ritual.id, seconds: ritual.seconds, source: 'artificer'});
    runtime = result.runtime;
    eventName = '完成奇械师仪式'; eventNameEn = 'Complete artificer ritual';
    summary = `${ritual.name}：补记 ${remaining} 秒，仪式完成，未消耗法术位；${ritual.consumedBy ? '材料已扣除，请勿重复扣除' : ritual.focus.materials ? '有价材料保留' : '法器保留，无额外材料消耗'}；请记录目标效果`;
    summaryEn = `${ritual.nameEn}: ${remaining} remaining seconds recorded, ritual completed without a slot; ${ritual.consumedBy ? 'materials deducted once' : ritual.focus.materials ? 'priced materials retained' : 'focus retained, no additional materials consumed'}; record the target outcome`;
  } else if (selection.ability === 'consume-artificer-ritual-materials') {
    const ritual = combat.classState.artificer.rituals.find(record => record.id === selection.ritualId);
    if (!ritual || ritual.status === 'completed' || ritual.consumedBy || !ritual.focus.materials?.consumed) throw new CharacterRuntimeError('Choose unpaid consumed materials from an active or interrupted ritual');
    inventoryConsumption.push(...consumeArtificerRitualMaterials(character, combat, ritual, command.requestId));
    eventName = '奇械师仪式材料'; eventNameEn = 'Artificer ritual materials';
    summary = `${ritual.name}：材料已实际消耗并从背包扣除，中断不返还`;
    summaryEn = `${ritual.nameEn}: consumed materials deducted from inventory; interruption does not refund them`;
  } else if (selection.ability === 'cancel-artificer-ritual') {
    const ritual = combat.classState.artificer.rituals.find(record => record.id === selection.ritualId && record.status === 'casting');
    if (!ritual) throw new CharacterRuntimeError('This artificer ritual is no longer active');
    ritual.status = 'interrupted'; ritual.reason = 'cancelled'; if (combat.concentrationCastId === ritual.id) setConcentration(combat, '');
    eventName = '中断奇械师仪式'; eventNameEn = 'Cancel artificer ritual';
    summary = `${ritual.name}：仪式中断，重试需重新计时，未消耗法术位`;
    summaryEn = `${ritual.nameEn}: ritual interrupted; a retry starts over, no slot spent`;
  } else if (selection.ability === 'record-artificer-ritual-effect') {
    const ritual = combat.classState.artificer.rituals.find(record => record.id === selection.ritualId && record.status === 'completed' && !record.effect);
    if (!ritual) throw new CharacterRuntimeError('Choose a completed artificer ritual with no outcome recorded');
    ritual.target = selection.target; ritual.effect = selection.effect;
    eventName = '奇械师仪式效果'; eventNameEn = 'Artificer ritual outcome'; summary = `${ritual.name} → ${selection.target}：${selection.effect}`; summaryEn = `${ritual.nameEn} → ${selection.target}: ${selection.effect}`;
  } else if(selection.ability==='start-wizard-ritual'){
    if(!rules)throw new CharacterRuntimeError('Ritual rules unavailable');
    const ritual=startWizardRitual(character,combat,selection.spellId,command.requestId,rules,selection.materials);
    eventName='开始仪式';eventNameEn='Begin ritual';summary=`开始${ritual.name}，需持续施法 ${ritual.seconds} 秒；未消耗法术位`;summaryEn=`Began ${ritual.nameEn}; maintain casting for ${ritual.seconds} seconds, no slot spent`;
  } else if(selection.ability==='finish-wizard-ritual'){
    const ritual=activeWizardRitual(combat);
    if(!rules||!ritual||ritual.id!==selection.ritualId||combat.concentrationCastId!==ritual.id)throw new CharacterRuntimeError('This ritual was interrupted or is no longer active');
    requireWizardRitual(character,combat,ritual.spellId,rules);
    inventoryConsumption.push(...consumeRitualMaterials(character,combat,ritual,command.requestId,selection.materials));
    const seconds=Math.max(0,ritual.seconds-ritual.elapsed);advanceCombatTime(combat,seconds);runtime=advanceWildShapeLife(runtime,seconds);
    ritual.status='completed';ritual.castId=command.requestId;setConcentration(combat,'');
    const result=resolveSpellCast(character,runtime,combat,{ability:'cast-spell',spellId:ritual.spellId,castingClass:'wizard',slotLevel:ritual.level},command.requestId,die,rules,{castingId:ritual.id,seconds:ritual.seconds,source:'wizard'});
    runtime=result.runtime;eventName='完成仪式';eventNameEn='Complete ritual';summary=`${result.summary}；已确认持续专注和每回合施法动作，补记 ${seconds} 秒${ritual.materials?'；消耗材料已自动扣除':'；请按规则处理材料'}；请落实目标效果`;summaryEn=`${result.summary}; continuous concentration and casting actions confirmed, ${seconds} more seconds recorded${ritual.materials?'; consumed materials deducted from inventory':'; handle materials by the rules'}; resolve target effects`;
  } else if(selection.ability==='consume-wizard-ritual-materials'){
    const ritual=combat.classState.wizardRituals.find(entry=>entry.id===selection.ritualId);
    if(!ritual||ritual.materials?.consumedBy||ritual.status==='completed')throw new CharacterRuntimeError('Choose unrecorded materials from an active or interrupted ritual');
    inventoryConsumption.push(...consumeRitualMaterials(character,combat,ritual,command.requestId,selection.materials));
    if(!inventoryConsumption.length)throw new CharacterRuntimeError('This ritual has no consumed materials to record');
    eventName='仪式材料';eventNameEn='Ritual materials';summary=`${ritual.name}：已从物品栏扣除实际消耗的材料，中断不会返还`;summaryEn=`${ritual.nameEn}: consumed materials deducted from inventory; interruption does not refund them`;
  } else if(selection.ability==='cancel-wizard-ritual'){
    const ritual=activeWizardRitual(combat);if(!ritual||ritual.id!==selection.ritualId)throw new CharacterRuntimeError('This ritual is no longer active');
    ritual.status='interrupted';ritual.reason='cancelled';if(combat.concentrationCastId===ritual.id)setConcentration(combat,'');
    eventName='中断仪式';eventNameEn='Cancel ritual';summary=`已中断${ritual.name}，重试需重新开始；未消耗法术位`;summaryEn=`Cancelled ${ritual.nameEn}; a retry starts over, no slot spent`;
  } else if(selection.ability==='record-wizard-ritual-effect'){
    const ritual=combat.classState.wizardRituals.find(entry=>entry.id===selection.ritualId);
    if(!ritual||ritual.status!=='completed'||ritual.effect)throw new CharacterRuntimeError('Choose a completed ritual whose result has not been recorded');
    ritual.target=selection.target;ritual.effect=selection.effect;eventName='仪式效果';eventNameEn='Ritual effect';summary=`${ritual.name} → ${selection.target}：${selection.effect}`;summaryEn=`${ritual.nameEn} → ${selection.target}: ${selection.effect}`;
  } else if (selection.ability === 'learn-artificer-cantrips') {
    if (!rules) throw new CharacterRuntimeError('Artificer spell rules are unavailable');
    const result = learnArtificerCantrips(character, combat, selection, command.requestId, rules);
    const names = (ids: string[], zh: boolean) => ids.map(id => {const spell = rules.spell(id); return (zh ? spell?.name_zh : spell?.name_en) || spell?.name_en || id;}).join(zh ? '、' : ', ');
    eventName = '奇械师戏法学习'; eventNameEn = 'Artificer cantrip learning';
    summary = `学习：${names(result.learned, true) || '无'}；替换：${names(result.forgotten, true) || '无'}；使用 ${result.usedLevels.length} 次升级替换${result.repaired ? '；旧记录复核' : ''}`;
    summaryEn = `Learned: ${names(result.learned, false) || 'none'}; replaced: ${names(result.forgotten, false) || 'none'}; ${result.usedLevels.length} level-up replacements used${result.repaired ? '; legacy record reviewed' : ''}`;
  } else if(selection.ability==='prepare-artificer-spells'){
    if (!rules) throw new CharacterRuntimeError('Artificer spell rules are unavailable');
    const result = prepareArtificerSpells(character, combat, selection, command.requestId, rules);
    advanceCombatTime(combat, result.minutes * 60); runtime = advanceWildShapeLife(runtime, result.minutes * 60);
    eventName = '奇械师准备法术'; eventNameEn = 'Prepare artificer spells';
    summary = `已准备 ${result.count} 个法术；调整法器 ${result.minutes} 分钟；子职业始终准备法术不占名额`;
    summaryEn = `Prepared ${result.count} spells; tinkered with a focus for ${result.minutes} minutes; subclass spells do not count against the limit`;
  } else if(selection.ability==='prepare-wizard-spells'){

    if(!rules)throw new CharacterRuntimeError('Wizard spell rules are unavailable');
    const result=prepareWizardSpells(character,combat,selection,rules);advanceCombatTime(combat,result.minutes*60);runtime=advanceWildShapeLife(runtime,result.minutes*60);
    eventName='准备法术';eventNameEn='Prepare spells';summary=`已准备 ${result.count} 个计入上限的法师法术；研读 ${result.minutes} 分钟`;summaryEn=`Prepared ${result.count} wizard spells counted against the limit; ${result.minutes} minutes of study`;
  } else if(selection.ability==='configure-wizard-spells'){
    if(!rules)throw new CharacterRuntimeError('Wizard spell rules are unavailable');
    const result=configureWizardSpells(character,combat,selection,command.requestId,rules);
    if(result.studiedHours){advanceCombatTime(combat,result.studiedHours*3600);runtime=advanceWildShapeLife(runtime,result.studiedHours*3600);}
    eventName=selection.mode==='mastery'?'法术精通':'招牌法术';eventNameEn=selection.mode==='mastery'?'Spell Mastery':'Signature Spells';
    summary=`已选择 ${result.names}${result.studiedHours?'；完成 8 小时研读（不是长休）':''}`;summaryEn=`Selected ${result.namesEn}${result.studiedHours?'; completed 8 hours of study (not a long rest)':''}`;
  } else if(selection.ability==='wizard-new-day'){
    const day=startWizardDay(character,combat,selection.expectedDay);eventName='游戏日';eventNameEn='Game day';summary=`已确认进入第 ${day} 游戏日；奥术回想可在短休时再次使用`;summaryEn=`Game day ${day} confirmed; Arcane Recovery may be used at a short rest`;
  } else if(selection.ability==='foe-slayer-after'){
    const record=resolveFoeSlayerAfter(character,combat,selection.rollId,selection.choice,command.requestId);eventName='屠灭众敌';eventNameEn='Foe Slayer';summary=`${record.target}：修正后 ${record.total}；本回合屠灭众敌已使用`;summaryEn=`${record.target}: adjusted total ${record.total}; Foe Slayer used for this turn`;
  } else if(selection.ability==='close-foe-slayer-roll'){
    closeFoeSlayerRoll(combat,selection.rollId);eventName='屠灭众敌';eventNameEn='Foe Slayer';summary='效果已应用，关闭追加加值窗口';summaryEn='Effects applied; additional modifier window closed';
  } else if (selection.ability === 'configure-favored-enemy') {
    const result=configureFavoredEnemy(character,combat,selection,command.requestId);eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (selection.ability === 'end-favored-foe') {
    const foe = combat.classState.favoredFoe;
    if (!foe || foe.id !== selection.markId || foe.state !== 'active') throw new CharacterRuntimeError('This Favored Foe mark is no longer active');
    foe.state = 'ended'; foe.endedReason = 'voluntary';
    if (combat.concentrationCastId === foe.id) setConcentration(combat, '');
    eventName = '宿怨'; eventNameEn = 'Favored Foe'; summary = `已结束对 ${foe.target} 的宿怨，不返还次数`; summaryEn = `Ended Favored Foe on ${foe.target}; the use is not refunded`;
  } else if (isTargetMarkSelection(selection)) {
    const result = resolveTargetMark(character, combat, selection);
    eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (selection.ability === 'favored-by-gods-spell-attack') {
    const result=resolveFavoredSpellAttack(character,runtime,combat,selection,command.requestId,die);
    runtime=result.runtime; eventName=result.name; eventNameEn=result.nameEn; summary=result.summary; summaryEn=result.summaryEn;
  } else if (isFavoredDeathSelection(selection)) {
    const result=resolveFavoredDeath(character,runtime,combat,selection,command.requestId,die);
    runtime=result.runtime;eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (isAlliedHealing(selection)) {
    const result=resolveAlliedHealing(character,runtime,combat,selection,command.requestId,die,command.tabletopResults);
    runtime=result.runtime;eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (isHealingSelection(selection)) {
    const result=resolveSpellHealing(character,runtime,combat,selection,command.requestId,die);
    runtime=result.runtime;eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (selection.ability === 'favored-weapon-attack') {
    const result=resolveFavoredWeapon(character,runtime,combat,selection,command.requestId,die);
    runtime=result.runtime;eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (selection.ability === 'favored-by-gods-save') {
    const result=resolveFavoredSave(character,runtime,combat,selection,command.requestId,die);
    runtime=result.runtime; eventName=result.name; eventNameEn=result.nameEn; summary=result.summary; summaryEn=result.summaryEn;
  } else if (selection.ability === 'roll-saving-throw') {
    if (runtime.lifeStatus === 'dead') throw new CharacterRuntimeError('A dead character cannot make this saving throw');
    const names = { str: '力量', dex: '敏捷', con: '体质', int: '智力', wis: '感知', cha: '魅力' };
    eventName = `${names[selection.save]}豁免`; eventNameEn = `${selection.save.toUpperCase()} saving throw`;
    const result = ownSaveRoll(character, combat, selection.save, selection, command.requestId, die, eventName, eventNameEn, runtime);
    const natural = naturalSaveOutcome(result.rows[0].dice, result.mode, result.d20Minimum);
    result.geniusSaveWindow = {save: selection.save, dc: selection.dc ?? null, open: true};
    combat.history = [result, ...combat.history].slice(0, 20);
    const verdict = natural ? natural === 'passed' ? '天然 20 · 大成功' : '天然 1 · 大失败'
      : selection.dc ? savePassed(result, selection.dc) ? '成功' : '失败' : '';
    const verdictEn = natural ? natural === 'passed' ? 'Natural 20 · Critical success' : 'Natural 1 · Critical failure'
      : selection.dc ? savePassed(result, selection.dc) ? 'passed' : 'failed' : '';
    const dc = selection.dc ? ` / DC ${selection.dc}` : '';
    summary = `${selection.context ? `${selection.context}；` : ''}${eventName} ${result.total}${dc}${verdict ? `：${verdict}` : ''}`;
    summaryEn = `${selection.context ? `${selection.context}; ` : ''}${eventNameEn} ${result.total}${dc}${verdictEn ? `: ${verdictEn}` : ''}`;
  } else if (isDruidSelection(selection)) {
    if (command.tabletopResults) completeTabletopFormResults(combat);
    const result = resolveDruid(character, runtime, combat, selection, command.requestId, die, rules?.form, inventorySource, rules?.equipment);
    if (command.tabletopResults) completeTabletopFormResults(combat);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isCheckSelection(selection)) {
    const result = resolveAbilityCheck(character, runtime, combat, selection, command.requestId, die);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isSpellRollSelection(selection)) {
    if (command.tabletopResults) completeTabletopSpellResults(combat, selection.castId);
    const result = resolveSpellRolls(character, runtime, combat, selection, command.requestId, die, rules, command.tabletopResults);
    if (command.tabletopResults) completeTabletopSpellResults(combat, selection.castId);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isSpellGlyphSelection(selection)) {
    const result = resolveSpellGlyph(character, runtime, combat, selection, command.requestId, die, rules);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isSpellSummonSelection(selection)) {
    const result = resolveSpellSummon(character, runtime, combat, selection, command.requestId, die);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isSpellWardSelection(selection)) {
    if (command.tabletopResults && selection.ability !== 'spell-ward-apply') completeTabletopSpellResults(combat, selection.castId);
    const result = resolveSpellWard(character, runtime, combat, selection, command.requestId, die);
    if (command.tabletopResults) completeTabletopSpellResults(combat, selection.castId);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isSpellFaithfulHoundSelection(selection)) {
    const result = resolveSpellFaithfulHound(character, runtime, combat, selection, command.requestId, die, command.tabletopResults);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isSpellSaveSelection(selection)) {
    if (command.tabletopResults) completeTabletopSpellResults(combat, selection.castId);
    if (selection.ability === 'spell-target-save' && selection.tableTarget) {
      const session = combat.classState.spellSaves.find(row => row.cast.id === selection.castId);
      if (!command.tabletopResults || selection.index !== (session?.targets.length ?? 0) || selection.number !== 1)
        throw new CharacterRuntimeError('Refresh the current saving throw before rolling for another creature');
      if (session) {
        if (selection.index >= tableSaveTargetLimit(session.cast))
          throw new CharacterRuntimeError('This casting has no additional saving throw targets');
        resolveSpellSaves(character, runtime, combat, {
          ability: 'spell-save-add-target', castId: selection.castId,
          name: selection.tableTarget, eligibleTarget: true,
        }, command.requestId, die);
      } else {
        const cast = combat.classState.spellRolls.find(row => row.cast.id === selection.castId)?.cast;
        const targets = cast?.twinTargets ?? [selection.tableTarget];
        if (targets[0] !== selection.tableTarget)
          throw new CharacterRuntimeError('Use the original Twinned Spell target');
        resolveSpellRolls(character, runtime, combat, {
          ability: 'spell-roll-targets', castId: selection.castId, targets,
          eligibleTargets: true, targetNotCharmer: selection.targetNotCharmer,
        }, command.requestId, die, rules, true);
      }
    }
    const result = resolveSpellSaves(character,runtime, combat, selection, command.requestId, die);
    if (command.tabletopResults) completeTabletopSpellResults(combat, selection.castId);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isDomainSelection(selection)) {
    const result = resolveDomain(character, runtime, combat, selection, command.requestId, die, rules);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isClericSelection(selection)) {
    const result = resolveCleric(character, runtime, combat, selection, command.requestId, die, command.tabletopResults);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isAttackSelection(selection)) {
    const result = resolveAttackAction(character, runtime, combat, selection, command.requestId, die, rules?.equipment);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isCreationSelection(selection)) {
    const result = resolveCreation(character, runtime, combat, selection, command.requestId, die);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isGlamourSelection(selection)) {
    const result = resolveGlamour(character, runtime, combat, selection, command.requestId, die);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isBardSocialSelection(selection)) {
    const result = resolveBardSocial(character, runtime, combat, selection, command.requestId, die);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isBardCollegeSelection(selection)) {
    const result = resolveBardCollege(character, runtime, combat, selection, command.requestId, die);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isBardSelection(selection)) {
    const result = resolveBardCombat(character, runtime, combat, selection, command.requestId, die);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if(isBalanceSelection(selection)){
   const r=resolveBalance(character,runtime,combat,selection,command.requestId,die,command.tabletopResults);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(selection.ability==='bastion-of-law'){
   runtime=createBastion(character,runtime,combat,selection,command.requestId);eventName='律法壁垒';eventNameEn='Bastion of Law';summary=`动作：消耗${selection.points}术法点，为${selection.name}建立${selection.points}d8护盾，替换原护盾`;summaryEn=`Action: spend ${selection.points} sorcery points to ward ${selection.name} with ${selection.points}d8, replacing the previous ward`;
  } else if(selection.ability==='bastion-external'){
   const total=spendBastion(combat,selection,'other',command.requestId,die);eventName='律法壁垒';eventNameEn='Bastion of Law';summary=`${combat.classState.sorcerer.bastion!.name}护盾消耗${selection.count}d8，减伤${total}；在目标角色卡抗性前应用`;summaryEn=`${combat.classState.sorcerer.bastion!.name}: expend ${selection.count}d8 to reduce damage by ${total}; apply before resistance on the target sheet`;
  } else if(isImplosionSelection(selection)){
   const r=resolveImplosion(character,runtime,combat,selection,command.requestId,die,command.tabletopResults);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(isCavalcade(selection)){
   const r=resolveCavalcade(character,runtime,combat,selection,command.requestId,command.tabletopResults);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(selection.ability==='trance-incoming'){
   const r=rollIncomingAttack(character,combat,selection,command.requestId,die);eventName=r.name;eventNameEn=r.nameEn!;summary=`${selection.attacker}攻击本人：${r.total}；${r.formula}。确认命中后在受伤入口结算伤害`;summaryEn=`${selection.attacker} attacks you: ${r.total}; ${r.formula}. After confirming a hit, resolve damage in Damage received`;
  } else if(selection.ability==='trance-time'){
   if(!combat.classState.sorcerer.trance)throw new CharacterRuntimeError('No Trance of Order record');advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='秩序恍惚计时';eventNameEn='Trance of Order time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(selection.ability==='flesh-time'){
   if(!combat.classState.sorcerer.flesh?.length)throw new CharacterRuntimeError('No Revelation in Flesh record');advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='血肉启示计时';eventNameEn='Revelation in Flesh time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(isFleshSelection(selection)){
   const r=resolveFlesh(character,runtime,combat,selection,command.requestId);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(selection.ability==='clockwork-manifestation'){
   if(!hasClockworkMagic(character))throw new CharacterRuntimeError('Clockwork Magic is required');const choice=selection.choice??die(6);combat.classState.sorcerer.clockworkManifest=choice;eventName='秩序显现';eventNameEn='Manifestation of Order';summary=`施法时的秩序显现：${choice}`;summaryEn=`Manifestation of Order while casting: ${choice}`;
  } else if(selection.ability==='clockwork-replace'){
   const saved=combat.classState.sorcerer.clockwork;if(!hasClockworkMagic(character)||!saved||saved.level!==classLevel(character,'sorcerer'))throw new CharacterRuntimeError('No Clockwork Magic learning record');
   combat.classState.sorcerer.clockwork=replacePsionicSpell(saved,selection.at,selection.slot,selection.spell,id=>{const s=rules?.spell(id);return s?{level:s.level,school:s.school_id??'',classes:rules?.spellClasses?.(id)??[]}:null;},clockworkSpellRules);eventName='时钟魔法替换';eventNameEn='Clockwork Magic replacement';summary=`${selection.at}级赠法替换为${selection.spell}`;summaryEn=`Level ${selection.at}: bonus spell replaced with ${selection.spell}`;
  } else if(selection.ability==='psionic-replace'){
    const saved=combat.classState.sorcerer.psionic;
    if(!hasPsionicSpells(character)||!saved||saved.level!==classLevel(character,'sorcerer'))throw new CharacterRuntimeError('No available Psionic Spells learning record');
    combat.classState.sorcerer.psionic=replacePsionicSpell(saved,selection.at,selection.slot,selection.spell,id=>{const spell=rules?.spell(id);return spell?{level:spell.level,school:spell.school_id??'',classes:rules?.spellClasses?.(id)??[]}:null;});
    eventName='灵能法术替换';eventNameEn='Psionic Spells replacement';summary=`${selection.at}级灵能赠法替换为${selection.spell}`;summaryEn=`Level ${selection.at}: psionic grant replaced with ${selection.spell}`;
  } else if(selection.ability==='telepathic-speech-time'){
    if(!combat.classState.sorcerer.speech)throw new CharacterRuntimeError('No Telepathic Speech record');advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='传心谈话计时';eventNameEn='Telepathic Speech time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(isSpeechSelection(selection)){
    const r=resolveSpeech(character,combat,selection,command.requestId);eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(selection.ability==='umbral-time'){
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='幽暗形态计时';eventNameEn='Umbral Form time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(isShadowTransformSelection(selection)){
    const r=resolveShadowTransform(character,runtime,combat,selection,command.requestId);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(selection.ability==='hound-time'){
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='凶兆猎犬计时';eventNameEn='Hound time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(isHoundSelection(selection)){
    const r=resolveHound(character,runtime,combat,selection,command.requestId,die,command.tabletopResults);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(selection.ability==='shadow-darkness-time'){
    if(!combat.classState.sorcerer.shadowDarkness)throw new CharacterRuntimeError('No active Eyes of the Dark casting');
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='幽暗之瞳计时';eventNameEn='Eyes of the Dark time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if (selection.ability==='wind-soul-time') {
    if(!combat.classState.sorcerer.windSoul?.share)throw new CharacterRuntimeError('No Wind Soul sharing record');
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='清风之灵计时';eventNameEn='Wind Soul time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(selection.ability==='wild-surge-time'){
    if(!combat.classState.sorcerer.surge?.reincarnation?.windows.length&&!combat.classState.polymorph&&!combat.classState.sorcerer.surge?.glows?.length&&!combat.classState.sorcerer.surge?.veils?.length&&!combat.classState.sorcerer.surge?.flights?.length&&!combat.classState.sorcerer.surge?.aerial?.length&&!combat.classState.sorcerer.surge?.creatures?.length&&!combat.classState.sorcerer.surge?.areas?.length&&!combat.classState.sorcerer.surge?.fireTouch&&!combat.classState.sorcerer.surge?.alcohol&&!combat.classState.sorcerer.surge?.appearance&&!combat.classState.sorcerer.surge?.manifestations&&!combat.classState.sorcerer.surge?.seeInvisible&&!combat.classState.sorcerer.surge?.mirror&&!combat.classState.sorcerer.surge?.piercing?.length&&!combat.classState.sorcerer.surge?.poison?.length&&!combat.classState.sorcerer.surge?.teleport&&!combat.classState.sorcerer.surge?.regeneration&&!combat.classState.sorcerer.surge?.resistance&&!combat.classState.sorcerer.surge?.shield&&!combat.classState.sorcerer.surge?.mute&&!combat.classState.sorcerer.surge?.bonusCasting&&!combat.classState.sorcerer.surge?.eye&&!combat.classState.sorcerer.surge?.nextSave&&!combat.classState.sorcerer.surge?.nextDamage&&!combat.classState.sorcerer.surge?.growth&&!combat.classState.sorcerer.surge?.invisibility&&!combat.classState.sorcerer.surge?.recurring)throw new CharacterRuntimeError('No ongoing surge record');
    advanceCombatTime(combat,selection.seconds);runtime=advanceWildShapeLife(runtime,selection.seconds);eventName='狂野浪涌计时';eventNameEn='Wild Surge time';summary=`经过${selection.seconds}游戏秒`;summaryEn=`Elapsed ${selection.seconds} game seconds`;
  } else if(isSurgeSelection(selection)){
    const r=resolveSurge(character,combat,selection,command.requestId,die,runtime,rules,command.tabletopResults);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if(selection.ability==='tides-of-chaos'){
    const r=armTides(character,combat,selection.kind);eventName='混乱之潮';eventNameEn='Tides of Chaos';summary=r.summary;summaryEn=r.summaryEn;
  } else if (isBendLuckSelection(selection)) {
    const r=resolveBendLuck(character,runtime,combat,selection,command.requestId,die,command.tabletopResults);runtime=r.runtime;eventName=r.name;eventNameEn=r.nameEn;summary=r.summary;summaryEn=r.summaryEn;
  } else if (isFurySelection(selection)) {
    const result=resolveStormFury(character,runtime,combat,selection,command.requestId,die,command.tabletopResults);eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (selection.ability==='tempestuous-after-cast') {
    const result=finishTempestuousMagic(character,combat,selection.castId,{timing:'after',feet:selection.feet,route:selection.route,movementAvailable:true});
    eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (isPresenceSelection(selection)) {
    const result=resolvePresence(character,runtime,combat,selection,command.requestId,die);
    runtime=result.runtime;eventName=result.name;eventNameEn=result.nameEn;summary=result.summary;summaryEn=result.summaryEn;
  } else if (isSorcererSelection(selection)) {
    const result = resolveSorcerer(character, runtime, combat, selection);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isClericBattleSelection(selection)) {
    const result = resolveClericBattle(character, runtime, combat, selection, command.requestId, die, rules?.equipment, command.tabletopResults);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isConditionSelection(selection)) {
    const result = resolveConditionCombat(character, runtime, combat, selection, command.requestId);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isDefenseSelection(selection)) {
    const result = resolveDefenseCombat(character, runtime, combat, selection, command.requestId, die, rules?.equipment);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else if (isMonkSelection(selection)) {
    const result = resolveMonkCombat(character, runtime, combat, selection, command.requestId, die, rules?.equipment);
    runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
  } else switch (selection.ability) {
    case 'weapon-roll': {
      const weapon = selection.weaponId === UNARMED_STRIKE ? unarmedStrike : armorWeaponById(selection.weaponId) ?? rules?.equipment(selection.weaponId);
      if (!weapon) throw new CharacterRuntimeError('Weapon source is unavailable');
      const result = resolveWeaponRoll(character, runtime, combat, weapon, selection, command.requestId, die, rules?.equipment);
      runtime = result.runtime;
      eventName = result.record.name; eventNameEn = result.record.nameEn ?? result.record.name;
      summary = `${selection.kind === 'attack' ? '命中' : '伤害'}：${result.record.total}`;
      summaryEn = `${selection.kind === 'attack' ? 'Attack' : 'Damage'}: ${result.record.total}`;
      if (selection.kind === 'damage' && selection.options.sneak) { summary += '；本回合偷袭已使用'; summaryEn += '; Sneak Attack used this turn'; }
      if (selection.kind === 'damage' && selection.options.smite) {
        summary += `；消耗${spellPoolName(selection.options.smite.pool, true)} ${selection.options.smite.level} 环位`;
        summaryEn += `; spent ${selection.options.smite.pool} level ${selection.options.smite.level} slot`;
      }
      if (result.bard.summary) { summary += `；${result.bard.summary}`; summaryEn += `; ${result.bard.summaryEn}`; }
      if (result.stun) { summary += `；${result.stun.summary}`; summaryEn += `; ${result.stun.summaryEn}`; }
      break;
    }
    case 'rage':
      if (selection.end) {
        if (!combat.classState.effects.rage) throw new CharacterRuntimeError('Rage is not active');
        combat.classState.effects.rage = null;
        summary = '以附赠动作结束狂暴'; summaryEn = 'Ended Rage as a bonus action';
      } else {
        if (isRaging(character, combat)) throw new CharacterRuntimeError('Rage is already active');
        if (classLevel(character, 'barbarian') < 20) spendResource('rule:barbarian:rage');
        combat.classState.effects.rage = { roundsLeft: 10, sustained: combat.classState.attackedThisTurn };
        setConcentration(combat, '');
        summary = '进入狂暴，结束原有专注；持续 1 分钟'; summaryEn = 'Entered Rage for 1 minute; previous concentration ended';
        if (wearsHeavyArmor(character, rules?.equipment)) {
          summary += '。身穿重甲，不获得狂暴的力量优势、附伤和物理抗性';
          summaryEn += '. Heavy armor suppresses Rage’s Strength advantage, bonus damage and physical resistance';
        }
      }
      break;
    case 'reckless-attack':
      if (combat.classState.attackedThisTurn || combat.classState.effects.reckless) throw new CharacterRuntimeError('Choose Reckless Attack before the first attack of your turn');
      combat.classState.effects.reckless = true;
      delete combat.classState.effects.recklessAttackEnded;
      summary = '本回合力量近战武器攻击具有优势；直到你的下一回合，攻击你具有优势';
      summaryEn = 'STR melee weapon attacks have advantage this turn; attacks against you have advantage until your next turn';
      break;
    case 'dimension-door-migrate': throw new CharacterRuntimeError('Legacy receipt migration requires the stored character transaction');
    case 'dimension-door-scene': {
      eventName='任意门场景同伴';eventNameEn='Dimension Door scene companion';
      ({summary,summaryEn}=resolveDimensionDoorScene(combat,character.id,selection,command.requestId));break;
    }
    case 'dimension-door-companion': {
      const {outcome,plane}=prepareDimensionDoorCompanion(character,combat,rules?.dimensionDoorCaster,selection);
      let damage=0;
      eventName='任意门同伴结算';eventNameEn='Dimension Door companion';
      if(outcome.failed){
        const hit=resolveIncomingDamage(character,runtime,combat,{...selection.defense?.external,bastion:selection.defense?.bastion,strengthGrave:selection.defense?.strengthGrave,ability:'receive-damage',amount:outcome.forceDamage,damageType:'force'},command.requestId,die,rules?.equipment);
        runtime=hit.runtime;damage=hit.amount;summary=`任意门失败；${hit.summary}`;summaryEn=`Dimension Door failed; ${hit.summaryEn}`;
      }else{
        const surge=combat.classState.sorcerer.surge??={records:[]};
        surge.planarPosition??={plane,location:null,eventId:command.requestId,reason:'local-teleport'};
        recordLocalTeleport(combat,outcome.to,command.requestId,plane);
        summary=`任意门：随同伴传送至${plane}的${outcome.to}`;summaryEn=`Dimension Door: accompanied caster to ${outcome.to} on ${plane}`;
      }
      combat.classState.dimensionDoorArrivals=[{casterId:selection.casterId,castId:selection.castId,to:outcome.to,failed:outcome.failed,forceDamage:outcome.forceDamage,resolution:{id:command.requestId,characterId:character.id!,at:new Date().toISOString(),plane,damage,defense:selection.defense}},...(combat.classState.dimensionDoorArrivals??[])].slice(0,40);
      break;
    }
    case 'receive-damage': {
      const result = resolveIncomingDamage(character, runtime, combat, selection, command.requestId, die, rules?.equipment);
      runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
      break;
    }
    case 'cast-spell': {
      const result = resolveSpellCast(character, runtime, combat, selection, command.requestId, die, rules);
      inventoryConsumption.push(...(result.inventoryConsumption ?? []));
      runtime = result.runtime; eventName = result.name; eventNameEn = result.nameEn; summary = result.summary; summaryEn = result.summaryEn;
      if(selection.dimensionDoor){
        const cast=combat.classState.spellCasts.find(c=>c.id===command.requestId)!;
        const casterSize=effectiveCreatureSize(character,combat);
        const carryingCapacity=character.derived?.snapshot.carryingCapacity;
        if(!casterSize||carryingCapacity===undefined)throw new CharacterRuntimeError('Resolve caster size and carrying capacity before Dimension Door');
        const outcome=planDimensionDoor(combat,selection.dimensionDoor,{rangeFeet:cast.metamagic==='distant'?1000:500,casterSize,carryingCapacity:carryingCapacity*sizeCapacityRatio(character,combat)},die);
        cast.dimensionDoor={...outcome,casterCharacterId:character.id,companionPending:!!outcome.companion};
        if(outcome.failed){
          const hit=resolveIncomingDamage(character,runtime,combat,{...outcome.defense?.external,bastion:outcome.defense?.bastion,strengthGrave:outcome.defense?.strengthGrave,ability:'receive-damage',amount:outcome.forceDamage,damageType:'force'},command.requestId,die,rules?.equipment);
          runtime=hit.runtime;cast.dimensionDoor.selfDamage=hit.amount;
          summary+=`；落点被占据，传送失败；${hit.summary}`;summaryEn+=`; destination occupied, teleport failed; ${hit.summaryEn}`;
        }else{
          recordLocalTeleport(combat,outcome.to,command.requestId,outcome.destinationPlane);
          summary+=`；传送至${outcome.to}，${outcome.feet}尺`;summaryEn+=`; teleported ${outcome.feet} ft to ${outcome.to}`;
        }
      }
      break;
    }

    case 'sneak-attack':
    case 'divine-smite': {
      const weapon = rules?.equipment(selection.weaponId);
      if (!weapon || !character.inventory.some((item) => item.equipment_id === selection.weaponId && item.quantity > 0)
        || !weapon.damage_dice) throw new CharacterRuntimeError('Choose an owned weapon');
      const properties = parse<string[]>(weapon.properties_json, []).map((entry) => entry.toLowerCase());
      const ranged = /ranged/i.test(weapon.subcategory ?? '');
      let count: number;
      let sides: number;
      let damageType: string;
      if (selection.ability === 'sneak-attack') {
        if (!ranged && !properties.includes('finesse')) throw new CharacterRuntimeError('Sneak Attack requires a finesse or ranged weapon');
        const mode = attackConditionMode(character, combat, selection.mode, false, { attribute: 'dex' }).mode;
        if (mode === 'disadvantage' || (mode !== 'advantage' && !selection.allyNearby)) {
          throw new CharacterRuntimeError('Sneak Attack needs advantage or an eligible enemy of the target nearby, without disadvantage');
        }
        once('sneak-attack');
        count = Math.ceil(classLevel(character, 'rogue') / 2);
        sides = 6;
        damageType = weapon.damage_type_id ?? 'piercing';
      } else {
        if (ranged) throw new CharacterRuntimeError('Divine Smite requires a melee weapon attack');
        if (selection.pool === 'pact') {
          const pactLevel = combatPactLevel(character);
          if (pactLevel !== selection.slotLevel) throw new CharacterRuntimeError('Pact slot level does not match the selected pool');
          runtime = applyCharacterRuntimeAction(runtime, { type: 'spendSpellSlot', pool: 'pact' });
        } else {
          runtime = applyCharacterRuntimeAction(runtime, { type: 'spendSpellSlot', pool: selection.pool, level: selection.slotLevel });
        }
        count = Math.min(5, selection.slotLevel + 1) + (selection.undeadOrFiend ? 1 : 0);
        sides = 8;
        damageType = 'radiant';
      }
      count *= selection.critical ? 2 : 1;
      const dice = selection.damage === undefined ? Array.from({ length: count }, () => die(sides)) : [];
      if (dice.some((value) => !Number.isInteger(value) || value < 1 || value > sides)) throw new CharacterRuntimeError('Invalid die result');
      const total = selection.damage ?? dice.reduce((sum, value) => sum + value, 0);
      const result: RollRecord = { id: command.requestId, name: profile!.name, nameEn: profile!.nameEn, at: new Date().toISOString(),
        kind: 'damage', formula: `${count}d${sides}`, total, mode: 'normal', critical: selection.critical, manual: selection.damage !== undefined,
        rows: [{ name: profile!.name, nameEn: profile!.nameEn, damageType, dice, bonus: 0, total }] };
      combat.history = [result, ...combat.history].slice(0, 20);
      summary = `${selection.target}：${weapon.name_zh || weapon.name_en} 命中附加 ${total} 点伤害（${count}d${sides}）；基础武器伤害另计`;
      summaryEn = `${selection.target}: ${weapon.name_en} adds ${total} damage (${count}d${sides}); weapon damage is separate`;
      break;
    }
    case 'second-wind': {
      spendResource('rule:fighter:second-wind');
      const rolled = record(10, classLevel(character, 'fighter'), selection.roll, 'healing');
      runtime = applyCharacterRuntimeAction(runtime, { type: 'heal', amount: rolled });
      const restored = runtime.currentHp - current.currentHp;
      summary = `恢复 ${restored} 点生命（掷骰 ${rolled}）；回气消耗 1 次`;
      summaryEn = `Restored ${restored} HP (rolled ${rolled}); spent 1 Second Wind use`;
      break;
    }
    case 'action-surge':
      once('action-surge');
      spendResource('rule:fighter:action-surge');
      combat.classState.attacks.surgeAvailable = true;
      summary = '本回合获得 1 个额外动作；动作如潮消耗 1 次';
      summaryEn = 'One additional action this turn; spent 1 Action Surge use';
      break;
    case 'indomitable': {
      spendResource('rule:fighter:indomitable');
      const rerolled = rerollOwnSave(character, combat, selection.save, selection, command.requestId, die, eventName, eventNameEn);
      combat.history = [rerolled, ...combat.history].slice(0, 20);
      const total = rerolled.total;
      summary = `${selection.save.toUpperCase()} 豁免重掷 ${total}，必须采用新结果；不屈消耗 1 次`;
      summaryEn = `${selection.save.toUpperCase()} save rerolled: ${total}; must use this result; spent 1 Indomitable use`;
      break;
    }
    case 'lay-on-hands': {
      if (selection.mode === 'cure-self') {
        const ids = selection.effectIds ?? [];
        const effects = curableSelfEffects(combat).filter((effect) => ids.includes(effect.id));
        if (!ids.length || new Set(ids).size !== ids.length || effects.length !== ids.length || selection.amount !== ids.length * 5) throw new CharacterRuntimeError('Choose distinct diseases or poisons on yourself; each costs 5 pool points');
        spendResource('rule:paladin:lay-on-hands', ids.length * 5);
        combat.selfEffects = combat.selfEffects.filter((effect) => !ids.includes(effect.id));
        summary = `净化自身 ${ids.length} 项疾病／毒素，消耗 ${ids.length * 5} 点圣疗；其他来源保留`;
        summaryEn = `Cured ${ids.length} disease(s)/poison(s) on self; spent ${ids.length * 5} Lay on Hands points; other sources remain`;
        break;
      }
      if (selection.mode === 'cure' && selection.amount % 5 !== 0) throw new CharacterRuntimeError('Curing costs 5 pool points per disease or poison');
      spendResource('rule:paladin:lay-on-hands', selection.amount);
      if (selection.mode === 'heal-self') {
        runtime = applyCharacterRuntimeAction(runtime, { type: 'heal', amount: selection.amount });
        summary = `自身恢复 ${runtime.currentHp - current.currentHp} 点生命；消耗 ${selection.amount} 点圣疗`;
        summaryEn = `Restored ${runtime.currentHp - current.currentHp} HP to self; spent ${selection.amount} Lay on Hands points`;
      } else if (selection.mode === 'heal-other') {
        summary = `${selection.target}：治疗 ${selection.amount} 点；在目标角色卡应用，已扣除圣疗`;
        summaryEn = `${selection.target}: heal ${selection.amount} HP; apply on the target's sheet; pool spent`;
      } else {
        summary = `${selection.target}：解除 ${selection.amount / 5} 项疾病／毒素；消耗 ${selection.amount} 点圣疗`;
        summaryEn = `${selection.target}: cure ${selection.amount / 5} disease(s)/poison(s); spent ${selection.amount} pool points`;
      }
      break;
    }
    case 'uncanny-dodge': {
      const result = resolveIncomingDamage(character, runtime, combat, { ability: 'receive-damage', amount: selection.damage,
        uncannyDodge: true, visibleAttacker: true }, command.requestId, die, rules?.equipment);
      runtime = result.runtime; summary = result.summary; summaryEn = result.summaryEn;
      break;
    }
    case 'cunning-action': {
      if(selection.maneuver==='dash')grantMovementDash(combat,command.requestId);
      const names = { dash: ['疾走', 'Dash'], disengage: ['撤离', 'Disengage'], hide: ['躲藏', 'Hide'] };
      summary = `附赠动作：${names[selection.maneuver][0]}${selection.maneuver === 'hide' ? '；仍需按环境进行隐匿检定' : ''}`;
      summaryEn = `Bonus action: ${names[selection.maneuver][1]}${selection.maneuver === 'hide' ? '; resolve Stealth against the situation' : ''}`;
      break;
    }
    case 'next-turn': {
      finishHasteTurn(combat);
      endAstralTurn(combat);
      endGreaseTurn(combat,command.requestId);
      endSelfConfusionTurn(combat);
      let umbralDamage='';let umbralDamageEn='';
      if(combat.classState.ownTurn&&activeUmbral(character,combat)&&combat.classState.sorcerer.umbral?.insideObject){const hit=resolveIncomingDamage(character,runtime,combat,{ability:'receive-damage',amount:5,damageType:'force'},command.requestId,die,rules?.equipment);runtime=hit.runtime;umbralDamage=`；幽暗形态回合结束在物体内：${hit.summary}`;umbralDamageEn=`; Umbral Form turn ended inside an object: ${hit.summaryEn}`;}

      creationTurnBoundary(combat, false);
      combat.classState.attacks = emptyAttackState();
      combat.classState.twoWeapon = null;
      combat.classState.spellTiming = { bonus: false, other: false };
      combat.classState.bard.glamour.attackers = [];
      if (combat.classState.ownTurn) {
        const guide=combat.classState.sorcerer.stormGuide;if(guide?.wind&&--guide.wind.ownEnds<=0)guide.wind=null;
        const shape = combat.classState.druid.shape;
        if (shape?.freeze && --shape.freeze.ends <= 0) shape.freeze = null;
        advanceSelfEffects(combat, 'end-own-turn');
        glowOwnTurnEnd(combat);
        clericOwnTurnEnd(combat);
        combat.classState.bard.glamour.vulnerable = combat.classState.bard.glamour.vulnerable.filter((entry) => entry.stage !== 'current');
        combat.classState.bard.flourishSpeed = false;
        combat.classState.bard.lastFlourish = null;
        combat.classState.bard.countercharmEnds = Math.max(0, combat.classState.bard.countercharmEnds - 1);
        combat.classState.monk.stuns = combat.classState.monk.stuns.filter((stun) => --stun.endsRemaining > 0);
        combat.classState.monk.sequence = null;
        combat.classState.monk.step = null;
      }
      const rage = combat.classState.effects.rage;
      if (combat.classState.ownTurn && rage) {
        if (!rage.sustained && !selection.sustainedRage && !hasCombatFeature(character, 'barbarian', 15, 'persistent-rage')) combat.classState.effects.rage = null;
        else rage.sustained = false;
      }
      combat.classState.ownTurn = false;
      combat.classState.turn += 1;
      combat.classState.usedThisTurn = [];
      summary = `进入第 ${combat.classState.turn} 个回合，重置每回合能力`;
      summaryEn = `Turn ${combat.classState.turn}; per-turn abilities reset`;
      summary+=umbralDamage;summaryEn+=umbralDamageEn;
      if (rage && !combat.classState.effects.rage) { summary += '；未攻击敌人或受伤，狂暴结束'; summaryEn += '; no hostile attack or damage, Rage ended'; }
      break;
    }
    case 'start-own-turn': {
      if (combat.classState.ownTurn) throw new CharacterRuntimeError('Your turn is already active');
      endSurgePlant(combat,'turn-start');
      creationTurnBoundary(combat, true);
      combat.classState.cleric.battle.keeperUsed = false;
      advanceSelfEffects(combat, 'start-own-turn');
      expireArmorThunder(combat);
      combat.classState.attacks = emptyAttackState();
      combat.classState.twoWeapon = null;
      combat.classState.spellTiming = { bonus: false, other: false };
      combat.classState.bard.glamour.attackers = [];
      for (const entry of combat.classState.bard.glamour.vulnerable) entry.stage = 'current';
      combat.classState.bard.flourishAc = 0;
      combat.classState.bard.unsettled = [];
      if (!selection.sameRound) combat.classState.bard.psychicUsed = false;
      startRecurringSurge(character,combat,command.requestId,selection.sameRound?0:6);
      const regenerationHp=runtime.currentHp;
      const regeneration=combat.classState.sorcerer.surge?.regeneration;
      if(regeneration&&regeneration.seconds>=(selection.sameRound?1:6)&&runtime.lifeStatus!=='dead')runtime=applyCharacterRuntimeAction(runtime,{type:'heal',amount:5});
      const regenerationHealing=runtime.currentHp-regenerationHp;
      if (!selection.sameRound) { advanceBardTime(combat, 6); runtime = advanceWildShapeLife(runtime, 6); }
      const beforeHeroism = reconcileSpellTempHp(combat, runtime);
      runtime = startHeroismTurn(combat, beforeHeroism);
      combat.classState.ownTurn = true;
      combat.classState.turn += 1;
      combat.classState.usedThisTurn = [];
      combat.classState.attackedThisTurn = false;
      startSelfConfusionTurn(combat);
      combat.classState.reactionUsed = false;
      if (combat.classState.artificer.arcaneArmor.guardian) combat.classState.artificer.arcaneArmor.guardian.reactionSpent = false;
      combat.classState.effects.reckless = false;
      delete combat.classState.effects.recklessAttackEnded;
      combat.classState.monk.bonusUsed = false;
      combat.classState.monk.dodge = false;
      combat.classState.monk.emptyBodyRounds = Math.max(0, combat.classState.monk.emptyBodyRounds - 1);
      const rage = combat.classState.effects.rage;
      if (rage && --rage.roundsLeft <= 0) combat.classState.effects.rage = null;
      summary = '你的回合开始：重置回合内能力，结束鲁莽／闪避，并推进持续效果';
      summaryEn = 'Your turn starts: per-turn abilities reset, Reckless Attack and Dodge expire, and durations advance';
      if(regenerationHealing>0){summary+=`；浪涌恢复${regenerationHealing}生命`;summaryEn+=`; surge restored ${regenerationHealing} HP`;}
      if (runtime !== beforeHeroism) { summary += `；英雄气概给予 ${runtime.tempHp} 点临时生命`; summaryEn += `; Heroism granted ${runtime.tempHp} temporary hit points`; }
      break;
    }
  }
  syncInitiativeResults(combat);
  if (key === 'next-turn') resetCustomAttackCosts(combat, false);
  if (key === 'start-own-turn') { resetCustomAttackCosts(combat, true); initiativeTurnBoundary(combat, true); spellFaithfulHoundTurnStart(combat); }
  if (key === 'next-turn' && originalOwnTurn) {
    const wasSurprised = isSurprised(combat);
    initiativeTurnBoundary(combat, false);
    if (wasSurprised && !isSurprised(combat)) {summary += '；首回合结束，突袭限制解除'; summaryEn += '; first turn ended: surprise restrictions lifted';}
  }
  if (feralEscape && isSurprised(combat)) {initiativeTurnBoundary(combat, false); summary += '；野性直觉：先进入狂暴，忽略本回合突袭限制'; summaryEn += '; Feral Instinct: entered Rage first and bypassed surprise';}
  syncDruidRuntime(combat, runtime);
  const wasTransformed = !!runtime.wildShape;
  runtime = reconcileDruidLife(character, combat, runtime);
  if(current.polymorph||runtime.polymorph)character={...projectDruidCharacter({...inventorySource,combat_state_json:JSON.stringify(combat),life_status:runtime.lifeStatus},rules?.equipment),current_hp:runtime.currentHp,life_status:runtime.lifeStatus};
  if (key === 'start-own-turn') druidSpecialTurnStart(combat);
  if (key === 'start-own-turn') druidTraitTurnStart(combat);
  if (wasTransformed && !runtime.wildShape) { summary += `；失去意识，恢复原形，生命 ${runtime.currentHp}`; summaryEn += `; unconscious: reverted, HP ${runtime.currentHp}`; }
  if (key === 'start-own-turn' && current.wildShape && !runtime.wildShape) { summary += `；形态时限已到，恢复原形，生命 ${runtime.currentHp}`; summaryEn += `; form duration expired: reverted, HP ${runtime.currentHp}`; }
  combat.classState.sorcerer.createdSlots = runtime.createdSpellSlots ?? combat.classState.sorcerer.createdSlots;
  if (runtime.currentHp === 0) {
    combat.classState.effects.rage = null;
    setConcentration(combat, '');
    combat.classState.monk.dodge = false;
    combat.classState.monk.sequence = null;
    combat.classState.monk.missile = null;
  }
  applyConditionConsequences({ ...character, current_hp: runtime.currentHp, life_status: runtime.lifeStatus }, combat);
  reconcileInfusions({...inventorySource, life_status: runtime.lifeStatus}, combat);
  reconcileWizardRitualOwnership({...originalPolymorphCharacter(character), current_hp: runtime.currentHp, life_status: runtime.lifeStatus}, combat, rules);
  reconcileArtificerRitual({...originalPolymorphCharacter(character), current_hp: runtime.currentHp, life_status: runtime.lifeStatus}, combat, rules);
  if (profile?.category === 'bonus' && !combat.classState.usedThisTurn.includes(CLASS_BONUS_SPENT)) combat.classState.usedThisTurn.push(CLASS_BONUS_SPENT);
  runtime = reconcileDefensiveField({...inventorySource, life_status: runtime.lifeStatus}, combat, reconcileSpellTempHp(combat, runtime));
  syncDefensiveField(combat, runtime);
  const brief = (text: string) => text.length <= 500 ? text : `${text.slice(0, 499).replace(/[\uD800-\uDBFF]$/, '')}…`;
  combat.classState.events = [{ id: command.requestId, name: eventName, nameEn: eventNameEn,
    summary: brief(summary), summaryEn: brief(summaryEn), at: new Date().toISOString() }, ...combat.classState.events].slice(0, 20);
  combat.classState.requests = [...combat.classState.requests, command.requestId].slice(-64);
  return { runtime, combat: combatStateSchema.parse(combat), replay: false, inventoryConsumption, infusionSplit, armorEquip, unequipInventoryKeys: combat.classState.druid.droppedEquipment.filter(key => !previouslyDropped.has(key)) };
}
