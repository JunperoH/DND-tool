import { Router } from 'express';
import { symbolEffects } from '../shared/spell-symbol.js';
import { glyphPreparedOptions } from '../shared/spell-glyph-options.js';
import { kiSaveDC } from '../shared/stunning-strike.js';
import { loadCharacterRecord } from './character-store.js';
import { getCharactersDb, getDnd5eDb, queryAll, queryOne } from './db.js';
import { withCharacterDerivation } from './character-derivation.js';
import { desktopWizardOptions, desktopWizardReview, newWizard, prepareDesktopBuild, restoreDesktopWizard, ruleRace, wizardCatalogue, wizardEquipmentCatalogue } from './desktop-wizard.js';
import { loadAbilityScoreHistory, readAbilityScoreHistory } from '../src/lib/ability-score-history.js';
import type { FeatSummary } from '../src/lib/api.js';
import { buildCombatActions, canUseCombatAction, resolvePreset, rollAction, sorceryPointUseGroups, type CombatAction } from '../src/lib/combat-presets.js';
import { combatActionSummary } from '../src/lib/combat-action-summary.js';
import { recommendCombatActions } from '../src/lib/combat-recommendations.js';
import { combatSlotAvailability, combatSlotLabel, combatSlots, combatSpellCasts, combatSpellMethods } from '../src/lib/combat-costs.js';
import { combatTimelineEntries } from '../src/lib/combat-timeline.js';
import { quickSpellOptions, tableSpellTargets } from '../src/lib/quick-spell.js';
import { classCombatProfiles } from '../shared/class-combat.js';
import { ALLIED_HEALING } from '../shared/allied-healing.js';
import { EMPOWERED_HEALING, ownsEmpoweredHealing } from '../shared/spell-healing.js';
import { readCombatState } from '../shared/combat.js';
import { castingSources } from '../shared/spell-source.js';
import { availableSorceryPoints, knownCastMetamagic, castMetamagicProfiles } from '../shared/spell-metamagic.js';
import { profileSpellcastingStatistics, spellSavingThrow } from '../shared/spell-save-rules.js';
import { classLevel, combatAbilityModifier, combatProficiency, hasCombatFeature, isRaging, parseCombatJson } from '../shared/combat-character.js';
import { activeConditions, cannotAct, curableSelfEffects, effectiveSelfEffects, permanentImmunities, restorativeEffects } from '../shared/conditions.js';
import { conditionLabels } from '../shared/effect-state.js';
import { artificerFocusOptions, artificerMaterialRequirement } from '../shared/artificer-focus.js';
import { blessingAmount } from '../shared/warlock-blessing.js';
import { castTempHpKinds } from '../shared/temp-hp-state.js';
import { twinEligibility } from '../shared/spell-twin-choice.js';
import { TRANSMUTABLE_TYPES } from '../shared/spell-transmutation-state.js';
import { transmutableDamageTypes } from '../shared/spell-transmutation.js';
import { inventoryItemKey, inventoryItemLabel } from '../shared/inventory-identity.js';
import { wizardRitualIssue, wizardRitualSpell, ritualCastingSeconds } from '../shared/wizard-rituals.js';
import { artificerRitualIssue, artificerRitualSpell, requireArtificerRitual } from '../shared/artificer-rituals.js';
import { RITUAL_MATERIALS } from '../shared/ritual-materials.js';
import { SORCERY_POINTS, UNEARTHLY_RECOVERY, sorceryBonusUsed } from '../shared/sorcerer-combat.js';
import { abilityCheckPlan, cannotMakeCheck, checkSkillInfo, hasMagicalGuidance, rollAbilityCheckSchema } from '../shared/ability-checks.js';
import { availableMetamagicPoints } from '../shared/metamagic-points.js';
import { arcaneArmor, arcaneArmorOptions, arcaneArmorTools } from '../shared/arcane-armor.js';
import { defensiveFieldBonusUsed, defensiveFieldLimit } from '../shared/defensive-field.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { isSignatureSpell, isWizardPrepared, wizardBookSpell, wizardPreparationReview } from '../shared/wizard-spells.js';
import { artificerAlwaysPrepared, artificerPreparationReview, artificerPreparedList, artificerSpellLevel } from '../shared/artificer-preparation.js';
import { readSpellList } from './routes/spells.js';
import { desktopArtificerCantrips } from './desktop-artificer-cantrips.js';
import { desktopInfusions, desktopMindSharpener } from './desktop-infusions.js';
import { desktopInventory } from './desktop-inventory.js';
import { desktopFeatureRules, desktopSpellbook } from './desktop-feature-rules.js';
import { desktopRest } from './desktop-rest.js';
import { desktopAbilityChecks, desktopCheckContext, desktopToolChecks } from './desktop-tool-checks.js';
import { desktopSavingThrows } from './desktop-saving-throws.js';
import type { WizardSnapshot } from '../src/lib/wizard-snapshot.js';

