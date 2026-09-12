import { expireGlimmer } from './infiltrator-glimmer.js';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';
import { arcaneArmor, arcaneArmorTools, ownsArmorerFeature, requireArmorAction } from './arcane-armor.js';
import { ARMOR_MODEL } from './arcane-armor-state.js';
import { inventoryItemKey } from './inventory-identity.js';
import { CharacterRuntimeError } from './character-runtime.js';
import type { CombatWeapon } from './weapon-combat.js';
export const THUNDER_GAUNTLETS = 'armorer:thunder-gauntlets';
export const LIGHTNING_LAUNCHER = 'armorer:lightning-launcher';
export const LIGHTNING_EXTRA = 'armorer:launcher-extra';
export const armorWeapons: CombatWeapon[] = [
  {id: THUNDER_GAUNTLETS, name_en: 'Thunder Gauntlets', name_zh: '雷霆战拳', category: 'weapon', subcategory: 'Simple Melee', damage_dice: '1d8', damage_type_id: 'thunder', properties_json: '[]'},
  {id: LIGHTNING_LAUNCHER, name_en: 'Lightning Launcher', name_zh: '闪电发射器', category: 'weapon', subcategory: 'Simple Ranged', damage_dice: '1d6', damage_type_id: 'lightning', properties_json: '[]'},
];
export const armorWeaponById = (id: string) => armorWeapons.find(w => w.id === id);
export function activeArmorModel(c: CharacterRecord, combat = readCombatState(c.combat_state_json)) {
  return ownsArmorerFeature(c, ARMOR_MODEL) ? arcaneArmor(c, combat)?.armor ?? null : null;
}
export const availableArmorWeapons = (c: CharacterRecord, combat = readCombatState(c.combat_state_json)) => {
  const model = activeArmorModel(c, combat)?.model;
  return model ? armorWeapons.filter(w => w.id === (model === 'guardian' ? THUNDER_GAUNTLETS : LIGHTNING_LAUNCHER)) : [];
};
export function chooseArmorModel(c: CharacterRecord, combat: CombatState, selection: {armorId: string; model: 'guardian' | 'infiltrator'; launcher: 'chest' | 'fist'; toolKey: string; restId?: string}) {
  requireArmorAction(c, combat);
  const armor = arcaneArmor(c, combat, false)?.armor;
  if (!ownsArmorerFeature(c, ARMOR_MODEL) || !armor || armor.id !== selection.armorId) throw new CharacterRuntimeError('Choose your actual Arcane Armor model');
  if (!arcaneArmorTools(c, combat).some(i => inventoryItemKey(i) === selection.toolKey)) throw new CharacterRuntimeError('Hold available smith’s tools to customize armor');
  const state = combat.classState.artificer.arcaneArmor;
  if (armor.model && (!state.restId || selection.restId !== state.restId)) throw new CharacterRuntimeError('Change an existing model when finishing a short or long rest');
  if (armor.model === selection.model && (armor.model === 'guardian' || armor.launcher === selection.launcher)) throw new CharacterRuntimeError('The armor already has this model');
  armor.model = selection.model; armor.launcher = selection.launcher; state.restId = null;
  return armor;
}
export function expireArmorThunder(combat: CombatState) {
  expireGlimmer(combat);
  for (const effect of combat.classState.artificer.arcaneArmor.thunder) effect.active = false;
}
