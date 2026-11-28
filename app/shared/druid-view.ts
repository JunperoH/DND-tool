import {polymorphFormFor} from './polymorph-view-state.js';
import { equipmentEnhancement } from './magic-equipment.js';
import {projectPolymorphCharacter} from './polymorph-view.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import { druidEquipmentInventory } from './druid-equipment.js';
import { infusionArmorBonus } from './artificer-infusions.js';
import { calculateArmorClass, calculateWeaponAttackProfile } from '../src/engine/equipment.js';
import { martialArtsAvailable, martialArtsDie } from './martial-arts.js';
import { characterFightingStyles, equippedWeaponCount, duelingDamage } from './weapon-styles.js';
import type { EquipmentData } from '../src/engine/types.js';
import type { CharacterRecord } from './character-document.js';
import type { ComputedCharacterSnapshot } from './computed-character.js';
import type { AbilityKey, AbilityScores } from '../src/engine/types.js';
import { readCombatState } from './combat.js';
import { abilityCheckBonus, checkSkillInfo } from './ability-checks.js';
import { classLevel, hasCombatFeature, parseCombatJson, combatProficiency } from './combat-character.js';

const projectedViews = new WeakMap<CharacterRecord, CharacterRecord>();
export const originalDruidCharacter = (character: CharacterRecord) => projectedViews.get(character) ?? character;

