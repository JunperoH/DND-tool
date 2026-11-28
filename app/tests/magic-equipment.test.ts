import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { readFileSync } from 'node:fs';
import { equipmentRule } from '../server/equipment-rules.js';
import { calculateWeaponAttackProfile } from '../src/engine/equipment.js';
import { isMonkWeapon } from '../shared/martial-arts.js';
import { weaponGripDice } from '../shared/weapon-styles.js';
import { infusionItemEligible } from '../shared/artificer-infusions.js';
import { enhancedEquipmentId, equipmentEnhancement, matchesEquipmentSearch } from '../shared/magic-equipment.js';

const SQL = await initSqlJs();
const db = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
try {
  const weapon = equipmentRule(db, enhancedEquipmentId('longsword', 2))!;
  const mods = { str: -1, dex: 2, con: 3, int: 1, wis: 3, cha: 4 };
  const proficient = calculateWeaponAttackProfile(weapon, mods, 3, ['longsword']);
  assert.equal(proficient.proficient, true, 'A magic longsword keeps the base longsword proficiency');
  assert.equal(proficient.attackBonus, 4);
  assert.equal(proficient.damageBonus, 1);
  const untrained = calculateWeaponAttackProfile(weapon, mods, 3, []);
  assert.equal(untrained.attackBonus, 1, 'Magic does not grant proficiency');
  assert.equal(untrained.damageBonus, 1);
  assert.equal(weapon.damage_dice, '1d8');
  assert.equal(weaponGripDice(weapon, 'two', 'melee'), '1d10');
  assert.equal(matchesEquipmentSearch(weapon, '+2 长剑'), true);
  assert.equal(matchesEquipmentSearch(weapon, '长剑+2'), true);
  assert.equal(matchesEquipmentSearch(weapon, '+1 长剑'), false);
  assert.equal(weapon.weight, equipmentRule(db, 'longsword')!.weight);
  assert.equal(equipmentRule(db, 'enhanced:shield:1')!.armor_class, 3);
  assert.equal(equipmentRule(db, 'enhanced:scale-mail:2')!.armor_class, 16);
  assert.equal(equipmentRule(db, 'enhanced:backpack:2'), null);
  assert.equal(equipmentEnhancement('enhanced:longsword:0'), null);
  assert.equal(equipmentEnhancement('enhanced:longsword:11'), null);
  assert.equal(isMonkWeapon(equipmentRule(db, 'enhanced:shortsword:2')!), true);
  assert.equal(infusionItemEligible({ equipment_id: weapon.id, category: 'weapon', subcategory: weapon.subcategory, quantity: 1, is_equipped: 0 }, 'enhanced-weapon'), false);
  assert.equal(infusionItemEligible({ equipment_id: 'longsword', category: 'weapon', subcategory: weapon.subcategory, quantity: 1, is_equipped: 0,
    item_details_json: '{"magical":true}' }, 'enhanced-weapon'), false, 'DM magic items cannot receive a nonmagical-item infusion');
  console.log('PASS: magic equipment proficiency, arithmetic, inherited properties, shields/armor, validation, monk weapons and infusion eligibility');
} finally { db.close(); }
