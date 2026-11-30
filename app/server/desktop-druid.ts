import type { CharacterRecord } from '../shared/character-document.js';
import type { CombatState } from '../shared/combat.js';
import { bardCombatStats } from '../shared/bard-weapons.js';
import { hasCombatFeature } from '../shared/combat-character.js';
import { activeConditions, cannotAct } from '../shared/conditions.js';
import { activeDruidBodyId } from '../shared/druid-body.js';
import { naturalActionNames } from '../shared/druid-attacks.js';
import { formHasTrait, relentlessThreshold } from '../shared/druid-battle-state.js';
import { formEquipmentMode } from '../shared/druid-equipment-state.js';
import { naturalMelee } from '../shared/druid-economy.js';
import { naturalHitProfile } from '../shared/druid-hit-effects.js';
import { naturalAttackAbility } from '../shared/natural-class-combat.js';
import { tranceMinimum } from '../shared/trance-order-state.js';
import { venomProfiles } from '../shared/druid-rider-state.js';
import { druidMovement } from '../shared/druid-view.js';
import { hasteLethargy } from '../shared/haste-state.js';
import { inventoryItemKey, inventoryItemLabel } from '../shared/inventory-identity.js';
import { isSurprised } from '../shared/initiative.js';
import { currentMovement } from '../shared/movement-budget.js';
import { sorceryBonusUsed } from '../shared/sorcerer-combat.js';
import { DRUID_FEATURES, wildShapeLimits } from '../shared/wild-shape-forms.js';
import { formActionIssue } from '../shared/druid-specials.js';
import { whelmCapacity } from '../shared/druid-special-effects.js';
import { swallowProfiles } from '../shared/druid-special-state.js';

export function desktopDruidEquipment(original: CharacterRecord, character: CharacterRecord, combat: CombatState) {
  const druid = combat.classState.druid;
  return {
    inventory: original.inventory.flatMap((item, index) => {
      if (item.quantity <= 0) return [];
      const itemKey = inventoryItemKey(item, index);
      return [{itemKey, name: inventoryItemLabel(original.inventory, itemKey, true),
        nameEn: inventoryItemLabel(original.inventory, itemKey, false), quantity: item.quantity,
        equipped: !!item.is_equipped, mode: formEquipmentMode(druid, itemKey)}];
    }),
    equipmentReady: !combat.classState.polymorph && combat.classState.ownTurn &&
      !cannotAct(character, combat) && !druid.weaponHits.some(hit => !hit.completed),
  };
}

