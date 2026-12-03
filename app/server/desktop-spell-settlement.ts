import type { CharacterRecord } from '../shared/character-document.js';
import type { CombatState } from '../shared/combat.js';
import { isSpellAreaActive, type SpellCastRecord } from '../shared/spell-cast-state.js';
import { keepRealityBreakOpen, realityBreakControls } from '../shared/spell-reality-break.js';
import { nathairControls, nathairMischiefId } from '../shared/spell-nathair-mischief.js';
import { availableSpellDamageStages, canTriggerSpellDamage, chaosBoltTypes, lockedStageType, spellStageMatchesRecordedSave, spellStageParts } from '../shared/spell-damage-stages.js';
import { damageStagesForSession, hasSpellRollProfile, spellAttackDelivery } from '../shared/spell-roll-rules.js';
import { spellAttackD20, spellDamageMatchesSave } from '../shared/spell-roll-state.js';
import { spellWeaponAttackStatus, spellWeaponControls } from '../shared/spell-weapon-state.js';
import { faithfulHoundControls } from '../shared/spell-faithful-hound.js';
import { nextSpellDamageTargets, spellRollTargetProfile } from '../shared/spell-rolls.js';
import { symbolEffects, symbolEvents } from '../shared/spell-symbol.js';
import { glyphCreature, glyphSaveTarget } from '../shared/spell-glyph-state.js';
import { spellGlyphPlacementKind } from '../shared/spell-glyph-placement.js';
import { desktopSpellSummon } from '../shared/spell-summons.js';
import { recordedSpellSaveDamageRule, repeatedSpellSaveIssue, spellTargetEffectIssue } from '../shared/spell-save-state.js';
import { availableSaveTriggers, spellSaveAbilities, spellSaveTriggerReceipt } from '../shared/spell-save-triggers.js';
import { tableSaveTargetLimit } from '../shared/spell-save-repeat.js';
import { spellSavingThrow } from '../shared/spell-save-rules.js';
import { hasMissileAllocation, magicMissileDarts } from '../shared/surge-missiles.js';
import { activeConditions, attackConditionMode, cannotAct } from '../shared/conditions.js';
import { SORCERY_POINTS, sorceryBonusUsed } from '../shared/sorcerer-combat.js';
import { spellCastCost } from '../src/lib/combat-costs.js';
import { bombardmentDice, hasBombardment } from '../shared/spell-bombardment.js';
import { combatAbilityModifier, combatProficiency, hasCombatFeature, parseCombatJson } from '../shared/combat-character.js';
import { channelLeft, DOMAIN_FEATURES, guidedStrikeAttackId } from '../shared/cleric-domain-effects.js';
import { glamourSaveDisadvantage } from '../shared/bard-glamour.js';
import { availableMetamagicPoints } from '../shared/metamagic-points.js';
import { knowsEmpoweredSpell, knowsSeekingSpell } from '../shared/spell-metamagic.js';
import { desktopHasteActionReady } from './desktop-movement.js';
import { activeMirror, mirrorInstances } from '../shared/surge-mirror-state.js';
import { actionSourceAvailable, availableSurgeActions } from '../shared/surge-actions.js';
import { ownsEmpoweredHealing, spellHealingHitDicePools } from '../shared/spell-healing.js';
import { currentMovement } from '../shared/movement-budget.js';
import { movementLocomotion } from '../shared/movement-speeds.js';
import { activeUmbral } from '../shared/shadow-transform.js';
import { fleshActive } from '../shared/revelation-flesh.js';
import { levitateMovementActive } from '../shared/levitate-movement.js';
import { isSurprised } from '../shared/initiative.js';
import { UNARMED_STRIKE } from '../shared/martial-arts.js';
import { manualConfusionTurnBoundary, selfConfusionActive } from '../shared/self-confusion.js';
import { formHasTrait } from '../shared/druid-battle-state.js';
import { glimmerRecords } from '../shared/infiltrator-glimmer.js';
import { tranceMinimum } from '../shared/trance-order-state.js';
import { houndsAffectingTarget } from '../shared/hound-state.js';
import { spellTargetSaveMode } from '../shared/spell-saves.js';
import { elementalAffinitySource } from '../shared/elemental-affinity.js';
import { RESTORE_BALANCE } from '../shared/restore-balance.js';
import { FAVORED_BY_GODS_RESOURCE, ownsFavoredByGods } from '../shared/sorcerer-favored.js';
import { ownsSorcererOriginFeature } from '../shared/sorcerer-origin.js';
import { tempestuousIssue } from '../shared/tempestuous-magic.js';
import { canCheckMarkedTarget } from '../shared/mark-checks.js';
import { isMarkSpell, markCastSeconds } from '../shared/target-mark-state.js';
import { desktopSpellRanger } from './desktop-spell-ranger.js';

