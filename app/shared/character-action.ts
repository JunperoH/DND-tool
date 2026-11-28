import type { CharacterRuntimeAction, ResourceReset } from './character-runtime.js';
import type { InventoryItemDetails } from './magic-equipment.js';
import type { ClassCombatCommand } from './class-combat.js';

export const CHARACTER_OVERRIDE_KEYS = [
  'armorClass',
  'speed',
  'initiative',
  'maxHp',
  'proficiencyBonus',
] as const;

export type CharacterOverrideKey = typeof CHARACTER_OVERRIDE_KEYS[number];

export type CharacterAction = CharacterRuntimeAction | ClassCombatCommand
  | {
    type: 'configureResource';
    resourceId: string;
    name?: string;
    max: number;
    reset: ResourceReset;
  }
  | { type: 'removeResource'; resourceId: string }
  | { type: 'setCurrency'; gold: number; silver: number; copper: number }
  | { type: 'adjustCurrency'; direction: 'income' | 'expense'; gold: number; silver: number; copper: number }
  | {
    type: 'addInventory';
    itemDetails?: InventoryItemDetails | null;
    equipmentId?: string;
    customName?: string;
    customWeight?: number | null;
    quantity: number;
    notes?: string;
  }
  | {
    type: 'updateInventory';
    equipmentId?: string | null;
    itemDetails?: InventoryItemDetails | null;
    itemId: number;
    customName?: string | null;
    customWeight?: number | null;
    quantity?: number;
    isEquipped?: boolean;
    notes?: string | null;
  }
  | { type: 'removeInventory'; itemId: number }
  | { type: 'setOverride'; key: CharacterOverrideKey; value: number }
  | { type: 'resetOverride'; key: CharacterOverrideKey };