import { desktopAttackTargets, desktopSpellSettlement } from './desktop-spell-settlement.js';
import { completeTabletopFormResults } from '../shared/druid-combat.js';
import { desktopWeaponRanger } from './desktop-spell-ranger.js';
import { desktopSorcererLearning } from './desktop-sorcerer-learning.js';
import { desktopDruid } from './desktop-druid.js';
import { desktopNaturalDamage, desktopNaturalDamageInput } from './desktop-druid-natural.js';
import { desktopMovement, desktopSpeedEffects } from './desktop-movement.js';
import { prepareDimensionDoorCompanion } from '../shared/dimension-door-companion.js';
import { hasStrengthGrave } from '../shared/strength-grave.js';
import { hasSurge, lowestSurgeSlots } from '../shared/wild-surge.js';
import { spellPoolName } from '../shared/spell-slots.js';
import { aerialLandingRecord, controllingAerial } from '../shared/surge-aerial-state.js';
import { currentInitiative, initiativePlan, isSurprised } from '../shared/initiative.js';
import { selfConfusionActive, selfConfusionMovementIssue, selfConfusionTurnIssue } from '../shared/self-confusion.js';
import { currentPolymorphSave, pendingPolymorphSave } from '../shared/surge-polymorph-save.js';
import { projectDruidCharacter } from '../shared/druid-view.js';
import { manualActionCharacter } from '../shared/manual-combat.js';
import { hasEvasion } from '../shared/incoming-damage.js';
import { concentrationMode, concentrationRerollIssue, pendingConcentrationCheck } from '../shared/concentration-checks.js';
import { geniusIssue, geniusLimit, ownsGenius } from '../shared/artificer-genius.js';
import { currentAbilityCheckResult } from '../shared/ability-check-state.js';
import { FAVORED_BY_GODS_RESOURCE, favoredSaveSource, ownsFavoredByGods } from '../shared/sorcerer-favored.js';
import { favoredWeaponSource } from '../shared/sorcerer-favored-weapon.js';
import { returnedMissileWeapon } from '../shared/defensive-combat.js';
import { CharacterRuntimeError } from '../shared/character-runtime.js';
import type { CombatWeapon } from '../shared/weapon-combat.js';
import { ownsSorcererOriginFeature } from '../shared/sorcerer-origin.js';
import { TEMPESTUOUS_MAGIC, tempestuousIssue } from '../shared/tempestuous-magic.js';
import { HEART_STORM } from '../shared/heart-storm.js';
import { hasShadowDarkness, shadowVisions } from '../shared/shadow-magic.js';
import { psionicMaterialRequirement } from '../shared/psionic-sorcery.js';
import { RESTORE_BALANCE } from '../shared/restore-balance.js';
import { completeTabletopSpellResults } from '../shared/spell-saves.js';
import { dragonFlightSpeed, divineFlightSpeed } from '../shared/sorcerer-movement.js';
import { surgeFlightSpeed } from '../shared/surge-flight.js';
import { windSoulFlight } from '../shared/wind-soul.js';
import { armorEffects, armorSpellIssue } from '../shared/armor-rules.js';
import { hasTides, tidesReady } from '../shared/tides-chaos.js';
import { activeTrance, hasTrance, tranceMinimum } from '../shared/trance-order-state.js';
import { guardianDC, guardianIssue, guardianLimit } from '../shared/perfected-guardian.js';
import { glimmerExternalMode } from '../shared/infiltrator-glimmer.js';
import { incomingAttackContext } from '../shared/incoming-attack-state.js';
import { incomingAttackMode } from '../shared/incoming-attacks.js';
import { pendingReincarnation } from '../shared/reincarnation.js';
import { manualBardTableTurnAvailable, manualSurgeOwnEndAvailable } from '../shared/manual-effects.js';
import { speechAvailable, speechMiles } from '../shared/telepathic-speech.js';
import { actionSourceAvailable, availableSurgeActions, isSurgeAttack } from '../shared/surge-actions.js';
import { ownsTinkering, tinkeringCapacity, tinkeringDescription, tinkeringObjectAccessible, tinkeringReplacementIds, tinkeringTools } from '../shared/magical-tinkering.js';
import { formEquipmentMode } from '../shared/druid-equipment-state.js';
import { sameBootsPlane, wornWindingBoots } from '../shared/winding-path.js';
import { channelLeft, DOMAIN_FEATURES, currentAttack, attackNatural, guidedStrikeAttackId } from '../shared/cleric-domain-effects.js';
import { destroyUndeadCR } from '../shared/cleric-combat.js';
import { availableDivineStrikes, divineStrikeDice, divineStrikeReady } from '../shared/cleric-weapons.js';
import { automaticSpellDamage } from '../shared/spell-damage-source.js';
import { attackProfile, hasTrackedAttackAction, isAttackFeature } from '../shared/attack-actions.js';
import { UNARMED_STRIKE, unarmedStrike } from '../shared/martial-arts.js';
import { bardDie } from '../shared/bard-combat.js';
import { bardSaveDC, bardSocialCheckBonus, speechTargetLimit } from '../shared/bard-social.js';
import { glamourSaveDisadvantage, glamourTempHp } from '../shared/bard-glamour.js';
import { MAJESTY_FOCUS } from '../shared/glamour-state.js';
import { FAVORED_FOE } from '../shared/ranger-feature-choice.js';
import { reactionSpellIssue, spellTimingError } from '../shared/spell-timing.js';
import { BLADE_FLOURISH, MASTER_FLOURISH, PSYCHIC_BLADES, bardCombatStats, psychicDice } from '../shared/bard-weapons.js';
import { creationLimits, dancingAttackBonus, MOTE } from '../shared/bard-creation.js';
import { dancingCannotMove, dancingIncapacitated } from '../shared/creation-state.js';
import { hasteActionAvailable } from '../shared/haste.js';
import { hasteLethargy } from '../shared/haste-state.js';
import { creatureSizeNames, creatureSizes, effectiveCreatureSize, maneuverSizeAllowed } from '../shared/creature-size.js';
import { isSequenceWeaponAttack } from '../shared/weapon-combat.js';
import { activeUmbral, UMBRAL_RESISTANCES } from '../shared/shadow-transform.js';
import { polymorphFormFor } from '../shared/polymorph-view-state.js';
import { hasPsychicDefenses } from '../shared/psychic-defenses.js';
import type { ComputedCharacterSnapshot } from '../shared/computed-character.js';
import { levitateMovementActive, levitatePassageCost } from '../shared/levitate-movement.js';
import { currentMovement } from '../shared/movement-budget.js';
import { activeSurgeFog } from '../shared/surge-visibility.js';
import { surgeSightAvailable } from '../shared/surge-sight.js';
import { requiresVisibleSpellTargets } from '../shared/spell-visible-targets.js';
import { fleshActive, fleshSpeed } from '../shared/revelation-flesh.js';
import { cavalcadeSelfSpells } from '../shared/cavalcade-spells.js';
import { CLOCKWORK_CAVALCADE } from '../shared/clockwork-cavalcade.js';
import { hasHound } from '../shared/hounds.js';
import { houndConditions, houndsAffectingTarget } from '../shared/hound-state.js';

export const desktopRouter = Router();

desktopRouter.get('/combat/:id/dimension-door', async (req, res) => {
  const db = getCharactersDb();
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: '角色编号无效' }); return; }
  const character = await withCharacterDerivation(loadCharacterRecord(db, id));
  if (!character) { res.status(404).json({ error: '找不到角色' }); return; }
  const combat = readCombatState(character.combat_state_json);
  const selfPlane = combat.classState.sorcerer.surge?.planarPosition?.plane;
  const name = character.name.trim().toLowerCase();
  const candidates = queryAll(db, 'SELECT id, name, revision, combat_state_json FROM characters WHERE id <> ?', [id]).flatMap(row => {
    const caster = { id: Number(row.id), revision: Number(row.revision), name: String(row.name), combat_state_json: row.combat_state_json as string | null };
    return readCombatState(caster.combat_state_json).classState.spellCasts.flatMap(cast => {
      const travel = cast.dimensionDoor;
      if (!travel?.companionPending || travel.casterCharacterId !== caster.id || travel.companion?.name.trim().toLowerCase() !== name) return [];
      const plane = travel.plane ?? travel.destinationPlane ?? selfPlane;
      let issue: string | undefined;
      try {
        prepareDimensionDoorCompanion(character, combat, caster, {
          ability: 'dimension-door-companion', casterId: caster.id, casterRevision: caster.revision, castId: cast.id,
          plane: plane ?? 'Material', confirmed: true,
        });
      } catch (error) { issue = error instanceof Error ? error.message : String(error); }
      return [{ casterId: caster.id, casterName: caster.name, casterRevision: caster.revision, castId: cast.id,
        at: cast.at, to: travel.to, failed: travel.failed, forceDamage: travel.forceDamage, plane, issue }];
    });
  }).sort((a, b) => b.at.localeCompare(a.at));
  res.json({revision: character.revision, candidates});
});

desktopRouter.get('/combat/:id/bend-luck-targets', (req, res) => {
  const db = getCharactersDb();
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({error: '角色编号无效'}); return; }
  if (!loadCharacterRecord(db, id, false)) { res.status(404).json({error: '找不到角色'}); return; }
  const candidates = queryAll(db, 'SELECT id, name, revision, combat_state_json FROM characters WHERE id <> ? ORDER BY name, id', [id]).flatMap(row => {
    const combat = readCombatState(row.combat_state_json as string | null);
    const pending = pendingPolymorphSave(combat), roll = pending && currentPolymorphSave(combat);
    if (!pending || !roll || (roll.externalSaveAdjustments?.length ?? 0) >= 40 || roll.rows.length >= 40) return [];
    return [{characterId: Number(row.id), name: String(row.name), revision: Number(row.revision),
      castId: pending.cast.id, rollId: roll.id, total: roll.total, dc: pending.dc}];
  });
  res.json({candidates});
});

desktopRouter.get('/wizard', (_req, res) => {
  res.json({ draft: newWizard(), catalogue: wizardCatalogue() });
});
desktopRouter.get('/wizard/equipment', (_req, res) => {
  res.json(wizardEquipmentCatalogue());
});
desktopRouter.get('/wizard/:id', async (req, res) => {
  try { res.json({ ...await restoreDesktopWizard(Number(req.params.id)), catalogue: wizardCatalogue() }); }
  catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : String(error) }); }
});
desktopRouter.post('/wizard/options', async (req, res) => {
  const existing = req.query.id == null ? undefined : loadCharacterRecord(getCharactersDb(), Number(req.query.id));
  if (req.query.id != null && !existing) { res.status(404).json({ error: '找不到角色' }); return; }
  const draft = req.body as WizardSnapshot;
  const options = desktopWizardOptions(draft, existing);
  if (req.query.review === '1') {
    res.json({...options, review: await desktopWizardReview(draft, options, existing)});
  } else {
    res.json(options);
  }
});
desktopRouter.post('/wizard/payload', async (req, res) => {
  try { res.json(await prepareDesktopBuild(req.body.draft as WizardSnapshot, req.body.id ?? undefined, req.body.language === 'en' ? 'en' : 'zh')); }
  catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : String(error) }); }
});

desktopRouter.get('/inventory/:id', async (req, res) => {
  const character = await withCharacterDerivation(loadCharacterRecord(getCharactersDb(), Number(req.params.id)));
  if (!character) { res.status(404).json({error: '找不到角色'}); return; }
  res.json(desktopInventory(character));
});

