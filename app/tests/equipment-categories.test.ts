import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import initSqlJs from 'sql.js';
import {
  equipmentCategoryLabel,
  filterEquipmentByCategory,
} from '../src/lib/equipment-categories.js';

const equipment = [
  { id: 'club', category: 'weapon', subcategory: 'Simple Melee' },
  { id: 'shortbow', category: 'weapon', subcategory: 'Simple Ranged' },
  { id: 'battleaxe', category: 'weapon', subcategory: 'Martial Melee' },
  { id: 'longbow', category: 'weapon', subcategory: 'Martial Ranged' },
  { id: 'lute', category: 'tools', subcategory: 'Musical Instrument' },
  { id: 'dice-set', category: 'tools', subcategory: 'Gaming Sets' },
  { id: 'smiths-tools', category: 'tools', subcategory: "Artisan's Tools" },
  { id: 'navigators-tools', category: 'tools', subcategory: 'Other Tools' },
  { id: 'crystal', category: 'adventuring-gear', subcategory: null },
  { id: 'orb', category: 'adventuring-gear', subcategory: null },
  { id: 'sprig-of-mistletoe', category: 'adventuring-gear', subcategory: null },
  { id: 'totem', category: 'adventuring-gear', subcategory: null },
  { id: 'amulet', category: 'adventuring-gear', subcategory: null },
  { id: 'emblem', category: 'adventuring-gear', subcategory: null },
  { id: 'backpack', category: 'adventuring-gear', subcategory: null },
  { id: 'horse-riding', category: 'mounts-and-vehicles', subcategory: null },
];

const classCategoryExpectations: Record<string, string[]> = {
  'arcane-foci': ['crystal', 'orb'],
  'druidic-foci': ['sprig-of-mistletoe', 'totem'],
  'holy-symbols': ['amulet', 'emblem'],
  'martial-melee-weapons': ['battleaxe'],
  'martial-weapons': ['battleaxe', 'longbow'],
  'musical-instruments': ['lute'],
  'simple-melee-weapons': ['club'],
  'simple-weapons': ['club', 'shortbow'],
};

for (const [category, expectedIds] of Object.entries(classCategoryExpectations)) {
  assert.notEqual(
    equipmentCategoryLabel(category),
    category,
    `${category} must have a translated display label`,
  );
  assert.deepEqual(
    filterEquipmentByCategory(equipment, category).map((item) => item.id),
    expectedIds,
    `${category} must resolve to the correct concrete equipment`,
  );
}

assert.deepEqual(
  filterEquipmentByCategory(equipment, 'artisans-tools').map((item) => item.id),
  ['smiths-tools'],
);
assert.deepEqual(
  filterEquipmentByCategory(equipment, 'gaming-sets').map((item) => item.id),
  ['dice-set'],
);
assert.deepEqual(
  filterEquipmentByCategory(equipment, 'tools').map((item) => item.id),
  ['lute', 'dice-set', 'smiths-tools', 'navigators-tools'],
);
assert.deepEqual(
  filterEquipmentByCategory(equipment, 'mounts-and-vehicles').map((item) => item.id),
  ['horse-riding'],
);

// Audit the generated database, so a newly imported class category cannot
// silently fall back to a raw SRD identifier or an empty picker.
const SQL = await initSqlJs();
const dbPath = resolve(process.cwd(), '..', 'data', 'generated', 'dnd5e.db');
const db = new SQL.Database(new Uint8Array(readFileSync(dbPath)));
const classRows = db.exec(
  'SELECT id, starting_equipment_json FROM classes ORDER BY id',
)[0];
const equipmentRows = db.exec(
  'SELECT id, category, subcategory FROM equipment ORDER BY id',
)[0];

const databaseEquipment = equipmentRows.values.map(([id, category, subcategory]) => ({
  id: String(id),
  category: String(category),
  subcategory: subcategory === null ? null : String(subcategory),
}));
const categoriesByClass = new Map<string, Set<string>>();

function collectCategoryIds(value: unknown, result: Set<string>) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectCategoryIds(item, result));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (key === 'category' && typeof child === 'string') result.add(child);
    collectCategoryIds(child, result);
  }
}

for (const [classIdValue, startingEquipmentJson] of classRows.values) {
  const categoryIds = new Set<string>();
  collectCategoryIds(JSON.parse(String(startingEquipmentJson)), categoryIds);
  categoriesByClass.set(String(classIdValue), categoryIds);
}

const auditedCategoryIds = new Set(
  [...categoriesByClass.values()].flatMap((ids) => [...ids]),
);
assert.deepEqual(
  [...auditedCategoryIds].sort(),
  Object.keys(classCategoryExpectations).sort(),
  'the category audit must cover every current class starting-equipment category',
);

for (const [classId, categoryIds] of categoriesByClass) {
  for (const categoryId of categoryIds) {
    assert.notEqual(
      equipmentCategoryLabel(categoryId),
      categoryId,
      `${classId}: ${categoryId} has no translated label`,
    );
    assert.ok(
      filterEquipmentByCategory(databaseEquipment, categoryId).length > 0,
      `${classId}: ${categoryId} has no concrete equipment choices`,
    );
  }
}
db.close();

console.log('equipment category tests passed');