/** A transient view for combat and display. Never persist this record as a character build. */
export function projectDruidCharacter(source: CharacterRecord, lookup?: (id: string) => EquipmentData | null): CharacterRecord {
  if (polymorphFormFor(source)||projectedViews.has(source)) return source;
  const polymorph=readCombatState(source.combat_state_json).classState.polymorph;
  if(polymorph&&source.life_status!=='dead')return projectPolymorphCharacter(source,polymorph.form,polymorph.currentHp,polymorph.hitDiceUsed,polymorph.id);
  const shape = readCombatState(source.combat_state_json).classState.druid.shape;
  const inventory = druidEquipmentInventory(source).map(item => ({ ...item, ...(item.equipment_id ? lookup?.(item.equipment_id) ?? {} : {}), id: item.id }));
  const totalWeight = inventory.reduce((sum, item) => sum + (item.custom_weight ?? item.weight ?? 0) * item.quantity, 0);
  if (!shape || source.life_status === 'dead') {
    if (!readCombatState(source.combat_state_json).classState.druid.droppedEquipment.length) {
      if (!lookup) return source;
      const view = { ...source, inventory }; projectedViews.set(view, source); return view;
    }
    const available = new Set(inventory.filter(item => item.quantity > 0).map(item => item.equipment_id));
    const snapshot = source.derived?.snapshot ?? parseCombatJson<Partial<ComputedCharacterSnapshot>>(source.computed_snapshot_json, {});
    const updates = { totalWeight, weaponAttacks: (snapshot.weaponAttacks ?? []).filter(attack => available.has(attack.equipmentId)) };
    const view = { ...source, inventory, computed_snapshot_json: JSON.stringify({ ...snapshot, ...updates }), ...(source.derived ? { derived: { ...source.derived, snapshot: { ...source.derived.snapshot, ...updates } } } : {}) };
    projectedViews.set(view, source); return view;
  }
  const form = shape.form;
  const snapshot = source.derived?.snapshot ?? parseCombatJson<Partial<ComputedCharacterSnapshot>>(source.computed_snapshot_json, {});
  const baseScores = snapshot.abilityScores ?? { ...parseCombatJson<AbilityScores>(source.ability_scores_json, form.abilityScores), ...parseCombatJson<Partial<AbilityScores>>(source.custom_ability_scores_json, {}) };
  const abilityScores: AbilityScores = { ...baseScores, str: form.abilityScores.str, dex: form.abilityScores.dex, con: form.abilityScores.con };
  const mod = (key: AbilityKey) => Math.floor((abilityScores[key] - 10) / 2);
  const abilityModifiers: AbilityScores = { str: mod('str'), dex: mod('dex'), con: mod('con'), int: mod('int'), wis: mod('wis'), cha: mod('cha') };
  const skills = Object.keys(checkSkillInfo) as Array<keyof typeof checkSkillInfo>;
  const skillProficiencies = [...new Set([...(snapshot.skillProficiencies ?? parseCombatJson<string[]>(source.skill_prof_json, [])), ...skills.filter(key => form.proficiencies[`skill-${key}`] !== undefined)])];
  const savingThrowProficiencies = [...new Set([...(snapshot.savingThrowProficiencies ?? parseCombatJson<AbilityKey[]>(source.saving_throw_prof_json, [])), ...(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).filter(key => form.proficiencies[`saving-throw-${key}`] !== undefined)])];
  const skillBonuses = Object.fromEntries(skills.map(key => [key, abilityCheckBonus(source, checkSkillInfo[key][0], key).bonus]));
  const worn = inventory.filter(item => item.quantity > 0 && item.is_equipped);
  const shield = worn.some(item => item.equipment_id === 'shield' || item.subcategory?.toLowerCase() === 'shield');
  const armorItem = worn.find(item => item.category === 'armor' && item.equipment_id !== 'shield' && item.subcategory?.toLowerCase() !== 'shield');
  const armor = armorItem ? equipmentData(armorItem) : null;
  const armorChoices = [calculateArmorClass(armor, shield, abilityModifiers.dex, abilityModifiers.con, abilityModifiers.wis,
    hasCombatFeature(source, 'barbarian', 1, 'barbarian-unarmored-defense'), hasCombatFeature(source, 'monk', 1, 'monk-unarmored-defense'))];
  if (form.armorClassType === 'natural' || !armor) armorChoices.push(form.armorClass + (shield ? 2 : 0));
  if (!armor && ownsSorcererOriginFeature(source, 'draconic', 1, 'draconic-resilience')) armorChoices.push(13 + abilityModifiers.dex + (shield ? 2 : 0));
  const shieldBonus = worn.find(item => item.equipment_id === 'shield' || item.subcategory?.toLowerCase() === 'shield');
  const armorClass = Math.max(...armorChoices) + infusionArmorBonus(source) + (equipmentEnhancement(shieldBonus?.equipment_id)?.bonus ?? 0);
  const speeds = druidMovement(source, lookup)!;
  const equippedView = { ...source, inventory };
  const monkDie = martialArtsAvailable(equippedView, lookup) ? martialArtsDie(classLevel(source, 'monk')) : 0;
  const soleWeapon = equippedWeaponCount(equippedView, lookup) === 1;
  const weaponAttacks = inventory.filter(item => item.quantity > 0 && item.category === 'weapon' && item.equipment_id).map(item => {
    const weapon = equipmentData(item);
    return calculateWeaponAttackProfile(weapon, abilityModifiers, snapshot.proficiencyBonus ?? combatProficiency(source),
      snapshot.weaponProficiencies ?? parseCombatJson<string[]>(source.weapon_prof_json, []), !!item.is_equipped, monkDie,
      duelingDamage(weapon, 'one', soleWeapon && !!item.is_equipped, characterFightingStyles(source).dueling));
  });
  const oldDex = Math.floor(((baseScores.dex ?? 10) - 10) / 2);
  const initiative = (source.derived?.defaults.initiative ?? snapshot.initiative ?? oldDex) - oldDex + abilityModifiers.dex;
  const overrides = { ...parseCombatJson<Record<string, number>>(source.custom_overrides_json, {}) };
  for (const key of ['armorClass', 'speed', 'initiative', 'maxHp']) delete overrides[key];
  const updates = { size: form.size, abilityScores, abilityModifiers, skillProficiencies, savingThrowProficiencies, skillBonuses,
    armorClass, speed: speeds.walk, initiative, maxHp: form.maxHp, weaponAttacks, totalWeight, carryingCapacity: form.abilityScores.str * 15 * ({ Tiny: 0.5, Small: 1, Medium: 1, Large: 2, Huge: 4, Gargantuan: 8 }[form.size]),
    visions: Object.keys(form.senses).filter(key => key !== 'passive_perception'),
    resistances: [...new Set([...(snapshot.resistances ?? []), ...form.resistances.filter(type => !type.includes(' '))])],
  };
  const view: CharacterRecord = { ...source, current_hp: shape.currentHp, max_hp: form.maxHp, life_status: 'alive', death_save_successes: 0, death_save_failures: 0,
    hit_dice_used: shape.hitDiceUsed, hit_dice_pools_json: JSON.stringify({ [`wild-shape:${form.id}`]: { die: form.hitDice.sides, total: form.hitDice.count, used: shape.hitDiceUsed } }),
    ability_scores_json: JSON.stringify(abilityScores), custom_ability_scores_json: null,
    skill_prof_json: JSON.stringify(skillProficiencies), saving_throw_prof_json: JSON.stringify(savingThrowProficiencies),
    custom_overrides_json: JSON.stringify(overrides), computed_snapshot_json: JSON.stringify({ ...snapshot, ...updates }),
    inventory,
    ...(source.derived ? { derived: { ...source.derived, snapshot: { ...source.derived.snapshot, ...updates } } } : {}),
  };
  projectedViews.set(view, source);
  return view;
}