export function desktopDruid(original: CharacterRecord, character: CharacterRecord, combat: CombatState) {
  const druid = combat.classState.druid;
  const limits = wildShapeLimits(original);
  if (!limits.enabled && !druid.shape && !druid.droppedEquipment.length && !druid.specials.length &&
    !druid.targets.length && !druid.venom.length && !druid.inkClouds.length && !druid.drains.length) return undefined;
  const active = !!activeDruidBodyId(combat);
  const suppressed = !!combat.classState.polymorph;
  const interaction = !suppressed && combat.classState.ownTurn && !cannotAct(character, combat);
  const action = interaction && !hasteLethargy(combat) && !isSurprised(combat);
  const bonusReady = active && action && !sorceryBonusUsed(combat);
  const shape = druid.shape;
  const activeShape = active ? shape : null;
  const swallow = active && shape ? swallowProfiles[shape.form.id] : undefined;
  const venom = shape && venomProfiles[shape.form.id];
  const formActions = shape?.form.actions.map(entry => ({
    id: entry.id, name: naturalActionNames[entry.nameEn] ?? entry.nameEn,
    hit: naturalHitProfile(shape.form, entry),
    creatureOnly: /\bone creature\b/i.test(entry.descriptionEn) || shape.form.id === 'stirge',
    melee: naturalMelee(entry),
    strengthChoice: entry.damage.length > 0 && naturalMelee(entry) && naturalAttackAbility(shape.form, entry) === null &&
      (hasCombatFeature(character, 'barbarian', 1, 'rage') || hasCombatFeature(character, 'barbarian', 2, 'reckless-attack')),
    ignites: shape.form.id === 'fire-elemental' && entry.nameEn === 'Touch',
    venom: venom?.action === entry.nameEn ? venom : undefined,
  })) ?? [];
  const conditions = activeConditions(character, combat);
  const movement = activeShape ? druidMovement(original) : undefined;
  const ink = activeShape?.form.actions.find(entry => entry.nameEn === 'Ink Cloud' &&
    entry.usage?.type === 'recharge after rest');
  const movementState = currentMovement(combat);
  const speed = activeShape ? bardCombatStats(character, combat).speed : null;
  const rampage = activeShape && formHasTrait(activeShape.form, 'Rampage') ? {
    limit: conditions.has('grappled') || conditions.has('restrained') ? 0 : Math.floor((movement?.walk ?? activeShape.form.speeds.walk) / 2),
    hits: druid.rampageHits.filter(hit => hit.shapeId === activeShape.id && hit.turn === combat.classState.turn && !hit.used),
    paid: druid.rampage?.shapeId === activeShape.id && druid.rampage.turn === combat.classState.turn ? druid.rampage : null,
  } : undefined;
  return {
    active, suppressed, limits,
    ...desktopDruidEquipment(original, character, combat),
    transform: action && limits.enabled ? [
      ...(!combat.classState.attacks.normalUsed ? ['action'] : []),
      ...(limits.category === 'bonus' && !sorceryBonusUsed(combat) ? ['bonus'] : []),
    ] : [],
    bonusReady,
    canExtend: active && limits.enabled && !activeConditions(character, combat).has('unconscious'),
    canHeal: hasCombatFeature(original, 'druid', 2, DRUID_FEATURES.combatWildShape),
    formActionSources: active && action ? (['normal', 'surge'] as const).filter(source => !formActionIssue(combat, source)) : [],
    formActions,
    attackMinimum: tranceMinimum(character, combat),
    packTactics: formHasTrait(shape?.form, 'Pack Tactics'),
    bloodFrenzy: formHasTrait(shape?.form, 'Blood Frenzy'),
    canUseOpportunity: active && !cannotAct(character, combat) && !combat.classState.reactionUsed && !isSurprised(combat),
    frightened: conditions.has('frightened'), charmed: conditions.has('charmed'),
    swallow: swallow && shape ? {
      ...swallow, used: druid.specials.some(effect => effect.kind === 'swallow' && effect.shapeId === shape.id && effect.status === 'active'),
      targets: druid.targets.filter(target => target.shapeId === shape.id && target.kind === 'grapple' && target.status === 'active'),
    } : undefined,
    specials: druid.specials.map(effect => ({...effect,
      canContain: effect.status === 'choose-capture' && effect.shapeId === activeDruidBodyId(combat) &&
        !cannotAct(character, combat) && whelmCapacity(combat, effect),
      capacity: effect.status === 'choose-capture' && whelmCapacity(combat, effect),
      tickTurn: effect.kind === 'burn' ? effect.status === 'active' && !combat.classState.ownTurn && effect.lastTickTurn < combat.classState.turn
        ? combat.classState.turn : undefined : effect.pendingTurns[0],
    })),
    traits: {
      ink: ink && activeShape ? {radius: activeShape.form.id === 'octopus' ? 5 : 20, spent: !!activeShape.spentActions[ink.id]} : undefined,
      waterSusceptibility: activeShape?.form.id === 'fire-elemental',
      waterFreeze: activeShape?.form.id === 'water-elemental',
      frozen: !!activeShape?.freeze,
      relentless: activeShape ? relentlessThreshold(activeShape.form.id) : 0,
      relentlessUsed: !!activeShape?.relentlessUsed,
      siege: formHasTrait(activeShape?.form, 'Siege Monster'),
      rampage: rampage && {
        ...rampage,
        canStart: bonusReady && (!rampage.paid || rampage.paid.used) && rampage.hits.length > 0,
        canBite: active && action && !!rampage.paid && !rampage.paid.used,
      },
      attached: druid.drains.some(drain => drain.attached && drain.shapeId === activeShape?.id),
      inkClouds: druid.inkClouds.map(cloud => ({...cloud,
        dashReady: bonusReady && cloud.shapeId === activeShape?.id && cloud.dashTurn === combat.classState.turn && !cloud.dashUsed,
      })),
      bloodDrains: druid.drains.map(drain => ({...drain,
        selfReady: action && drain.attached && drain.shapeId === activeShape?.id &&
          speed !== null && speed * (1 + movementState.dashes.length) - movementState.spent >= 5 &&
          movementState.entries.length < 200,
      })),
      waterDamage: combat.history.find(row => row.nameEn === 'Water Susceptibility'),
    },
    movement,
    body: {hp: original.current_hp, max: original.max_hp},
    heal: combat.history.find(row => row.nameEn === 'Combat Wild Shape healing'),
  };
}