desktopRouter.get('/features/:id', (req, res) => {
  const character = loadCharacterRecord(getCharactersDb(), Number(req.params.id));
  if (!character) { res.status(404).json({error: '找不到角色'}); return; }
  res.json(desktopFeatureRules(character));
});

desktopRouter.get('/profile/:id/ability-history', async (req, res) => {
  const character = loadCharacterRecord(getCharactersDb(), Number(req.params.id));
  if (!character) { res.status(404).json({error: '找不到角色'}); return; }
  const db = getDnd5eDb();
  const build = readAbilityScoreHistory(character);
  const history = await loadAbilityScoreHistory(character, build, {
    race: async id => ruleRace(id),
    feat: async id => queryOne(db, 'SELECT * FROM feats WHERE id=?', [id]) as unknown as FeatSummary | null,
  });
  res.json({initial:build.initial, ...history});
});

export function desktopCombatView(original: CharacterRecord, tabletop = false) {
  const projected = projectDruidCharacter(original);
  const character = manualActionCharacter(projected);
  const combat = readCombatState(character.combat_state_json);
  if (tabletop) {
    completeTabletopSpellResults(combat);
    completeTabletopFormResults(combat);
  }
  const form = polymorphFormFor(projected) ? 'polymorph' : projected !== original && combat.classState.druid.shape ? 'wild-shape' : undefined;
  const activeSnapshot = projected.derived?.snapshot ?? parseCombatJson<Partial<ComputedCharacterSnapshot>>(projected.computed_snapshot_json, {});
  const traits = parseCombatJson<Partial<ComputedCharacterSnapshot>>(original.custom_traits_json, {});
  const profileProjection = {
    form,
    abilityScores: activeSnapshot.abilityScores,
    skillBonuses: activeSnapshot.skillBonuses,
    skillProficiencies: activeSnapshot.skillProficiencies,
    spellcasting: profileSpellcastingStatistics(projected, activeSnapshot),
    resistances: [...new Set([
      ...(hasPsychicDefenses(character) ? ['psychic'] : []),
      ...(activeSnapshot.resistances ?? traits.resistances ?? []),
      ...(activeUmbral(character, combat) ? UMBRAL_RESISTANCES : []),
    ])],
    visions: shadowVisions(character, activeSnapshot.visions ?? traits.visions ?? []),
    capabilities: original.derived?.snapshot.capabilities ?? traits.capabilities,
  };
  const combatStats = bardCombatStats(character, combat);
  const originFlight = fleshSpeed(character, combat, 'flight') ?? divineFlightSpeed(character, combat) ?? dragonFlightSpeed(character, combat) ?? windSoulFlight(character, combat);
  const surgeFlight = surgeFlightSpeed(character, combat);
  const flight = originFlight === null ? surgeFlight : surgeFlight === null ? originFlight : Math.max(originFlight, surgeFlight);
  const baseActions = buildCombatActions(character);
  const actions = [...combat.presets.map(preset => resolvePreset(preset, baseActions, character)), ...baseActions];
  const clericLevel = classLevel(character, 'cleric');
  const bardLevel = classLevel(character, 'bard');
  const dancing = combat.classState.bard.creation.dancing;
  const attackState = combat.classState.attacks;
  const attackPlan = attackProfile(character);
  const sequenceWeapons = actions.filter(action => action.weapon && !action.unavailable && !action.preset?.weaponOptions?.offhand);
  const equippedWeapons = character.inventory.filter(item => item.quantity > 0 && item.is_equipped).map(item => item.equipment_id);
  const wildActions = availableSurgeActions(combat);
  const formPending = combat.classState.druid.singleAttacks.some(row => row.turn === combat.classState.turn && !row.damageId) ||
    (combat.classState.druid.sequence?.turn === combat.classState.turn && combat.classState.druid.sequence.strikes.some(row => !row.damageId));
  const attackPrevented = cannotAct(character, combat) || isSurprised(combat) || !!selfConfusionTurnIssue(combat);
  const sorcerer = combat.classState.sorcerer;
  const effectiveConditions = new Map(effectiveSelfEffects(character, combat).map(effect => [effect.id, effect.conditions]));
  const missile = combat.classState.monk.missile;
  const returnedWeapons = missile ? (queryAll(getDnd5eDb(), `SELECT id, name_en, name_zh, category, subcategory,
    damage_dice, damage_type_id, properties_json FROM equipment WHERE category = 'weapon' AND damage_dice IS NOT NULL ORDER BY name_en`) as unknown as CombatWeapon[])
    .flatMap(weapon => {
      if (missile.weaponId && missile.weaponId !== weapon.id) return [];
      try { return [returnedMissileWeapon(weapon)]; }
      catch (error) {
        if (error instanceof CharacterRuntimeError) return [];
        throw error;
      }
    }) : [];
  const canEmpowerHealing = ownsEmpoweredHealing(character);
  const presence = sorcerer.presence?.aura;
  const sorcererBonusReady = combat.classState.ownTurn && !cannotAct(character, combat) && !isSurprised(combat) &&
    !selfConfusionTurnIssue(combat, 'bonus') && !sorceryBonusUsed(combat) && !hasteLethargy(combat) && !combat.classState.polymorph;
  const canMoveInForm = combat.classState.ownTurn && !cannotAct(character, combat) && !isSurprised(combat) &&
    !selfConfusionMovementIssue(combat) && !combat.classState.polymorph;
  const shadowActive = activeUmbral(character, combat);
  const shadowLevitate = shadowActive && levitateMovementActive(combat);
  const pliable = !combat.classState.polymorph && fleshActive(character, combat, 'pliable');
  const fleshLevitate = pliable && levitateMovementActive(combat);
  const {spent: movementSpent, dashes: movementDashes} = currentMovement(combat);
  const movementRemaining = (speed: number | null) => speed === null ? null : Math.max(0, speed * (1 + movementDashes.length) - movementSpent);
  const passage = (active: boolean, levitating: boolean, difficult: boolean) =>
    active && !isSurprised(combat) ? [false, ...(levitating ? [true] : [])].map(walking => {
      const {speed, cost} = levitatePassageCost(character, combat, 1, difficult, true, walking);
      return {walking, costPerFoot: cost, remaining: movementRemaining(speed)};
    }) : undefined;
  const sorcererActionSources = !attackPrevented && !hasteLethargy(combat) && !combat.classState.polymorph ? [
    ...(combat.classState.ownTurn ? [
      ...(['normal', 'surge'] as const).filter(source => actionSourceAvailable(combat, {source}))
        .map(source => ({id: source, source, name: source === 'normal' ? '本回合动作' : '动作如潮'})),
    ] : []),
    ...wildActions.map(row => ({id: row.sourceId, source: 'normal', name: '狂野浪涌 · 立即额外动作', wildActionId: row.sourceId})),
  ] : [];
  const encounter = currentInitiative(combat);
  const initiativeCheck = encounter && combat.classState.abilityChecks.find(row => row.id === encounter.checkId);
  const initiativeLatest = combat.classState.abilityChecks.find(row => row.nameEn === 'Initiative');
  const initiativeBase = {ability: 'roll-initiative', newCombat: true, surprised: false} as const;
  const initiative = initiativePlan(character, combat, initiativeBase);
  const initiativeModes = ['normal', 'advantage', 'disadvantage', 'both'] as const;
  const glimmerTrance = !!activeTrance(character, combat);
  const inspiration = parseCombatJson<Record<string, {used: number; max: number}>>(character.feature_resources_json, {})['rule:bard:bardic-inspiration'];
  const priest = combat.classState.attacks.priest;
  const latestAttack = currentAttack(combat);
  const attack = clericLevel ? latestAttack : undefined;
  const tempest = hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['destructive-wrath']);
  const priestWeapons = clericLevel ? actions.filter(action => action.weapon && !action.unavailable &&
    !action.preset?.weaponOptions?.offhand && !action.preset?.weaponOptions?.flourish).map(action => ({
    id: action.id, name: action.name, weaponId: action.sourceId, presetId: action.preset?.id,
    options: action.preset?.weaponOptions, enabled: action.preset?.enabledParts, parts: action.parts,
  })) : [];
  if (clericLevel && !priestWeapons.some(row => row.weaponId === UNARMED_STRIKE && !row.presetId)) {
    priestWeapons.push({ id: `weapon:${UNARMED_STRIKE}`, name: unarmedStrike.name_zh ?? unarmedStrike.name_en,
      weaponId: UNARMED_STRIKE, presetId: undefined, options: undefined, enabled: undefined, parts: [] });
  }
  const wizardLevel = classLevel(character, 'wizard');
  const artificer = combat.classState.artificer.preparation;
  const artificerLevel = classLevel(character, 'artificer');
  const wizard = combat.classState.wizardSpells;
  const surge = combat.classState.sorcerer.surge;
  const conditions = activeConditions(character, combat);
  const snapshot = character.derived?.snapshot ?? parseCombatJson<{spellSlots?: number[]; pactSlots?: number}>(character.computed_snapshot_json, {});
  const restoreSlots = surge ? lowestSurgeSlots(character, {
    spellSlotsTotal: parseCombatJson<number[]>(character.spell_slots_total_json, snapshot.spellSlots ?? []),
    spellSlotsUsed: parseCombatJson<number[]>(character.spell_slots_used_json, []),
    createdSpellSlots: combat.classState.sorcerer.createdSlots,
    pactSlotsTotal: snapshot.pactSlots ?? 0,
    pactSlotsUsed: character.pact_slots_used,
  }).map(slot => ({...slot, label: spellPoolName(slot.pool, true)})) : [];
  const doorDefense = {
    bastion: combat.classState.sorcerer.bastion?.target === 'self' ? combat.classState.sorcerer.bastion : undefined,
    strengthGrave: hasStrengthGrave(character) && !combat.classState.sorcerer.grave?.used,
  };
  const relentless = isRaging(character, combat) && hasCombatFeature(character, 'barbarian', 11, 'relentless-rage');
  const pendingCheck = pendingConcentrationCheck(combat);
  const concentrationCheck = pendingCheck ?? combat.classState.concentrationChecks.at(-1);
  const polymorphSave = currentPolymorphSave(combat);
  const resources = parseCombatJson<Record<string, {used: number; max: number}>>(character.feature_resources_json, {});
  const favor = resources[FAVORED_BY_GODS_RESOURCE];
  const hasFavorUse = ownsFavoredByGods(character) && !!favor && favor.used < favor.max;
  const itemOption = (item: CharacterRecord['inventory'][number]) => ({itemKey: inventoryItemKey(item),
    name: inventoryItemLabel(character.inventory, inventoryItemKey(item), true)});
  const tinkered = combat.classState.artificer.tinkering.objects;
  const accessible = ownsTinkering(character) ? character.inventory.filter(item => item.quantity > 0 &&
    tinkeringObjectAccessible(combat, inventoryItemKey(item))) : [];
  const windingPath = combat.classState.artificer.infusions.windingPath;
  const bootsPlane = surge?.planarPosition?.plane;
  const describeSlot = (slot: ReturnType<typeof combatSlots>[number]) => ({
    ...slot, label: combatSlotLabel(slot, true), availability: combatSlotAvailability(slot, true),
    labelEn: combatSlotLabel(slot, false), availabilityEn: combatSlotAvailability(slot, false),
  });
  const knowsTempestuous = ownsSorcererOriginFeature(character, 'storm-sorcery', 1, TEMPESTUOUS_MAGIC);
  const knowsHeartStorm = ownsSorcererOriginFeature(character, 'storm-sorcery', 6, HEART_STORM);
  const eyesOfDark = sorcerer.shadowDarkness;
  const activeShadowDarkness = eyesOfDark && eyesOfDark.castId === combat.concentrationCastId &&
    combat.concentration === 'darkness' && eyesOfDark.remainingSeconds > 0 ? eyesOfDark : undefined;
  const lastDarkness = combat.classState.spellCasts.find(cast => cast.spellId === 'darkness');
  const ritualPlans = [...new Set(character.spells.map(spell => spell.spell_id))].flatMap(spellId =>
    (['wizard', 'artificer'] as const).flatMap(source => {
      const wizard = source === 'wizard';
      const known = wizard ? wizardRitualSpell(character, spellId) : artificerRitualSpell(character, combat, spellId);
      if (!known) return [];
      return [{source, spellId, name: known.name_zh, nameEn: known.name_en,
        seconds: ritualCastingSeconds(known.casting_time ?? ''),
        issue: wizard ? wizardRitualIssue(character, combat, spellId) : artificerRitualIssue(character, combat, spellId),
        materials: wizard ? RITUAL_MATERIALS[spellId] : artificerMaterialRequirement({material: known.material ?? null})}];
    }));
  const summarize = (action: CombatAction) => ({
    zh: combatActionSummary(action, character, true),
    en: combatActionSummary(action, character, false),
  });
  const suggestedActions = [...new Set([
    ...actions.filter(action => combat.favorites.includes(action.id)).map(action => action.id),
    ...recommendCombatActions(actions, character).map(action => action.id),
  ])].slice(0, 8);
  const fog = activeSurgeFog(combat);
  const sightSourceId = surge?.seeInvisible && surgeSightAvailable(character, combat, surge.seeInvisible.sourceId)
    ? surge.seeInvisible.sourceId : undefined;
  const spells = actions.filter(action => action.spell).map(action => {
    const spell = action.spell!;
    const sources = castingSources(character, spell);
    const materialRequirement = artificerMaterialRequirement({ material: spell.material ?? null });
    const quick = quickSpellOptions(character, action, combat);
    const save = spellSavingThrow(spell);
    const visibleTarget = requiresVisibleSpellTargets(spell);
    return {
      ...action, spellId: spell.spell_id, sources,
      summary: summarize(action), defaultSlotId: quick?.defaultSlot?.id,
      quickSlotIds: quick?.slots.map(slot => slot.id) ?? null,
      reactionIssue: reactionSpellIssue(combat, spell.casting_time ?? '') ?? undefined,
      slots: spell.level ? combatSpellMethods(character, spell.spell_id, spell.level, combat).map(slot => ({
        ...describeSlot(slot), twinIssue: twinEligibility(spell, slot.level, character.level),
      })) : [],
      save,
      targetVisibility: {
        visibleTarget, fogRequired: visibleTarget && fog.length > 0,
        surgeSave: Boolean(save && (surge?.nextSave?.seconds ?? 0) > 0),
      },
      twinIssue: twinEligibility(spell, spell.level ?? 0, character.level),
      materialRequirement,
      psionicMaterial: psionicMaterialRequirement(spell),
      tempestuous: knowsTempestuous && (spell.level ?? 0) > 0 ? {
        issue: tempestuousIssue(character, combat, spell.level!, spell.casting_time ?? ''),
      } : undefined,
      heartStormBase: knowsHeartStorm && (spell.level ?? 0) > 0 ? Math.floor(classLevel(character, 'sorcerer') / 2) : undefined,
      transmutableDamageTypes: transmutableDamageTypes(spell),
      symbolEffects: spell.spell_id === 'symbol' ? symbolEffects : undefined,
      glyphOptions: spell.spell_id === 'glyph-of-warding' ? glyphPreparedOptions(character, combat).map(option => ({
        ...option, slots: combatSlots(character, option.level, combat).map(describeSlot),
      })) : undefined,
      rituals: ritualPlans.filter(plan => plan.spellId === spell.spell_id),
      tempHpKind: castTempHpKinds[spell.spell_id],
      defaultTargets: tableSpellTargets(character, spell, true),
      defaultTargetsEn: tableSpellTargets(character, spell, false),
    };
  });
  const casts = combatSpellCasts(combat);
  const armor = armorEffects(character);
  return {
    attackTargets: desktopAttackTargets(combat),
    actions: actions.filter(action => !action.spell).map(action => ({
      ...action, classId: action.classAbility ? classCombatProfiles[action.classAbility].classId : undefined,
      summary: summarize(action), usable: canUseCombatAction(action, character),
      attackFeature: isAttackFeature(action.sourceId),
    })), spells,
    presets: combat.presets, favorites: combat.favorites, suggestedActions,
    resources: combatSlots(character, 1, combat).map(describeSlot),
    sorceryPointUses: Object.fromEntries(Object.entries(sorceryPointUseGroups(character, baseActions))
      .map(([group, choices]) => [group, choices.map(action => action.id)])),
    spellbook: desktopSpellbook(original),
    rest: desktopRest(original),
    vitals: {
      hp: character.current_hp, maxHp: character.max_hp, tempHp: character.temp_hp, life: character.life_status,
      armorClass: combatStats.armorClass, speed: combatStats.speed,
      initiative: character.derived?.snapshot.initiative ?? parseCombatJson<{initiative?: number}>(character.computed_snapshot_json, {}).initiative,
      fly: flight, swim: fleshSpeed(character, combat, 'swim'),
    },
    profileProjection,
    armorNotice: {
      spellIssue: armorSpellIssue(character, true),
      spellIssueEn: armorSpellIssue(character),
      stealth: armor.stealth.map(({name, nameEn}) => ({name, nameEn})),
    },
    movement: desktopMovement(character, combat),
    speedEffects: desktopSpeedEffects(character, combat),
    selfEffects: {
      labels: conditionLabels, active: [...conditions], immunities: permanentImmunities(character),
      canAdd: combat.selfEffects.length < 40,
      records: combat.selfEffects.map(effect => {
        const applied = effectiveConditions.get(effect.id);
        return {...effect, effective: applied ?? [], suppressed: !applied || (effect.conditions.length > 0 && !applied.length)};
      }),
      last: combat.classState.events.find(event => ['Self effect', 'End self effect', 'Alcohol intoxication immunity', 'Condition immunity'].includes(event.nameEn)),
    },
    initiative: {
      canRoll: !cannotMakeCheck(character, combat),
      bonus: initiative.bonus, floor: initiative.floor, tides: initiative.tides,
      helm: initiative.helm && {id: initiative.helm.id, name: initiative.helm.name, protects: initiative.protects},
      modes: initiativeModes.map(id => ({
        id, normally: initiativePlan(character, combat, {...initiativeBase, otherMode: id}).mode,
        visibleFear: initiativePlan(character, combat, {...initiativeBase, otherMode: id, fearSourceVisible: true}).mode,
      })),
      encounter,
      latest: initiativeLatest && {
        id: initiativeLatest.id, result: currentAbilityCheckResult(initiativeLatest),
        bonus: initiativeLatest.bonus, floor: initiativeLatest.floor,
      },
      genius: initiativeCheck?.geniusOpen && !initiativeCheck.genius && ownsGenius(character) ? {
        checkId: initiativeCheck.id, resultId: currentAbilityCheckResult(initiativeCheck).id,
        bonus: combatAbilityModifier(character, 'int'), usable: !isSurprised(combat) && !geniusIssue(character, combat),
      } : undefined,
    },
    deathSaves: character.life_status !== 'alive' ? {
      successes: character.death_save_successes, failures: character.death_save_failures,
      record: combat.classState.sorcerer.deathSave,
      blockedByReincarnation: !!(surge?.reincarnation && pendingReincarnation(surge.reincarnation)),
      enhanced: ownsFavoredByGods(character) || hasTrance(character) || hasTides(character),
      favored: hasFavorUse,
      diamondSoul: hasCombatFeature(character, 'monk', 14, 'diamond-soul')
        ? Math.max(0, (resources['rule:monk:ki']?.max ?? 0) - (resources['rule:monk:ki']?.used ?? 0)) : 0,
      tides: hasTides(character) && !combat.classState.sorcerer.tides?.used,
      armed: tidesReady(character, combat, 'save'), minimum: tranceMinimum(character, combat),
    } : undefined,
    damageOptions: {
      ...doorDefense, relentless, evasion: hasEvasion(character), shape: !!combat.classState.druid.shape,
      uncannyDodge: !combat.classState.reactionUsed && hasCombatFeature(character, 'rogue', 5, 'uncanny-dodge') && !cannotAct(character, combat),
      latest: combat.classState.events.find(event => ['Damage received', 'Deflect Missiles', 'Slow Fall',
        'Evasion', 'Uncanny Dodge', 'Relentless Rage'].includes(event.nameEn)),
    },
    metamagic: knownCastMetamagic(character).map(id => ({ id, ...castMetamagicProfiles[id] })),
    spellCasting: {
      saveDisadvantageTargets: [...new Set([
        ...(sorcerer.hounds ?? []).map(hound => hound.target).filter(target => houndsAffectingTarget(combat, target).length > 0),
        ...combat.classState.bard.glamour.vulnerable.map(effect => effect.target).filter(target => glamourSaveDisadvantage(combat, target)),
      ])],
      doorDefense,
      targetVisibility: {
        observerId: character.id, revision: character.revision, fog, sightSourceId,
        canSee: !conditions.has('blinded') && !conditions.has('unconscious'),
      },
      focus: artificerFocusOptions(character, combat),
      inventory: character.inventory.flatMap((item, index) => item.quantity > 0 ? [{
        itemKey: inventoryItemKey(item, index), name: inventoryItemLabel(character.inventory, inventoryItemKey(item, index), true),
        nameEn: inventoryItemLabel(character.inventory, inventoryItemKey(item, index), false), quantity: item.quantity,
        retained: formEquipmentMode(combat.classState.druid, inventoryItemKey(item, index)) === 'retained',
      }] : []),
      transmutableTypes: TRANSMUTABLE_TYPES,
      sorceryPoints: availableMetamagicPoints(character),
      baseSorceryPoints: availableSorceryPoints(character),
      actionSources: {
        normal: combat.classState.ownTurn && !combat.classState.attacks.normalUsed,
        fighter: combat.classState.ownTurn && combat.classState.attacks.surgeAvailable,
        wild: availableSurgeActions(combat),
        bonusCasting: (surge?.bonusCasting?.seconds ?? 0) > 0,
      },
      carefulLimit: Math.max(1, combatAbilityModifier(character, 'cha')),
      charmed: conditions.has('charmed'),
      hasPlanarPosition: !!combat.classState.sorcerer.surge?.planarPosition,
    },
    classActions: {
      weapons: character.derived?.snapshot.weaponAttacks ?? [],
      weaponHitFeatures: {
        sneak: hasCombatFeature(character, 'rogue', 1, 'sneak-attack') ? {
          dice: Math.ceil(classLevel(character, 'rogue') / 2), used: combat.classState.usedThisTurn.includes('sneak-attack'),
        } : undefined,
        smite: hasCombatFeature(character, 'paladin', 2, 'divine-smite'),
        stunning: hasCombatFeature(character, 'monk', 5, 'stunning-strike') ? {
          dc: kiSaveDC(character), remaining: Math.max(0, (resources['rule:monk:ki']?.max ?? 0) - (resources['rule:monk:ki']?.used ?? 0)),
        } : undefined,
      },
      attackActions: {
        state: attackState, profile: attackPlan,
        weapons: sequenceWeapons.map(row => ({...row, equipped: equippedWeapons.includes(row.sourceId)})),
        pactWeapons: sequenceWeapons.filter(row => !row.preset && character.inventory.some(item => item.equipment_id === row.sourceId && item.quantity > 0))
          .map(row => ({id: row.sourceId, name: row.name})),
        standaloneAttackIds: combat.history.filter(row => row.kind === 'attack' && !row.adjustmentOf && !isSequenceWeaponAttack(combat, row)).map(row => row.id),
        canStart: !attackPrevented && !combat.classState.polymorph && !hasteLethargy(combat) && !formPending && (combat.classState.ownTurn || wildActions.length > 0),
        formPending: !!formPending, polymorphed: !!combat.classState.polymorph,
        canContinue: !attackPrevented && (combat.classState.ownTurn || isSurgeAttack(combat, attackState.action?.id)),
        magicReady: !attackPrevented && combat.classState.ownTurn && !combat.classState.monk.bonusUsed && !combat.classState.spellTiming.bonus &&
          !(combat.turnMode === 'tracked' && combat.classState.twoWeapon) && (!attackState.bonusUsed || !!attackState.magic?.strike.attackId),
        actionSources: [
          ...(combat.classState.ownTurn ? [
            ...(!attackState.normalUsed ? [{id: 'normal', source: 'normal', name: '本回合动作'}] : []),
            ...(attackState.surgeAvailable ? [{id: 'surge', source: 'surge', name: '动作如潮'}] : []),
            ...(hasteActionAvailable(combat) ? [{id: 'haste', source: 'haste', name: '加速术额外动作 · 仅一击'}] : []),
            {id: 'other', source: 'other', name: '其他额外动作'},
          ] : []),
          ...wildActions.map(row => ({id: row.sourceId, source: 'other', name: '狂野浪涌 · 立即额外动作', wildActionId: row.sourceId, reason: 'Wild Magic Surge'})),
        ],
        cantrips: attackPlan.cantrip ? spells.filter(row => !row.unavailable && row.spell?.level === 0 && /^1 action$/i.test(row.spell.casting_time?.trim() ?? '')) : [],
        size: effectiveCreatureSize(character, combat), allowedSizes: creatureSizes.filter(size => maneuverSizeAllowed(character, size, combat) !== false)
          .map(id => ({id, name: creatureSizeNames[id]})),
      },
      curable: curableSelfEffects(combat),
      restorative: {
        'stillness-of-mind': restorativeEffects(character, combat, 'stillness-of-mind'),
        'cleansing-touch': restorativeEffects(character, combat, 'cleansing-touch'),
      },
      cannotAct: cannotAct(character, combat), raging: isRaging(character, combat), blessingAmount: blessingAmount(character),
      turn: combat.classState.turn, ownTurn: combat.classState.ownTurn, reactionUsed: combat.classState.reactionUsed,
      bonusUsed: sorceryBonusUsed(combat),
      usedThisTurn: combat.classState.usedThisTurn, attackedThisTurn: combat.classState.attackedThisTurn,
      effects: combat.classState.effects, events: combat.classState.events.slice(0, 8),
      wizard: combat.classState.wizardSpells, wizardDay: combat.classState.wizard,
      wizardBook: character.spells.filter(spell => wizardBookSpell(character, spell.spell_id))
        .map(spell => ({...spell, prepared: isWizardPrepared(character, spell.spell_id, 'wizard', combat)})),
      monk: combat.classState.monk,
      returnedWeapons,
      sorcerer: {
        tides: sorcerer.tides,
        availablePoints: availableSorceryPoints(character),
        favoredByGods: ownsFavoredByGods(character) && character.life_status !== 'dead' ? {
          ready: hasFavorUse,
          attackId: latestAttack ? favoredWeaponSource(combat, latestAttack.id)?.id : undefined,
          saveIds: combat.history.filter(favoredSaveSource).map(record => record.id),
        } : undefined,
        alliedHealing: canEmpowerHealing || sorcerer.alliedHealing.some(record => !record.applied) ? {
          feature: EMPOWERED_HEALING,
          spells: canEmpowerHealing ? ALLIED_HEALING : undefined,
          ready: canEmpowerHealing && !cannotAct(character, combat) && (character.current_hp ?? 0) > 0 &&
            sorcerer.healingUsedTurn !== combat.classState.turn && availableSorceryPoints(character) > 0,
          records: sorcerer.alliedHealing.filter((record, index) => !record.applied || index < 3),
        } : undefined,
        affinityResistance: sorcerer.affinityResistance,
        bendLuck: {
          records: sorcerer.bendLuck,
          ready: !cannotAct(character, combat) && !isSurprised(combat) && !selfConfusionActive(combat) &&
            !combat.classState.reactionUsed && !conditions.has('blinded') && !combat.classState.polymorph,
          observerId: character.id, revision: character.revision,
          fog, sightSourceId,
        },
        actionSources: sorcererActionSources,
        cavalcade: sorcerer.cavalcade || ownsSorcererOriginFeature(character, 'clockwork-soul', 18, CLOCKWORK_CAVALCADE) ? {
          state: sorcerer.cavalcade, selfSpells: cavalcadeSelfSpells(combat),
          ready: ownsSorcererOriginFeature(character, 'clockwork-soul', 18, CLOCKWORK_CAVALCADE) &&
            !combat.classState.polymorph && sorcererActionSources.length > 0,
        } : undefined,
        hounds: sorcerer.hounds || hasHound(character) ? {
          records: sorcerer.hounds, conditions: houndConditions.options,
          ready: hasHound(character) && sorcererBonusReady,
          tempHp: Math.floor(classLevel(character, 'sorcerer') / 2),
        } : undefined,
        implosion: sorcerer.implosion,
        presence: sorcerer.presence ? {
          ...sorcerer.presence,
          active: !!presence && !presence.ended && presence.remaining > 0 && combat.concentrationCastId === presence.id,
          dc: 8 + combatProficiency(character) + combatAbilityModifier(character, 'cha'),
        } : {dc: 8 + combatProficiency(character) + combatAbilityModifier(character, 'cha')},
        flesh: {
          forms: sorcerer.flesh, pliable, bonusReady: sorcererBonusReady,
          flight: fleshSpeed(character, combat, 'flight'), swim: fleshSpeed(character, combat, 'swim'),
          sight: fleshActive(character, combat, 'sight'), blinded: conditions.has('blinded'),
          canEscape: pliable && canMoveInForm,
          canMove: pliable && canMoveInForm && !conditions.has('grappled') && !conditions.has('restrained'),
          levitating: fleshLevitate, passage: passage(pliable, fleshLevitate, false),
          escapes: pliable ? combat.selfEffects.flatMap(effect => effect.conditions.flatMap(condition => {
            if (condition !== 'grappled' && (condition !== 'restrained' || effect.fromSpell || effect.kind === 'spell')) return [];
            const freeCombat = {...combat, selfEffects: combat.selfEffects.map(row =>
              row === effect ? {...row, conditions: row.conditions.filter(value => value !== condition)} : row)};
            return [{id: effect.id, name: effect.name, condition, remaining: movementRemaining(bardCombatStats(character, freeCombat).speed)}];
          })) : [],
        },
        shadowTransform: {
          walk: sorcerer.shadowWalk, form: sorcerer.umbral, active: shadowActive,
          bonusReady: sorcererBonusReady,
          canMove: canMoveInForm && !conditions.has('grappled') && !conditions.has('restrained'),
          levitating: shadowLevitate,
          passage: passage(shadowActive, shadowLevitate, true),
        },
        stormFury: combat.classState.sorcerer.stormFury,
        trance: hasTrance(character) ? {
          state: combat.classState.sorcerer.trance,
          lastIncoming: combat.history.find(row => row.incomingAttack),
          canEnter: !attackPrevented && combat.classState.ownTurn && !sorceryBonusUsed(combat) && !hasteLethargy(combat),
        } : undefined,
        features: classLevel(character, 'sorcerer') ? {
          points: resources[SORCERY_POINTS], recovery: resources[UNEARTHLY_RECOVERY],
          dragonWings: combat.classState.sorcerer.dragonWings, wings: combat.classState.sorcerer.wings,
          dragonSpeed: dragonFlightSpeed(character, combat), divineSpeed: divineFlightSpeed(character, combat),
          armor: armor.worn.filter(item => item.kind !== 'shield').map(({key, name}) => ({key, name})),
          windSoul: combat.classState.sorcerer.windSoul, windSpeed: windSoulFlight(character, combat),
          windLimit: Math.max(0, 3 + combatAbilityModifier(character, 'cha')),
          stormGuide: combat.classState.sorcerer.stormGuide, bastion: combat.classState.sorcerer.bastion,
          canSee: !conditions.has('blinded') && !conditions.has('unconscious'),
          speech: combat.classState.sorcerer.speech, speechAvailable: speechAvailable(character, combat), speechMiles: speechMiles(character),
          balance: combat.classState.sorcerer.balance,
          balanceUses: Math.max(0, combatProficiency(character) - (combat.classState.sorcerer.balance?.used ?? 0)),
          normalAction: !combat.classState.attacks.normalUsed, fighterAction: combat.classState.attacks.surgeAvailable,
        } : undefined,
        surge: surge ? {
          ...surge, window: hasSurge(character) ? surge.window : undefined, casterName: character.name, restoreSlots,
          manual: combat.turnMode === 'manual',
          ownEndAvailable: manualSurgeOwnEndAvailable(combat),
          controllingAerial: controllingAerial(combat)?.cast.id, aerialLanding: aerialLandingRecord(combat)?.cast.id,
          canMove: combat.classState.ownTurn && !isSurprised(combat) && !selfConfusionMovementIssue(combat)
            && !(['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(condition => conditions.has(condition)),
          slowFall: hasCombatFeature(character, 'monk', 4, 'slow-fall') && !combat.classState.reactionUsed && !cannotAct(character, combat),
          polymorph: combat.classState.polymorph, polymorphSave,
          polymorphGenius: !!polymorphSave?.geniusSaveWindow?.open && !polymorphSave.genius && !geniusIssue(character, combat)
            ? combatAbilityModifier(character, 'int') : undefined,
          dead: character.life_status === 'dead',
          defenses: {...doorDefense, relentless},
          canSee: !conditions.has('blinded') && !conditions.has('unconscious'),
          canTeleport: combat.classState.ownTurn && !cannotAct(character, combat) && !sorceryBonusUsed(combat)
            && (character.current_hp ?? character.max_hp ?? 0) > 0,
          records: [...surge.records.filter(record => !record.applied), ...surge.records.filter(record => record.applied).slice(0, 4)],
        } : undefined,
      },
      bard: combat.classState.bard,
      bardTableTurnAvailable: manualBardTableTurnAvailable(combat),
      bardColleges: bardLevel ? {
        name: character.name, die: bardDie(character), speechLimit: speechTargetLimit(character),
        flourish: hasCombatFeature(character, 'bard', 3, BLADE_FLOURISH), masterFlourish: hasCombatFeature(character, 'bard', 14, MASTER_FLOURISH),
        psychicBlades: hasCombatFeature(character, 'bard', 3, PSYCHIC_BLADES), psychicDice: psychicDice(character),
        inspiration: inspiration ? Math.max(0, inspiration.max - inspiration.used) : 0, combatStats: bardCombatStats(character, combat),
        saveDc: bardSaveDC(character),
        glamourTempHp: glamourTempHp(character), glamourSelfMovement: (bardCombatStats(character, combat).speed ?? 0) > 0,
        majestyActive: combat.concentration === MAJESTY_FOCUS && combat.classState.bard.glamour.majestySeconds > 0,
        majestyArmorIssue: !!armorSpellIssue(character), majestyTimingIssue: !!spellTimingError(combat, 1, '1 bonus action'),
        creationLimits: creationLimits(character), mote: hasCombatFeature(character, 'bard', 3, MOTE),
        dancingBonus: dancingAttackBonus(character), proficiency: combatProficiency(character),
        checks: { persuasion: bardSocialCheckBonus(character, 'persuasion'), deception: bardSocialCheckBonus(character, 'deception') },
      } : undefined,
      dancingItem: dancing ? { incapacitated: dancingIncapacitated(dancing), cannotMove: dancingCannotMove(dancing) } : undefined,
      cleric: combat.classState.cleric,
      clericFeatures: clericLevel || (priest && !priest.expired) ? {
        name: character.name, channel: channelLeft(character), dc: 8 + combatProficiency(character) + combatAbilityModifier(character, 'wis'),
        level: clericLevel, destroyCR: destroyUndeadCR(character),
        guidedStrikeAttackId: guidedStrikeAttackId(character, combat),
        destructiveWrath: tempest,
        tempestSources: tempest ? actions.filter(action => !action.weapon && !action.unavailable &&
          !(action.sourceType === 'custom' && action.preset?.attack) &&
          !(action.spell && automaticSpellDamage(action.spell, action.spell.level ?? 0, character.level)) &&
          action.parts.some(part => ['lightning', 'thunder'].includes(part.damageType) && part.count > 0)) : [],
        currentAttack: attack ? { ...attack, natural: attackNatural(attack),
          total: attack.total + 10 * combat.classState.cleric.domains.war.filter(row => row.sourceId === attack.id).length } : undefined,
        divineStrikes: availableDivineStrikes(character), divineStrikeDice: divineStrikeDice(character), divineStrikeReady: divineStrikeReady(combat),
        priest, priestWeapons, trackedAttack: hasTrackedAttackAction(combat),
      } : undefined,
      druid: combat.classState.druid,
      druidControls: desktopDruid(original, character, combat),
      genius: ownsGenius(character) ? {
        canUse: !geniusIssue(character, combat), bonus: combatAbilityModifier(character, 'int'),
        remaining: Math.max(0, geniusLimit(character) - combat.classState.artificer.geniusUsed), uses: geniusLimit(character),
        result: combat.history.find(row => row.genius),
        checks: combat.classState.abilityChecks.filter(row => row.geniusOpen && !row.genius).map(row => ({
          id: row.id, name: row.name, context: row.context,
          target: row.subject === 'target' ? row.markEvidence?.target : undefined,
          current: currentAbilityCheckResult(row),
        })),
        saves: combat.history.filter(row => row.purpose === 'save' && row.geniusSaveWindow?.open && !row.genius)
          .map(({id, name, total}) => ({id, name, total})),
      } : undefined,
      tinkering: ownsTinkering(character) || tinkered.length ? {
        canUse: ownsTinkering(character) && (character.current_hp ?? 0) > 0 && !cannotAct(character, combat),
        objects: tinkered.map(object => ({
          ...object, detail: tinkeringDescription(object.property, true), accessible: tinkeringObjectAccessible(combat, object.itemKey),
        })),
        capacity: tinkeringCapacity(character), endedIds: tinkeringReplacementIds(character, combat),
        targets: accessible.filter(item => {
          const key = inventoryItemKey(item);
          return !tinkered.some(object => object.itemKey === key) && !combat.classState.artificer.infusions.items.some(infusion => infusion.itemKey === key);
        }).map(item => ({...itemOption(item), quantity: item.quantity})),
        tools: accessible.filter(item => tinkeringTools(item) &&
          formEquipmentMode(combat.classState.druid, inventoryItemKey(item)) === 'retained').map(itemOption),
      } : undefined,
      windingPath: artificerLevel ? {
        worn: wornWindingBoots(character, combat).map(({id, name}) => ({id, name})),
        current: sameBootsPlane(bootsPlane, windingPath.currentPlane) ? windingPath.current || null : null,
        plane: bootsPlane, bonusUsed: defensiveFieldBonusUsed(combat),
        visited: windingPath.visited.filter(row => row.turn === combat.classState.turn &&
          row.label !== windingPath.current && sameBootsPlane(bootsPlane, row.plane)),
        recent: windingPath.moves.slice(0, 3),
      } : undefined,
      armorer: classLevel(character, 'artificer') ? {
        state: combat.classState.artificer.arcaneArmor, armor: arcaneArmor(character, combat, false)?.armor,
        worn: !!arcaneArmor(character, combat), armorOptions: arcaneArmorOptions(character, combat).map(itemOption),
        tools: arcaneArmorTools(character, combat).map(itemOption), fieldLimit: defensiveFieldLimit(character),
        perfectedGuardian: {
          ready: !guardianIssue(character, combat), dc: guardianDC(character), limit: guardianLimit(character),
          weapons: baseActions.filter(row => row.weapon && !row.unavailable && !/ranged/i.test(row.weapon.subcategory ?? '')),
        },
        glimmerModes: initiativeModes.map(id => ({
          id, outgoing: glimmerExternalMode(id, false, glimmerTrance), incoming: glimmerExternalMode(id, true, glimmerTrance),
        })),
      } : undefined,
      infusions: desktopInfusions(character, combat),
      ranger: desktopWeaponRanger(character, combat),
    },
    ritualPlans,
    rituals: [
      ...combat.classState.wizardRituals.map(record => ({ ...record, source: 'wizard',
        canFinish: record.status === 'casting' && combat.concentrationCastId === record.id && !wizardRitualIssue(character, combat, record.spellId),
        materialRequirement: RITUAL_MATERIALS[record.spellId],
      })),
      ...combat.classState.artificer.rituals.map(record => {
        let canFinish = false;
        if (record.status === 'casting') {
          try {
            requireArtificerRitual(character, combat, record.id);
            canFinish = true;
          } catch (error) {
            if (!(error instanceof CharacterRuntimeError)) throw error;
          }
        }
        return { ...record, source: 'artificer', canFinish };
      }),
    ],
    turnMode: combat.turnMode, concentration: combat.concentration, history: combat.history,
    concentrationTracker: {
      canChange: !isRaging(character, combat) && !cannotAct(character, combat),
      options: [
        ...new Map(character.spells.filter(spell => spell.concentration === 1).map(spell =>
          [spell.spell_id, {id: spell.spell_id, name: spell.name_zh, nameEn: spell.name_en}],
        )).values(),
        ...(combat.classState.bard.glamour.majestySeconds > 0
          ? [{id: MAJESTY_FOCUS, name: '统御光环', nameEn: 'Mantle of Majesty'}] : []),
        ...(combat.classState.favoredFoe?.state === 'active'
          ? [{id: FAVORED_FOE, name: '宿怨', nameEn: 'Favored Foe'}] : []),
      ],
    },
    activity: combatTimelineEntries(combat, casts),
    mindSharpener: desktopMindSharpener(character, combat, concentrationCheck),
    concentrationCheck: concentrationCheck ? {
      ...concentrationCheck, pending: !!pendingCheck, focusName: character.spells.find(spell => spell.spell_id === concentrationCheck.focus)?.name_zh,
      modes: Object.fromEntries((['normal', 'advantage', 'disadvantage'] as const).map(mode => [mode, concentrationMode(character, combat, concentrationCheck, mode)])),
      genius: !concentrationCheck.result?.genius && !geniusIssue(character, combat),
      balance: ownsSorcererOriginFeature(character, 'clockwork-soul', 1, RESTORE_BALANCE) &&
        (combat.classState.sorcerer.balance?.used ?? 0) < combatProficiency(character) && !combat.classState.reactionUsed && !conditions.has('blinded'),
      favored: hasFavorUse && !concentrationCheck.result?.favoredByGods,
      rerollsAvailable: (['indomitable', 'diamond-soul'] as const).filter(method => !concentrationRerollIssue(character, combat, concentrationCheck, method)),
    } : undefined,
    eyesOfTheDark: hasShadowDarkness(character) || activeShadowDarkness ? {
      enabled: true,
      active: activeShadowDarkness,
      last: lastDarkness?.shadowDarkness ? {castId: lastDarkness.id, points: lastDarkness.sorceryPoints, level: lastDarkness.castLevel} : undefined,
    } : undefined,
    dimensionDoor: { defense: doorDefense, arrivals: combat.classState.dimensionDoorArrivals ?? [] },
    savingThrows: desktopSavingThrows(character, combat),
    checks: { skills: checkSkillInfo, records: combat.classState.abilityChecks, magicalGuidance: hasMagicalGuidance(character),
      guidancePoints: availableSorceryPoints(character), toolCheck: desktopToolChecks(character, combat),
      abilityCheck: desktopAbilityChecks(character, combat) },
    sorcererLearning: desktopSorcererLearning(original, sorcerer),
    artificerCantrips: desktopArtificerCantrips(character, combat),
    preparations: {
      wizard: wizardLevel ? {
        ...wizardPreparationReview(character, combat), rests: wizard.rests, open: wizard.rests !== wizard.preparedRest,
        spells: character.spells.filter(spell => wizardBookSpell(character, spell.spell_id) &&
          (spell.level ?? 0) <= Math.ceil(wizardLevel / 2)),
        selected: wizard.prepared ?? character.spells.filter(spell => (spell.level ?? 0) > 0 &&
          isWizardPrepared(character, spell.spell_id)).map(spell => spell.spell_id),
        always: character.spells.filter(spell => spell.is_always_prepared ||
          isSignatureSpell(character, spell.spell_id)).map(spell => spell.spell_id),
      } : undefined,
      artificer: classLevel(character, 'artificer') ? {
        ...artificerPreparationReview(character, combat), rests: artificer.rests, open: artificer.open,
        spells: readSpellList({ classId: 'artificer' }).filter(row => Number(row.level) > 0 && Number(row.level) <= artificerSpellLevel(character)),
        selected: artificerPreparedList(character, combat), always: artificerAlwaysPrepared(character),
        maxLevel: artificerSpellLevel(character), last: artificer.last,
      } : undefined,
    },
    casts: casts.map(cast => desktopSpellSettlement(character, combat, cast, tabletop)),
  };
}

desktopRouter.get('/combat/:id', async (req, res) => {
  const original = await withCharacterDerivation(loadCharacterRecord(getCharactersDb(), Number(req.params.id)));
  if (!original) { res.status(404).json({ error: '找不到角色' }); return; }
  res.json(desktopCombatView(original, req.app.locals.tabletopResults === true));
});

desktopRouter.post('/combat/:id/ability-check-plan', async (req, res) => {
  const original = await withCharacterDerivation(loadCharacterRecord(getCharactersDb(), Number(req.params.id)));
  if (!original) { res.status(404).json({error: '找不到角色'}); return; }
  if (req.body?.expectedRevision != null && req.body.expectedRevision !== original.revision) {
    res.status(409).json({error: '角色状态已改变，请关闭窗口后重新打开检定。'}); return;
  }
  const input = rollAbilityCheckSchema.safeParse({...req.body, ability: 'roll-ability-check'});
  if (!input.success) { res.status(400).json({error: '检定选项无效，请核对当前选择。'}); return; }
  const character = manualActionCharacter(projectDruidCharacter(original));
  const combat = readCombatState(character.combat_state_json);
  if (input.data.restoreBalance && !desktopCheckContext(character, combat).restoreBalance) {
    res.status(400).json({error: '当前无法使用恢复平衡。'}); return;
  }
  try {
    res.json(abilityCheckPlan(character, combat, input.data));
  } catch (error) {
    if (!(error instanceof CharacterRuntimeError)) throw error;
    res.status(400).json({error: error.message});
  }
});

desktopRouter.post('/combat/:id/natural-damage-plan', async (req, res) => {
  const original = await withCharacterDerivation(loadCharacterRecord(getCharactersDb(), Number(req.params.id)));
  if (!original) { res.status(404).json({error: '找不到角色'}); return; }
  if (req.body?.expectedRevision != null && req.body.expectedRevision !== original.revision) {
    res.status(409).json({error: '角色状态已改变，请重新打开当前攻击。'}); return;
  }
  const input = desktopNaturalDamageInput.safeParse(req.body);
  if (!input.success) { res.status(400).json({error: '攻击选项无效，请核对当前选择。'}); return; }
  const character = manualActionCharacter(projectDruidCharacter(original));
  try {
    res.json(desktopNaturalDamage(character, readCombatState(character.combat_state_json), input.data));
  } catch (error) {
    if (!(error instanceof CharacterRuntimeError)) throw error;
    res.status(400).json({error: error.message});
  }
});

desktopRouter.post('/combat/:id/incoming-attack-plan', async (req, res) => {
  const character = await withCharacterDerivation(loadCharacterRecord(getCharactersDb(), Number(req.params.id)));
  if (!character) { res.status(404).json({error: '找不到角色'}); return; }
  const input = incomingAttackContext.safeParse(req.body);
  if (!input.success || !hasTrance(character)) { res.status(400).json({error: '无法预览本次攻击'}); return; }
  const projected = manualActionCharacter(projectDruidCharacter(character));
  res.json(incomingAttackMode(projected, readCombatState(projected.combat_state_json), input.data));
});

desktopRouter.post('/combat/:id/roll-preset', async (req, res) => {
  const character = await withCharacterDerivation(loadCharacterRecord(getCharactersDb(), Number(req.params.id)));
  if (!character) { res.status(404).json({ error: '找不到角色' }); return; }
  const combat = readCombatState(character.combat_state_json);
  const command = req.body as { presetId?: unknown; enabled?: unknown; critical?: unknown } | undefined;
  const preset = combat.presets.find(row => row.id === command?.presetId);
  if (!preset || preset.sourceType !== 'custom' || preset.attack) {
    res.status(400).json({ error: '请选择独立的伤害或治疗预设。' }); return;
  }
  const ids = new Set(preset.parts.map(part => part.id));
  const enabled = Array.isArray(command?.enabled) ? command.enabled.filter((id): id is string => typeof id === 'string' && ids.has(id)) : [];
  try {
    res.json(rollAction(resolvePreset(preset, [], character), character, { kind: 'damage', mode: 'normal', critical: command?.critical === true, enabled, zh: true }));
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : '掷骰失败' });
  }
});