export function desktopAttackTargets(combat: CombatState): string[] {
  const mark = combat.classState.targetMark;
  const foe = combat.classState.favoredFoe;
  return [...new Set([
    ...(mark?.state === 'active' && mark.remainingSeconds > 0 && combat.concentrationCastId === mark.cast.id ? [mark.target] : []),
    ...(foe?.state === 'active' ? [foe.target] : []),
    ...glimmerRecords(combat).filter(row => row.active && !row.claim).map(row => row.target),
    ...combat.classState.cleric.domains.graves.filter(row => row.status === 'active').map(row => row.target),
  ])];
}

function spellAttackModes(character: CharacterRecord, combat: CombatState) {
  const projected: Record<string, string> = {};
  for (const mode of ['normal', 'advantage', 'disadvantage'] as const) {
    for (const fear of [false, true]) {
      for (const ignoreInvisibility of [false, true]) {
        for (const advantage of [false, true]) {
          projected[`${mode}/${fear}/${ignoreInvisibility}/${advantage}`] = attackConditionMode(character, combat, mode, false, {
            fearSourceVisible: fear, ignoreInvisibility, advantage,
          }).mode;
        }
      }
    }
  }
  return projected;
}

export function desktopSpellSettlement(character: CharacterRecord, combat: CombatState, cast: SpellCastRecord, tabletop = false) {
  const rolls = combat.classState.spellRolls.find(session => session.cast.id === cast.id);
  const ranger = desktopSpellRanger(character, combat, rolls);
  const saves = combat.classState.spellSaves.find(session => session.cast.id === cast.id);
  const nathair = saves && nathairControls(saves, combat);
  const missileCount = rolls && hasMissileAllocation(rolls) ? magicMissileDarts(rolls) : undefined;
  const stages = rolls && !missileCount ? damageStagesForSession(character, rolls, saves) : [];
  const mark = combat.classState.targetMark?.cast.id === cast.id ? combat.classState.targetMark : undefined;
  const focusedMark = combat.concentrationCastId === cast.id && combat.concentration === cast.spellId;
  const markActive = !!mark && mark.state !== 'ended' && mark.remainingSeconds > 0 && focusedMark;
  const temporaryHp = combat.spellTempHp?.find(record => record.castId === cast.id);
  const ownsCurrentTempHp = combat.tempHpSource?.kind === 'spell' && combat.tempHpSource.id === cast.id && character.temp_hp > 0;
  const points = availableMetamagicPoints(character);
  const canUseMetamagic = !cast.surgeCasting && !cannotAct(character, combat);
  const seekingEligible = canUseMetamagic && !rolls?.seeking && knowsSeekingSpell(character);
  const empower = canUseMetamagic && (rolls?.empowered || points > 0) && knowsEmpoweredSpell(character)
    ? rolls?.empowered ? rolls.empowered.limit - rolls.empowered.used : Math.max(1, combatAbilityModifier(character, 'cha')) : 0;
  const turn = combat.classState.turn;
  const conditions = activeConditions(character, combat);
  const lateSaveProfile = !saves && combat.classState.spellSaves.length < 40 && rolls &&
    (!['ravenous-void', 'reality-break'].includes(cast.spellId) || isSpellAreaActive(rolls, combat)) ? spellRollTargetProfile(rolls, stages) : undefined;
  const canAddTarget = saves && !saves.ward && !cast.twinTargets && !glyphSaveTarget(cast) && !cast.glyphRuneType &&
    !saves.glyphEffectEnded && !['reality-break', nathairMischiefId].includes(cast.spellId) &&
    (cast.spellId !== 'ravenous-void' || isSpellAreaActive(saves, combat)) &&
    (!saves.symbolArea || saves.symbolArea.phase === 'active') && !saves.profile.selfOnly && saves.targets.length < 40;
  const nextProfile = saves?.profile ?? lateSaveProfile;
  const nextIndex = saves?.targets.length ?? 0;
  const followupTargets = nextIndex < tableSaveTargetLimit(cast);
  const nextTableSave = tabletop && nextProfile &&
    (saves ? canAddTarget && followupTargets : !cast.symbol && !cast.glyphRelease && !cast.glyphRuneType) ? (() => {
    const draft = {
      ...saves, cast, profile: nextProfile,
      targets: [...(saves?.targets ?? []), {name: '', metamagic: null, savesMade: 0, saves: []}],
    };
    return {
      index: nextIndex,
      profile: {...nextProfile, abilities: cast.symbol ? nextProfile.abilities : spellSaveAbilities(cast.spellId, nextProfile.abilities)},
      triggers: availableSaveTriggers(draft, nextIndex),
      symbolEvents: saves?.symbolArea?.phase === 'active' ? Object.entries(symbolEvents) : undefined,
    };
  })() : undefined;
  const resources = parseCombatJson<Record<string, {used: number; max: number}>>(character.feature_resources_json, {});
  const sorceryPool = resources[SORCERY_POINTS];
  const presetEmpower = canUseMetamagic && ownsEmpoweredHealing(character) && !!sorceryPool && sorceryPool.used < sorceryPool.max && combat.classState.sorcerer.healingUsedTurn !== turn;
  const healing = combat.classState.sorcerer.healing.find(session => session.cast.id === cast.id);
  const healingEmpower = !!healing && ownsEmpoweredHealing(character) && !cannotAct(character, combat) &&
    !!sorceryPool && sorceryPool.used < sorceryPool.max && combat.classState.sorcerer.healingUsedTurn !== turn;
  const confusion = cast.spellId === 'confusion' ? combat.classState.sorcerer.surge?.areas?.find(area => area.cast.id === cast.id) : undefined;
  const confusionSelf = confusion ? (confusion.selfTargetIndex ?? 0) : -1;
  const canBombard = hasBombardment(character) && combat.classState.sorcerer.bombardmentTurn !== turn;
  const missiles = rolls?.surgeMissiles;
  const haste = cast.spellId === 'haste' ? combat.classState.haste?.find(row => row.castId === cast.id) : undefined;
  const longstrider = cast.spellId === 'longstrider' ? combat.classState.longstrider?.find(row => row.castId === cast.id) : undefined;
  const grease = cast.spellId === 'grease' ? combat.classState.sorcerer.surge?.areas?.find(row => row.cast.id === cast.id) : undefined;
  const mirror = cast.spellId === 'mirror-image' ? mirrorInstances(combat).find(row => row.castId === cast.id) : undefined;
  const mirrorCasts = mirror ? mirrorInstances(combat).filter(row => row.seconds > 0 && row.duplicates > 0 && !row.ended) : [];
  const knownSpell = character.spells.find(spell => spell.spell_id === cast.spellId);
  const domains = combat.classState.cleric.domains;
  const form = combat.classState.druid.shape?.form;
  const balance = combat.classState.sorcerer.balance;
  const balanceAvailable = rolls?.profile.kind === 'attack' && (character.current_hp ?? 0) > 0 &&
    !combat.classState.reactionUsed && !cannotAct(character, combat) && !selfConfusionActive(combat) &&
    (balance?.records.filter(row => !row.applied).length ?? 0) < 40 &&
    ownsSorcererOriginFeature(character, 'clockwork-soul', 1, RESTORE_BALANCE)
    ? Math.max(0, combatProficiency(character) - (balance?.used ?? 0)) : 0;
  const favored = resources[FAVORED_BY_GODS_RESOURCE];
  const favoredRemaining = rolls?.profile.kind === 'attack' && character.life_status !== 'dead' && ownsFavoredByGods(character)
    ? Math.max(0, (favored?.max ?? 0) - (favored?.used ?? 0)) : undefined;
  const tempestuousWindow = combat.classState.sorcerer.tempestuousWindow;
  const affinitySource = rolls?.affinitySource;
  const affinity = affinitySource && !rolls.affinityUsed && !cannotAct(character, combat) && (character.current_hp ?? 0) > 0 &&
    elementalAffinitySource(character)?.ancestorId === affinitySource.ancestorId ? {
      ...affinitySource, canResist: !!sorceryPool && sorceryPool.used < sorceryPool.max,
    } : undefined;
  const glyph = combat.classState.spellGlyphs.find(record => record.cast.id === cast.id);
  const storedAreaSpell = glyph?.savedSpell?.targeting === 'area' &&
    character.spells.find(spell => spell.spell_id === glyph.savedSpell?.spellId);
  const storedAreaSave = storedAreaSpell && storedAreaSpell.dc_json !== undefined
    ? !!spellSavingThrow(storedAreaSpell) : undefined;
  const glyphAttackTarget = glyphCreature(cast);
  return {
    ...cast, cost: spellCastCost(cast, true), costEn: spellCastCost(cast, false), rolls, missileCount,
    glyph: glyph && {...glyph, placementKind: spellGlyphPlacementKind(glyph.savedSpell?.spellId), storedAreaSave},
    summon: desktopSpellSummon(character, combat, cast.id),
    ward: saves?.ward && {...saves.ward, dc: saves.profile.dc},
    faithfulHound: faithfulHoundControls(character, combat, cast.id, tabletop),
    weapon: rolls && spellWeaponControls(rolls, combat, tabletop),
    weaponAttacks: rolls?.weapon && rolls.instances.map((_, index) => spellWeaponAttackStatus(rolls, combat, index, tabletop)),
    glyphAttackTarget,
    canTempestuousAfterCast: !cast.tempestuous && tempestuousWindow?.castId === cast.id && tempestuousWindow.turn === turn &&
      !tempestuousIssue(character, combat, cast.baseLevel, cast.effective.castingTime),
    affinity,
    lateSaveProfile,
    nextTableSave,
    presetHealingEmpower: presetEmpower ? rolls?.instances.map(({damage}) => !!damage?.healing?.length && !!damage.healingId &&
      !damage.healingApplied && !damage.healingEmpowered && !!damage.healingWindow?.open && damage.healingWindow.turn === turn) : undefined,
    confusionMovement: confusion && selfConfusionActive(combat, cast.id) && combat.classState.ownTurn ? {
      spent: currentMovement(combat).spent, dashes: currentMovement(combat).dashes.length,
      speeds: Object.fromEntries((['walk', 'climb', 'swim', 'fly'] as const).flatMap(mode =>
        ([false, true] as const).filter(walking => !walking || mode === 'climb' || mode === 'swim')
          .map(walking => [`${mode}${walking ? ':walking' : ''}`, movementLocomotion(character, combat, mode, walking)]))),
      prone: conditions.has('prone'), surprised: isSurprised(combat), levitating: levitateMovementActive(combat),
      umbral: !combat.classState.polymorph && activeUmbral(character, combat),
      pliable: !combat.classState.polymorph && fleshActive(character, combat, 'pliable'),
    } : undefined,
    confusionWeapons: confusion ? [
      { id: UNARMED_STRIKE, name: '徒手打击' },
      ...new Map(character.inventory.filter(item => item.quantity > 0 && item.category === 'weapon' && item.equipment_id && !/ranged/i.test(item.subcategory ?? ''))
        .map(item => [item.equipment_id!, {id: item.equipment_id!, name: item.name_zh || item.name_en || item.equipment_id!}])).values(),
    ] : undefined,
    confusionAttackBlocked: confusion && !!combat.classState.polymorph,
    confusionManualBoundary: confusion && selfConfusionActive(combat, cast.id) ? manualConfusionTurnBoundary(combat) : undefined,
    canResumeDamage: !rolls && !cast.rollsOpened && (!cast.symbol || cast.symbol.effect === 'death') && !!knownSpell && hasSpellRollProfile(knownSpell),
    symbolEffect: cast.symbol && symbolEffects[cast.symbol.effect],
    canSeek: seekingEligible && points >= 2,
    seekingNeedsPoints: seekingEligible && points < 2,
    destructiveWrathUses: !cannotAct(character, combat) && hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['destructive-wrath']) ? channelLeft(character) : 0,
    attackAdjustments: rolls?.instances.map(({ attack }) => attack ? domains.war.filter(row => row.sourceId === attack.id).length * 10 : 0),
    guidedStrikeReceipts: rolls?.profile.kind === 'attack'
      ? rolls.instances.map(({attack}) => attack && domains.war.find(row => row.ability === 'guided-strike' && row.sourceId === attack.id))
      : undefined,
    attackOptions: rolls?.profile.kind === 'attack' ? {
      guidedStrikeAttackId: guidedStrikeAttackId(character, combat),
      foeSlayer: ranger?.attack,
      charmed: conditions.has('charmed'), frightened: conditions.has('frightened'), invisible: conditions.has('invisible'),
      packTactics: formHasTrait(form, 'Pack Tactics'),
      bloodFrenzy: spellAttackDelivery(rolls.profile) === 'melee' && formHasTrait(form, 'Blood Frenzy'),
      siege: formHasTrait(form, 'Siege Monster'),
      glimmerPending: glimmerRecords(combat).some(row => !row.closed && row.actualLightning === null),
      glimmerTargets: glimmerRecords(combat).filter(row => row.active && !row.claim).map(row => row.target),
      markedTargets: desktopAttackTargets(combat),
      cannotAct: cannotAct(character, combat), minimum: tranceMinimum(character, combat),
      balanceAvailable, balanceModes: cast.glyphRelease ? undefined : spellAttackModes(character, combat),
      favoredRemaining,
    } : undefined,
    ranger: ranger?.instances,
    graveTargets: rolls?.profile.kind === 'attack' ? rolls.instances.map(instance => {
      const { attack } = instance;
      if (!attack || spellAttackD20(attack) === 1 || instance.outcome === 'miss' || instance.markAttack?.creature === false) return [];
      return domains.graves.filter(grave => grave.target === instance.target && (grave.status === 'active' ||
        grave.status === 'hit' && grave.self && grave.attackId === attack.id));
    }) : undefined,
    empowerLimit: empower,
    bombardment: canBombard ? rolls?.instances.map(({ damage }) =>
      damage?.rolledTurn === turn && !damage.locked && !damage.applied && !damage.bombardment && !damage.stage?.result && (!damage.stage?.chaos || damage.stage.typeChosen)
        ? bombardmentDice(damage) : []) : undefined,
    canBombardMissile: canBombard && missiles?.rolledTurn === turn && missiles.roll === 4 && !missiles.maximized && !missiles.bombardment && !missiles.targets.some(target => target.applied),
    haste, longstrider, grease,
    mirror: mirror ? {
      ...mirror, defending: activeMirror(combat)?.castId === cast.id && mirrorCasts.includes(mirror),
      current: mirrorCasts.includes(mirror),
      ongoing: mirrorCasts.map(({ castId, duplicates, seconds }) => ({ castId, duplicates, seconds })),
      normalAction: combat.classState.ownTurn && !cannotAct(character, combat) && actionSourceAvailable(combat, {source:'normal'}),
      surgeAction: combat.classState.ownTurn && !cannotAct(character, combat) && actionSourceAvailable(combat, {source:'surge'}),
      wildActions: cannotAct(character, combat) ? [] : availableSurgeActions(combat),
    } : undefined,
    hasteAvailable: cast.spellId === 'haste' && !haste && combat.concentrationCastId === cast.id
      ? Math.max(0, (cast.metamagic === 'extended' ? 120 : 60) - combat.concentrationElapsedSeconds) : 0,
    canUseHasteAction: !!haste && desktopHasteActionReady(character, combat),
    longstriderAvailable: cast.spellId === 'longstrider' && !longstrider,
    casterName: character.name,
    canSettleDoorScene: cast.dimensionDoor?.companionPending === true && cast.dimensionDoor.casterCharacterId === character.id && character.id !== undefined,
    nextDamage: rolls ? nextSpellDamageTargets(rolls, stages, combat, saves) : [],
    chaosChoices: rolls?.instances.map(({ damage }) => damage?.stage?.chaos && !damage.stage.typeChosen
      ? [...new Set(damage.parts[0].dice.slice(0, 2).map(die => chaosBoltTypes[die.value - 1]))]
      : []),
    stages: stages.filter(stage => !stage.requiresRayRoll).map(stage => {
      const knownTargets = [...new Set([...(saves?.targets.map(target => target.name) ?? []),
        ...rolls!.instances.map(instance => instance.target).filter(Boolean)])];
      const instances = rolls!.instances.map((instance, index) => {
        const targets = glyphAttackTarget ? [glyphAttackTarget] : cast.twinTargets ? [instance.target] : ['', ...knownTargets];
        return targets.filter(target => canTriggerSpellDamage(rolls!, combat, stage) && spellStageMatchesRecordedSave(stage, saves, target)
          && availableSpellDamageStages(rolls!, stages, index, target).some(item => item.id === stage.id));
      });
      const choices = [...new Set(stage.parts.flatMap(part => Array.isArray(part.type) ? part.type : []))];
      const affinityParts = affinity && !stage.chaos && !stage.result && (cast.spellId !== 'wish' || stage.onlyPreset) ?
        Object.fromEntries([undefined, ...choices].map(type => [type ?? '', stage.onlyPreset ? [] :
          spellStageParts(stage, cast, type).filter(part => part.type === affinity.type).map(part => part.id)])) : undefined;
      return { ...stage, lockedType: lockedStageType(rolls!, stage), instances, affinityParts };
    }),
    saves: saves && !saves.ward ? {
      ...saves, profile: {...saves.profile, abilities: cast.symbol ? saves.profile.abilities : spellSaveAbilities(cast.spellId, saves.profile.abilities)},
      nathair, canAddTarget,
      canClose: nathair?.canClose !== false && !keepRealityBreakOpen(saves, combat) && !selfConfusionActive(combat, cast.id) && !combat.classState.sorcerer.surge?.areas?.some(area =>
        area.cast.id === cast.id && area.cast.spellId === 'grease' &&
        typeof area.selfTargetIndex === 'number' && area.seconds > 0 && !area.ending) &&
        (!saves.symbolArea || saves.symbolArea.phase === 'ended' && saves.targets.every(target => target.saves.every(save => save.applied))),
      canCloseDamage: !keepRealityBreakOpen(saves, combat) && (!saves.symbolArea || saves.symbolArea.phase === 'ended' && saves.targets.every(target => target.saves.every(save => save.applied))),
      targets: saves.targets.map((target, index) => {
        const houndIds = houndsAffectingTarget(combat, target.name);
        const majestyDisadvantage = glamourSaveDisadvantage(combat, target.name);
        const saveMode = (advantage: boolean, disadvantage: boolean) =>
          spellTargetSaveMode(saves, index, turn, advantage, disadvantage, houndIds.length > 0 || majestyDisadvantage);
        const last = target.saves.at(-1);
        const behavior = target.confusionTurns?.at(-1);
        const ownConfusion = index === confusionSelf;
        const confusionActive = cast.spellId === 'confusion' && last?.result === 'failed' && !!last.applied && !spellTargetEffectIssue(saves, index, combat);
        const waitingForHit = cast.twinTargets && rolls?.profile.kind === 'attack' && !['hit', 'critical'].includes(rolls.instances[index]?.outcome);
        const repeatIssue = repeatedSpellSaveIssue(saves, index, combat);
        const greaseWait = repeatIssue === 'grease-trigger-needed' || repeatIssue === 'grease-position-needed';
        const voidEscapeAvailable = cast.spellId === 'ravenous-void' ? isSpellAreaActive(saves, combat) : undefined;
        const effectEnded = !!cast.glyphRelease?.placement && saves.glyphEffectEnded ||
          ['ravenous-void', 'reality-break'].includes(cast.spellId) && repeatIssue === 'area-ended';
        const issue = waitingForHit ? 'waiting-for-hit' : last && !last.applied ? 'previous-pending' : last || greaseWait || effectEnded || cast.spellId === nathairMischiefId || saves.symbolArea?.phase === 'ended' ? repeatIssue : null;
        return {
          ...target, issue, voidEscapeAvailable, nextNumber: (last?.number ?? 0) + 1, triggers: availableSaveTriggers(saves, index),
          realityBreakFlow: realityBreakControls(saves, index, combat),
          symbolEvents: saves.symbolArea?.phase === 'active' ? Object.entries(symbolEvents).filter(([event]) => event !== 'activation' || !last) : undefined,
          confusion: cast.spellId === 'confusion' ? {
            active: confusionActive, own: ownConfusion,
            canRoll: confusionActive && !target.confusionTurns?.some(row => !row.applied) && (target.confusionTurns?.length ?? 0) < 100 &&
              (!ownConfusion || (combat.classState.ownTurn && confusion?.selfTurn === turn && !target.confusionTurns?.some(row => row.ownTurn === turn))),
            currentOwn: ownConfusion && combat.classState.ownTurn && behavior?.ownTurn === turn && selfConfusionActive(combat, cast.id),
          } : undefined,
          majestyDisadvantage, houndIds,
          saveModes: {normal: saveMode(false, false), advantage: saveMode(true, false), disadvantage: saveMode(false, true)},
          saves: target.saves.map(save => {
            const damageRule = recordedSpellSaveDamageRule(saves, save);
            const finalOnly = !damageRule || damageRule.requiresFinal ||
              (save.result === 'passed' && damageRule.success === 'other');
            const damageSourceRequired = !!cast.glyphRuneType || !!save.prismatic || !!save.symbolEvent || save.trigger === 'break-rift' ||
              stages.some(stage => stage.save?.ability === save.ability &&
                (!save.trigger || !stage.save.trigger || stage.save.trigger === save.trigger));
            const damageSources = rolls?.instances.flatMap(({ damage, target: rollTarget }) => damage &&
              (damage.stage || !finalOnly) &&
              (!save.prismatic || damage.stage?.prismatic) &&
              (!save.symbolEvent || damage.stage?.symbolEvent === save.symbolEvent) &&
              spellDamageMatchesSave(damage, save, target.name) &&
              (!damage.stage || !target.saves.some(other => other.id !== save.id && other.damage?.sourceRoll?.id === damage.id)) &&
              (!cast.twinTargets || rolls.profile.kind === 'save' || rollTarget === target.name)
              ? [damage.id] : []);
            return {
              ...save, damageRule, damageSourceRequired, damageSources,
              triggerReceipt: spellSaveTriggerReceipt(saves, save),
            };
          }),
        };
      }),
    } : undefined,
    healing,
    healingHitDicePools: healing?.sides === null ? spellHealingHitDicePools(character, combat) : undefined,
    healingEmpower: healingEmpower ? healing.targets.map(({roll}, index) =>
      !!roll && !roll.applied && !roll.empowered && roll.windowOpen && roll.turn === turn &&
      (!healing.sharedDice || (index === 0 && !healing.targets.some(row => row.roll?.applied)))) : undefined,
    twin: combat.classState.spellTwins.find(session => session.cast.id === cast.id),
    mark,
    markCheckReady: !!mark && canCheckMarkedTarget(character, combat, mark) && (cast.spellId !== 'hex' || !!mark.hexAbility),
    markChecks: combat.classState.abilityChecks.filter(check => check.markEvidence?.castId === cast.id),
    markActive,
    markActionBlocked: cannotAct(character, combat),
    canBindMark: isMarkSpell(cast.spellId) && focusedMark && !mark && cast.effective.concentration &&
      combat.concentrationElapsedSeconds < markCastSeconds(cast.castLevel, cast.metamagic === 'extended'),
    canTransferMark: markActive && mark.state === 'down' && (mark.downTurn ?? Infinity) < turn &&
      combat.classState.ownTurn && !sorceryBonusUsed(combat) && !cannotAct(character, combat),
    charmed: conditions.has('charmed'),
    temporaryHp: temporaryHp ? {
      ...temporaryHp,
      ownsCurrent: ownsCurrentTempHp, current: character.temp_hp,
      canStartTurn: temporaryHp.self && !!temporaryHp.recurring && character.life_status !== 'dead' &&
        temporaryHp.status !== 'choose' && temporaryHp.status !== 'ended' && combat.turnMode === 'manual',
      canAdvanceTime: temporaryHp.self && temporaryHp.status !== 'ended' && (temporaryHp.seconds ?? 0) > 0 &&
        (ownsCurrentTempHp || !!temporaryHp.recurring || temporaryHp.status === 'choose'),
    } : undefined,
  };
}