export function druidMovement(character: CharacterRecord, lookup?: (id: string) => EquipmentData | null) {
  const state = readCombatState(character.combat_state_json).classState;
  if (state.polymorph) return { ...state.polymorph.form.speeds };
  const shape = state.druid.shape;
  const form = shape?.form;
  if (!form) return null;
  const worn = druidEquipmentInventory(originalDruidCharacter(character)).filter(item => item.quantity > 0 && item.is_equipped).map(item => equipmentData(item, lookup));
  const shield = worn.some(item => item.id === 'shield' || item.subcategory?.toLowerCase() === 'shield');
  const armor = worn.find(item => item.category === 'armor' && item.id !== 'shield' && item.subcategory?.toLowerCase() !== 'shield');
  const heavy = armor?.subcategory?.toLowerCase() === 'heavy';
  const armorPenalty = armor && (armor.str_minimum ?? 0) > form.abilityScores.str ? 10 : 0;
  const monk = !armor && !shield && hasCombatFeature(character, 'monk', 2, 'unarmored-movement-1', 'unarmored-movement-2') ? 10 + 5 * Math.floor((classLevel(character, 'monk') - 2) / 4) : 0;
  const bonus = monk + (!heavy && hasCombatFeature(character, 'barbarian', 5, 'fast-movement') ? 10 : 0);
  return Object.fromEntries(Object.entries(form.speeds).map(([key, speed]) => [key, speed ? Math.max(0, speed + bonus - armorPenalty - (shape?.freeze ? 20 : 0)) : 0])) as typeof form.speeds;
}

function equipmentData(item: CharacterRecord['inventory'][number], lookup?: (id: string) => EquipmentData | null): EquipmentData {
  return (item.equipment_id ? lookup?.(item.equipment_id) : null) ?? {
    id: item.equipment_id ?? '', name_en: item.name_en ?? item.custom_name ?? '', name_zh: item.name_zh ?? null,
    category: item.category ?? '', subcategory: item.subcategory ?? null, cost_cp: 0, weight: item.weight ?? 0,
    damage_dice: item.damage_dice ?? null, damage_type_id: item.damage_type_id ?? null, properties_json: item.properties_json ?? null,
    weapon_range_json: item.weapon_range_json, armor_class: item.armor_class ?? null, dex_bonus_max: item.dex_bonus_max ?? null,
    stealth_disadvantage: item.stealth_disadvantage ?? 0, str_minimum: item.str_minimum ?? 0,
  };
}
