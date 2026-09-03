// ============================================================
// End-to-end test for the 3 fixes
// - Race default bonuses (verify fetchDefaultRacialBonuses output)
// - Multi-class save (verify totalLevel persists)
// - Category equipment save (verify the JSON shape is parseable)
// ============================================================
import assert from 'node:assert/strict';
import { buildCharacter } from '../src/engine/character-builder.ts';
import type {
  BackgroundData,
  ClassData,
  ClassFeatureData,
  EquipmentData,
  FeatData,
  RaceData,
  RaceTraitData,
  RuleDataProvider,
  SkillData,
  SpellData,
  SubclassData,
  SubraceData,
} from '../src/engine/types.ts';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:3001/api';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST ${path}: ${res.status} - ${text}`);
  }
  return res.json() as Promise<T>;
}

async function putJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PUT ${path}: ${res.status} - ${text}`);
  }
  return res.json() as Promise<T>;
}

interface RaceSummary {
  id: string;
  name_zh: string | null;
  ability_bonuses_json: string | null;
  subraces: { id: string; ability_bonuses_json: string | null }[];
}

interface ClassSummary {
  id: string;
  name_zh: string | null;
  spellcasting_type: string | null;
  spellcasting_ability_id: string | null;
  skill_count: number;
  skill_options_json: string | null;
  starting_equipment_json: string | null;
  choices?: {
    id: string;
    choose_count: number;
    options: { option_type: string; option_id: string }[];
  }[];
}

interface BackgroundSummary {
  id: string;
  choices?: {
    id: string;
    choose_count: number;
  }[];
}

interface CharacterRecord {
  id: number;
  name: string;
  class_id: string | null;
  subclass_id: string | null;
  level: number;
  ability_scores_json: string;
  skill_prof_json: string | null;
  tool_prof_json: string | null;
  language_json: string | null;
  current_hp: number | null;
  temp_hp: number;
  hit_dice_used: number;
  spellcasting_ability_id: string | null;
  spell_slots_total_json: string | null;
  spell_slots_used_json: string | null;
  custom_overrides_json: string | null;
  gold: number;
  silver: number;
  copper: number;
  classes: {
    class_id: string;
    level: number;
    subclass_id: string | null;
    hit_die_rolls: string | null;
  }[];
  levelChoices: {
    class_id: string;
    level: number;
    choice_type: 'asi' | 'feat';
    ability_scores_json: string | null;
    feat_id: string | null;
  }[];
  features: { feature_id: string | null; name: string; source_type: string | null }[];
  ruleChoices: {
    choice_id: string;
    option_type: string;
    option_id: string;
    owner_type: string | null;
    class_id: string | null;
  }[];
  spells: {
    spell_id: string;
    is_prepared: number;
    is_always_prepared: number;
  }[];
  inventory: { equipment_id: string; quantity: number }[];
}

let passed = 0;
let failed = 0;
function test(name: string, fn: () => Promise<void> | void) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  PASS ${name}`);
    })
    .catch((err) => {
      failed++;
      console.error(`  FAIL ${name}: ${err.message}`);
    });
}

// ============================================================
// 1) Racial bonus defaults
// ============================================================
console.log('\n=== Racial Bonus Defaults ===');

const races = await getJson<RaceSummary[]>('/races');

function parseBonuses(raw: string | null): { ability: string; bonus: number }[] {
  if (!raw) return [];
  try { return JSON.parse(raw); } catch { return []; }
}

function mergeBonuses(raceId: string, subraceId?: string) {
  const race = races.find((r) => r.id === raceId);
  if (!race) return [];
  const rb = parseBonuses(race.ability_bonuses_json);
  const sub = subraceId ? race.subraces.find((s) => s.id === subraceId) : null;
  const sb = sub ? parseBonuses(sub.ability_bonuses_json) : [];
  const merged: Record<string, number> = {};
  for (const { ability, bonus } of [...rb, ...sb]) {
    merged[ability] = (merged[ability] ?? 0) + bonus;
  }
  return merged;
}

await test('Elf base: +2 DEX', () => {
  const b = mergeBonuses('elf');
  assert.deepEqual(b, { dex: 2 });
});

await test('High Elf: +2 DEX, +1 INT', () => {
  const b = mergeBonuses('elf', 'high-elf');
  assert.deepEqual(b, { dex: 2, int: 1 });
});

await test('Human: +1 to all 6 abilities', () => {
  const b = mergeBonuses('human');
  assert.deepEqual(b, { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 });
});

await test('Tiefling: +1 INT, +2 CHA', () => {
  const b = mergeBonuses('tiefling');
  assert.deepEqual(b, { int: 1, cha: 2 });
});

await test('Half-Orc: +2 STR, +1 CON', () => {
  const b = mergeBonuses('half-orc');
  assert.deepEqual(b, { str: 2, con: 1 });
});

await test('Hill Dwarf: +2 CON, +1 WIS (subrace stacks)', () => {
  const b = mergeBonuses('dwarf', 'hill-dwarf');
  assert.deepEqual(b, { con: 2, wis: 1 });
});

// ============================================================
// 2) Class starting equipment — find category options
// ============================================================
console.log('\n=== Starting Equipment — Category Options ===');

const classes = await getJson<ClassSummary[]>('/classes');
const bardDetail = await getJson<ClassSummary>('/classes/bard');
const backgrounds = await getJson<BackgroundSummary[]>('/backgrounds');

await test('Bard API exposes stable skill and instrument choices', () => {
  const skillChoice = bardDetail.choices?.find(
    (choice) => choice.id === 'choice--creation--class--bard--skills',
  );
  const toolChoice = bardDetail.choices?.find(
    (choice) => choice.id === 'choice--creation--class--bard--tools',
  );
  assert.equal(skillChoice?.choose_count, 3);
  assert.equal(skillChoice?.options.length, 18);
  assert.equal(toolChoice?.choose_count, 3);
  assert.equal(toolChoice?.options.length, 10);
});

await test('Background API exposes Sage two-language choice', () => {
  const sage = backgrounds.find((background) => background.id === 'sage');
  const choice = sage?.choices?.find(
    (item) => item.id === 'choice--creation--background--sage--languages',
  );
  assert.equal(choice?.choose_count, 2);
});

function containsCategory(value: unknown, expected?: string): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => containsCategory(item, expected));
  }
  if (typeof value !== 'object' || value === null) return false;

  const record = value as Record<string, unknown>;
  if (
    typeof record.category === 'string'
    && (expected === undefined || record.category === expected)
  ) {
    return true;
  }
  return Object.values(record).some((item) => containsCategory(item, expected));
}

function findClassesWithCategoryOpts() {
  const out: { classId: string; className: string; options: unknown[] }[] = [];
  for (const cls of classes) {
    if (!cls.starting_equipment_json) continue;
    try {
      const data = JSON.parse(cls.starting_equipment_json);
      const opts = data.options ?? [];
      const catOpts = opts.filter((option: unknown) => containsCategory(option));
      if (catOpts.length > 0) {
        out.push({ classId: cls.id, className: cls.name_zh ?? cls.id, options: catOpts });
      }
    } catch { /* skip */ }
  }
  return out;
}

const classesWithCat = findClassesWithCategoryOpts();
console.log(`  ${classesWithCat.length} classes have at least one category-based option:`);
for (const c of classesWithCat) {
  console.log(`    - ${c.className} (${c.classId})`);
}

await test('Cleric has category-based starting equipment option (holy symbol)', () => {
  const cleric = classesWithCat.find((c) => c.classId === 'cleric');
  assert.ok(cleric, 'cleric should have at least one category option');
});

await test('Druid has category-based starting equipment option (druidic focus)', () => {
  const druid = classesWithCat.find((c) => c.classId === 'druid');
  assert.ok(druid, 'druid should have at least one category option');
});

await test('Paladin has category-based starting equipment option (holy symbol)', () => {
  const paladin = classesWithCat.find((c) => c.classId === 'paladin');
  assert.ok(paladin, 'paladin should have at least one category option');
});

await test('Warlock has category-based starting equipment option (any simple weapon)', () => {
  const warlock = classesWithCat.find((c) => c.classId === 'warlock');
  assert.ok(warlock, 'warlock should have at least one category option');
});

await test('Fighter preserves martial-weapon category alternatives', () => {
  const fighter = classesWithCat.find((c) => c.classId === 'fighter');
  assert.ok(fighter, 'fighter should have a martial weapon category option');
  assert.ok(containsCategory(fighter.options, 'martial-weapons'));
});

await test('Wizard preserves arcane-focus category alternative', () => {
  const wizard = classesWithCat.find((c) => c.classId === 'wizard');
  assert.ok(wizard, 'wizard should have an arcane focus category option');
  assert.ok(containsCategory(wizard.options, 'arcane-foci'));
});

// ============================================================
// 3) Simulated full wizard save — multi-class Fighter 3 / Wizard 2
// ============================================================
console.log('\n=== Multi-class Save Flow ===');

const spellSlotsPayload = {
  name: 'TestMageKnight',
  player_name: 'Tester',
  race_id: 'elf',
  subrace_id: 'high-elf',
  background_id: 'sage',
  class_id: 'fighter',
  subclass_id: 'champion',
  level: 5,
  ability_scores_json: JSON.stringify({ str: 10, dex: 15, con: 13, int: 14, wis: 12, cha: 8 }),
  skill_prof_json: JSON.stringify(['acrobatics', 'perception', 'arcana', 'history']),
  tool_prof_json: JSON.stringify(['herbalism-kit']),
  language_json: JSON.stringify(['common', 'elvish', 'draconic']),
  gold: 50,
  silver: 0,
  copper: 0,
  _classes: [
    { class_id: 'fighter', subclass_id: 'champion', level: 3 },
    { class_id: 'wizard', subclass_id: null, level: 2 },
  ],
  _spells: [
    { spell_id: 'mage-hand', is_prepared: 0 },
    { spell_id: 'magic-missile', is_prepared: 0 },
    { spell_id: 'shield', is_prepared: 0 },
  ],
  _inventory: [
    { equipment_id: 'longsword', quantity: 1, is_equipped: 1 },
    { equipment_id: 'chain-mail', quantity: 1, is_equipped: 0 },
  ],
  _features: [
    { feature_id: 'fighting-style-defense', name: '防御', source_type: 'choice' },
    { feature_id: 'spellcasting-wizard', name: '施法', source_type: 'choice' },
  ],
  _rule_choices: [
    {
      choice_id: 'choice--core--fighter-fighting-style--1',
      option_type: 'class_feature',
      option_id: 'fighter-fighting-style-defense',
      owner_type: 'class_feature',
      owner_id: 'fighter-fighting-style',
      class_id: 'fighter',
      level: 1,
      name: '防御',
      metadata_json: '{"group":"fighting-style"}',
    },
    {
      choice_id: 'choice--race-trait--cantrip--0--1',
      option_type: 'spell',
      option_id: 'mage-hand',
      owner_type: 'race_trait',
      owner_id: 'cantrip',
      class_id: null,
      level: 0,
      name: '法师之手',
      metadata_json: '{"level":0,"class_ids":["wizard"]}',
    },
    {
      choice_id: 'choice--creation--class--fighter--skills',
      option_type: 'skill',
      option_id: 'athletics',
      owner_type: 'class',
      owner_id: 'fighter',
      class_id: 'fighter',
      level: 0,
      name: '运动',
      metadata_json: '{"group":"class-skills","ability_id":"str"}',
    },
    {
      choice_id: 'choice--creation--background--sage--languages',
      option_type: 'language',
      option_id: 'draconic',
      owner_type: 'background',
      owner_id: 'sage',
      class_id: null,
      level: 0,
      name: '龙语',
      metadata_json: '{"language_type":"Exotic"}',
    },
  ],
};

const created = await postJson<{ id: number }>('/characters', spellSlotsPayload);
console.log(`  Created character id=${created.id}`);

const fetched = await getJson<CharacterRecord>(`/characters/${created.id}`);

await test('Saved level = total level across all classes (3 + 2 = 5)', () => {
  assert.equal(fetched.level, 5, `expected level 5, got ${fetched.level}`);
});

await test('Both classes persisted to character_classes', () => {
  assert.equal(fetched.classes.length, 2);
  const f = fetched.classes.find((c) => c.class_id === 'fighter');
  const w = fetched.classes.find((c) => c.class_id === 'wizard');
  assert.ok(f && f.level === 3);
  assert.ok(w && w.level === 2);
});

await test('Ability scores JSON round-trips correctly', () => {
  const scores = JSON.parse(fetched.ability_scores_json);
  assert.deepEqual(scores, { str: 10, dex: 15, con: 13, int: 14, wis: 12, cha: 8 });
});

await test('Skills, tools, and languages round-trip correctly', () => {
  assert.deepEqual(
    JSON.parse(fetched.skill_prof_json ?? '[]'),
    ['acrobatics', 'perception', 'arcana', 'history'],
  );
  assert.deepEqual(
    JSON.parse(fetched.tool_prof_json ?? '[]'),
    ['herbalism-kit'],
  );
  assert.deepEqual(
    JSON.parse(fetched.language_json ?? '[]'),
    ['common', 'elvish', 'draconic'],
  );
});

await test('Feature names are real (not storeKey like "fighter/Fighting Style/1")', () => {
  const feats = fetched.features;
  assert.equal(feats.length, 2);
  for (const f of feats) {
    assert.ok(!f.name.includes('/'), `feature name "${f.name}" still contains "/"`);
  }
  assert.equal(feats[0].name, '防御');
  assert.equal(feats[1].name, '施法');
});

await test('Structured rule choice IDs round-trip without loss', () => {
  assert.equal(fetched.ruleChoices.length, 4);
  const classChoice = fetched.ruleChoices.find(
    (choice) => choice.owner_type === 'class_feature',
  );
  assert.ok(classChoice);
  assert.deepEqual(
    {
      choice_id: classChoice.choice_id,
      option_type: classChoice.option_type,
      option_id: classChoice.option_id,
      class_id: classChoice.class_id,
    },
    {
      choice_id: 'choice--core--fighter-fighting-style--1',
      option_type: 'class_feature',
      option_id: 'fighter-fighting-style-defense',
      class_id: 'fighter',
    },
  );
});

await test('Racial rule choice owner and option IDs round-trip without loss', () => {
  const racialChoice = fetched.ruleChoices.find(
    (choice) => choice.owner_type === 'race_trait',
  );
  assert.ok(racialChoice);
  assert.deepEqual(
    {
      choice_id: racialChoice.choice_id,
      option_type: racialChoice.option_type,
      option_id: racialChoice.option_id,
      class_id: racialChoice.class_id,
    },
    {
      choice_id: 'choice--race-trait--cantrip--0--1',
      option_type: 'spell',
      option_id: 'mage-hand',
      class_id: null,
    },
  );
});

await test('Class skill choice uses a stable class-owned choice ID', () => {
  const skillChoice = fetched.ruleChoices.find(
    (choice) => choice.owner_type === 'class',
  );
  assert.ok(skillChoice);
  assert.deepEqual(
    {
      choice_id: skillChoice.choice_id,
      option_type: skillChoice.option_type,
      option_id: skillChoice.option_id,
      class_id: skillChoice.class_id,
    },
    {
      choice_id: 'choice--creation--class--fighter--skills',
      option_type: 'skill',
      option_id: 'athletics',
      class_id: 'fighter',
    },
  );
});

await test('Background language choice retains its background owner', () => {
  const languageChoice = fetched.ruleChoices.find(
    (choice) => choice.owner_type === 'background',
  );
  assert.ok(languageChoice);
  assert.equal(
    languageChoice.choice_id,
    'choice--creation--background--sage--languages',
  );
  assert.equal(languageChoice.option_id, 'draconic');
});

await test('Spells saved', () => {
  assert.equal(fetched.spells.length, 3);
});

await test('Inventory saved', () => {
  assert.equal(fetched.inventory.length, 2);
});

// Cleanup test character
await fetch(`${BASE}/characters/${created.id}`, { method: 'DELETE' });
console.log(`  Cleaned up test character id=${created.id}`);

// ============================================================
// 4) Wizard-equipment save with category-selected items
// ============================================================
console.log('\n=== Category Equipment Save ===');

const equipment = await getJson<{ id: string; name_zh: string | null; name_en: string; category: string }[]>('/equipment');
const adventuringGear = equipment.filter((e) => e.category === 'adventuring-gear');
console.log(`  Adventuring gear count: ${adventuringGear.length}`);

// ============================================================
// 4b) SRD category → equipment table mapping (for sub-picker)
// ============================================================
console.log('\n=== SRD Category → Equipment Mapping ===');

const weapons = equipment.filter((e) => e.category === 'weapon');
const simpleWeapons = weapons.filter(
  (w) => (w.subcategory ?? '').startsWith('Simple'),
);
const martialWeapons = weapons.filter(
  (w) => (w.subcategory ?? '').startsWith('Martial'),
);
console.log(`  Simple weapons: ${simpleWeapons.length}`);
console.log(`  Martial weapons: ${martialWeapons.length}`);
console.log('  Sample simple:', simpleWeapons.slice(0, 3).map((w) => w.name_en).join(', '));
console.log('  Sample martial:', martialWeapons.slice(0, 3).map((w) => w.name_en).join(', '));

await test('Simple weapons filter finds >= 5 items', () => {
  assert.ok(simpleWeapons.length >= 5, `only ${simpleWeapons.length} simple weapons`);
});

await test('Martial weapons filter finds >= 5 items', () => {
  assert.ok(martialWeapons.length >= 5, `only ${martialWeapons.length} martial weapons`);
});

await test('Simple and martial sets do not overlap', () => {
  const simpleIds = new Set(simpleWeapons.map((w) => w.id));
  const overlap = martialWeapons.filter((w) => simpleIds.has(w.id));
  assert.equal(overlap.length, 0, `unexpected overlap: ${overlap.map((w) => w.id).join(',')}`);
});

const categorySave = await postJson<{ id: number }>('/characters', {
  name: 'CategoryPickerTest',
  player_name: 'Tester',
  race_id: 'human',
  class_id: 'cleric',
  subclass_id: 'life',
  level: 1,
  ability_scores_json: JSON.stringify({ str: 10, dex: 10, con: 13, int: 10, wis: 15, cha: 12 }),
  skill_prof_json: JSON.stringify(['history', 'insight']),
  gold: 100,
  silver: 0,
  copper: 0,
  _classes: [{ class_id: 'cleric', subclass_id: 'life', level: 1 }],
  _inventory: [
    { equipment_id: adventuringGear[0].id, quantity: 1, is_equipped: 0 },
    { equipment_id: adventuringGear[1].id, quantity: 1, is_equipped: 0 },
    { equipment_id: adventuringGear[2].id, quantity: 1, is_equipped: 0 },
    { equipment_id: adventuringGear[3].id, quantity: 1, is_equipped: 0 },
    { equipment_id: adventuringGear[4].id, quantity: 1, is_equipped: 0 },
  ],
  _features: [],
  _spells: [],
});

const fetchedCat = await getJson<CharacterRecord>(`/characters/${categorySave.id}`);
await test('Category-picked items all saved to inventory', () => {
  assert.equal(fetchedCat.inventory.length, 5);
});

await fetch(`${BASE}/characters/${categorySave.id}`, { method: 'DELETE' });

// ============================================================
// 5) Spell slot pools — regular and pact must stay separate
// ============================================================
console.log('\n=== Spell Slot Pools (Pact vs Regular) ===');

// Re-implement the wizard's split logic by hitting the engine functions.
// We import them via dynamic import so this test stays self-contained.
const engine = await import('../src/engine/spell-slots.ts');

const { calculateMulticlassSpellSlots, calculatePactSlots, splitSpellSlotPools } = engine;

await test('splitSpellSlotPools returns the two pools as separate fields', () => {
  const regular = [4, 3, 2, 0, 0, 0, 0, 0, 0];
  const pact = { slots: 2, slotLevel: 3 };
  const pools = splitSpellSlotPools(regular, pact);
  assert.deepEqual(pools.regular, [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(pools.pact, pact);
});

await test('splitSpellSlotPools handles null pact (no warlock)', () => {
  const regular = [4, 3, 2, 0, 0, 0, 0, 0, 0];
  const pools = splitSpellSlotPools(regular, null);
  assert.deepEqual(pools.regular, [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.equal(pools.pact, null);
});

await test('splitSpellSlotPools does NOT merge pact into regular', () => {
  // This is the regression test for the original bug.
  // Without the helper, the previous SpellStep code did:
  //   combined[2] += 2   → [4, 3, 4, 0, 0, 0, 0, 0, 0]   (wrong!)
  // The helper must keep them on separate keys.
  const regular = [4, 3, 2, 0, 0, 0, 0, 0, 0];
  const pact = { slots: 2, slotLevel: 3 };
  const pools = splitSpellSlotPools(regular, pact);
  assert.equal(pools.regular[2], 2, 'regular[3rd] must NOT include pact slots');
  assert.equal(pools.pact?.slots, 2);
});

await test('Cleric5/Warlock5 multiclass: regular & pact pools stay separate', () => {
  // PHB p.164: warlock pact magic is NEVER added to multiclass spell slots
  // Cleric5 (full caster, effective level 5) → [4,3,2,0,0,0,0,0,0]
  // Warlock5 (pact only) → 2 slots at 3rd level
  const regular = calculateMulticlassSpellSlots(5);
  const pact = calculatePactSlots(5);
  const pools = splitSpellSlotPools(regular, pact);

  assert.deepEqual(pools.regular, [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(pools.pact, { slots: 2, slotLevel: 3 });
  // Critical: regular pool unchanged (no pact contamination)
  assert.equal(pools.regular[2], 2);
  assert.equal(pools.regular[3], 0);
});

await test('Warlock-only Lv5: regular empty, pact = {2 slots @ 3rd}', () => {
  // When character is warlock only, regular pool should be empty (no multiclass)
  // and pact is the only source of slots
  const regular: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const pact = calculatePactSlots(5);
  const pools = splitSpellSlotPools(regular, pact);

  assert.ok(pools.regular.every((s) => s === 0));
  assert.deepEqual(pools.pact, { slots: 2, slotLevel: 3 });
});

await test('Warlock Lv11: pact upgrades to {3 slots @ 5th}', () => {
  const pact = calculatePactSlots(11);
  assert.deepEqual(pact, { slots: 3, slotLevel: 5 });
});

await test('Wizard20: regular pool full [4,3,3,3,3,2,2,1,1], pact null', () => {
  const regular = calculateMulticlassSpellSlots(20);
  const pools = splitSpellSlotPools(regular, null);
  assert.deepEqual(pools.regular, [4, 3, 3, 3, 3, 2, 2, 1, 1]);
  assert.equal(pools.pact, null);
});

// ============================================================
// 6) SpellStep & ClassStep engine tests (Wave 2 Task 16)
// ============================================================
console.log('\n=== SpellStep & ClassStep Engine Tests ===');

await test('Eldritch Knight Lv7 cantrip count = 2', async () => {
  const { getCantripCount } = await import('../src/engine/spell-slots.ts');
  assert.equal(getCantripCount('fighter', 7, 'eldritch-knight'), 2);
  assert.equal(getCantripCount('fighter', 7, 'champion'), 0);
});

await test('Eldritch Knight Lv7 gets correct spell slots via getSingleClassSlots', async () => {
  const { getSingleClassSlots } = await import('../src/engine/spell-slots.ts');
  const ekClassData = {
    id: 'fighter',
    name_en: 'Fighter',
    name_zh: null,
    hit_die: 10,
    spellcasting_ability_id: 'int',
    spellcasting_type: 'tertiary',
    saving_throws_json: null,
    armor_prof_json: null,
    weapon_prof_json: null,
    tool_prof_desc_zh: null,
    skill_count: 2,
    skill_options_json: null,
    multiclass_prereq_json: null,
  };
  // EK Lv7 class table: four 1st-level and two 2nd-level slots.
  const slots = getSingleClassSlots(ekClassData, 7);
  assert.deepEqual(slots, [4, 2, 0, 0, 0, 0, 0, 0, 0]);
});

await test('SPELLCASTING_ABILITY_MAP paladin = cha', async () => {
  const { SPELLCASTING_ABILITY_MAP } = await import('../src/engine/spell-slots.ts');
  assert.equal(SPELLCASTING_ABILITY_MAP.paladin, 'cha');
});

await test('getSpellsPerLevelLimit does not cap prepared spells by slot count', async () => {
  const { getSpellsPerLevelLimit } = await import('../src/engine/spell-slots.ts');
  // Cleric Lv12 full caster slots = [4,3,3,3,2,1,0,0,0]
  const slots = [4, 3, 3, 3, 2, 1, 0, 0, 0];
  const limits = getSpellsPerLevelLimit(slots);
  assert.equal(limits[5], Infinity);
  assert.equal(limits[0], Infinity);
});

await test('Ranger Lv1 cantrip count = 0 (no casting yet)', async () => {
  const { getCantripCount } = await import('../src/engine/spell-slots.ts');
  assert.equal(getCantripCount('ranger', 1), 0);
});

// ============================================================
// 7) AbilityStep / BackgroundStep / Skills — Wave 3 Task 22
// ============================================================
console.log('\n=== AbilityStep / BackgroundStep / Skills ===');

await test('validatePointBuy rejects 0/27 points', async () => {
  const { validatePointBuy } = await import('../src/engine/ability-scores.ts');
  const result = validatePointBuy({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 });
  assert.equal(result.valid, false);
  assert.equal(result.totalCost, 0);
});

await test('validatePointBuy accepts 27-point standard array', async () => {
  const { validatePointBuy } = await import('../src/engine/ability-scores.ts');
  const result = validatePointBuy({ str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
  assert.equal(result.valid, true);
  assert.equal(result.totalCost, 27);
});

await test('/api/skills returns 18 skills', async () => {
  const skills = await getJson<{ id: string; name_en: string; name_zh: string | null; ability_id: string }[]>('/skills');
  assert.equal(skills.length, 18, `expected 18 skills, got ${skills.length}`);
});

await test('BackgroundStep SKILL_NAME_MAP has all 18 entries with Chinese names', async () => {
  const skills = await getJson<{ id: string; name_en: string; name_zh: string | null }[]>('/skills');
  const requiredIds = [
    'acrobatics', 'animal-handling', 'arcana', 'athletics', 'deception',
    'history', 'insight', 'intimidation', 'investigation', 'medicine',
    'nature', 'perception', 'performance', 'persuasion', 'religion',
    'sleight-of-hand', 'stealth', 'survival',
  ];
  // Every SRD skill must exist and have a Chinese name
  for (const id of requiredIds) {
    const skill = skills.find((s) => s.id === id);
    assert.ok(skill, `missing skill: ${id}`);
    assert.ok(skill.name_zh, `skill "${id}" has no Chinese name`);
  }
});

// ============================================================
// 8) Engine Integration — Saved Characters Have Computed Values
// ============================================================
console.log('\n=== Engine Integration — Saved Computed Values ===');

// 8a) max_hp computed by engine and persisted
await test('Cleric Lv1 CON 13: saved max_hp = 9 (hit_die 8 + CON mod 1)', async () => {
  const { calculateMaxHp } = await import('../src/engine/hit-points.ts');
  const expectedHp = calculateMaxHp(
    [{ classId: 'cleric', level: 1, subclassId: null, hitDieRolls: [] }],
    new Map([['cleric', 8]]),
    { str: 10, dex: 10, con: 13, int: 10, wis: 15, cha: 12 }
  );
  assert.equal(expectedHp, 9, 'engine should compute 9 HP');
  const saved = await postJson<{ id: number }>('/characters', {
    name: 'HpTestCleric',
    race_id: 'human',
    class_id: 'cleric',
    level: 1,
    ability_scores_json: JSON.stringify({ str: 10, dex: 10, con: 13, int: 10, wis: 15, cha: 12 }),
    max_hp: expectedHp,
    _classes: [{ class_id: 'cleric', subclass_id: null, level: 1 }],
    _spells: [],
    _inventory: [],
    _features: [],
  });
  const fetched = await getJson<Record<string, unknown>>(`/characters/${saved.id}`);
  assert.equal(fetched.max_hp, 9);
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

// 8b) spell_slots_total_json persisted for a full caster
await test('Wizard Lv3: saved spell_slots_total_json = [4,2,0,0,0,0,0,0,0]', async () => {
  const { calculateMulticlassSpellSlots } = await import('../src/engine/spell-slots.ts');
  const slots = calculateMulticlassSpellSlots(3);
  assert.deepEqual(slots, [4, 2, 0, 0, 0, 0, 0, 0, 0]);
  const saved = await postJson<{ id: number }>('/characters', {
    name: 'SlotTestWizard',
    race_id: 'elf',
    subrace_id: 'high-elf',
    class_id: 'wizard',
    level: 3,
    ability_scores_json: JSON.stringify({ str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 8 }),
    spell_slots_total_json: JSON.stringify(slots),
    spellcasting_ability_id: 'int',
    _classes: [{ class_id: 'wizard', subclass_id: null, level: 3 }],
    _spells: [
      { spell_id: 'mage-hand', is_prepared: 0 },
      { spell_id: 'magic-missile', is_prepared: 1 },
      { spell_id: 'shield', is_prepared: 1 },
    ],
    _inventory: [],
    _features: [],
  });
  const fetched = await getJson<Record<string, unknown>>(`/characters/${saved.id}`);
  const savedSlots = JSON.parse(fetched.spell_slots_total_json as string);
  assert.deepEqual(savedSlots, slots);
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

// 8c) proficiency_bonus computed by engine and persisted
await test('Fighter Lv5: saved proficiency_bonus = +3', async () => {
  const { calculateProficiencyBonus } = await import('../src/engine/proficiency.ts');
  const pb = calculateProficiencyBonus(5);
  assert.equal(pb, 3, 'level 5 should yield +3 proficiency');
  const saved = await postJson<{ id: number }>('/characters', {
    name: 'ProfTestFighter',
    race_id: 'half-orc',
    class_id: 'fighter',
    level: 5,
    ability_scores_json: JSON.stringify({ str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 }),
    proficiency_bonus: pb,
    _classes: [{ class_id: 'fighter', subclass_id: 'champion', level: 5 }],
    _spells: [],
    _inventory: [],
    _features: [],
  });
  const fetched = await getJson<Record<string, unknown>>(`/characters/${saved.id}`);
  assert.equal(fetched.proficiency_bonus, 3);
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

// 8d) spellcasting_ability_id for paladin matches SPELLCASTING_ABILITY_MAP
await test('Paladin Lv2: saved spellcasting_ability_id = "cha"', async () => {
  const { SPELLCASTING_ABILITY_MAP } = await import('../src/engine/spell-slots.ts');
  assert.equal(SPELLCASTING_ABILITY_MAP.paladin, 'cha');
  const saved = await postJson<{ id: number }>('/characters', {
    name: 'SpellAbiPaladin',
    race_id: 'human',
    class_id: 'paladin',
    level: 2,
    ability_scores_json: JSON.stringify({ str: 15, dex: 10, con: 14, int: 8, wis: 10, cha: 15 }),
    spellcasting_ability_id: 'cha',
    _classes: [{ class_id: 'paladin', subclass_id: null, level: 2 }],
    _spells: [],
    _inventory: [],
    _features: [],
  });
  const fetched = await getJson<Record<string, unknown>>(`/characters/${saved.id}`);
  assert.equal(fetched.spellcasting_ability_id, 'cha');
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

await test('ASI and feat choices round-trip through character_level_choices', async () => {
  const saved = await postJson<{ id: number }>('/characters', {
    name: 'FeatPersistenceFighter',
    race_id: 'human',
    class_id: 'fighter',
    level: 6,
    ability_scores_json: JSON.stringify({
      str: 18, dex: 14, con: 14, int: 8, wis: 10, cha: 10,
    }),
    _classes: [{
      class_id: 'fighter',
      subclass_id: 'champion',
      level: 6,
    }],
    _level_choices: [
      {
        class_id: 'fighter',
        level: 4,
        choice_type: 'asi',
        ability_scores_json: JSON.stringify({ str: 2 }),
        feat_id: null,
      },
      {
        class_id: 'fighter',
        level: 6,
        choice_type: 'feat',
        ability_scores_json: null,
        feat_id: 'alert',
      },
    ],
    _spells: [],
    _inventory: [],
    _features: [{
      feature_id: 'alert',
      name: '警觉',
      source_type: 'feat',
    }],
  });
  const character = await getJson<CharacterRecord>(
    `/characters/${saved.id}`,
  );
  assert.equal(character.levelChoices.length, 2);
  assert.deepEqual(
    character.levelChoices.map((choice) => ({
      class_id: choice.class_id,
      level: choice.level,
      choice_type: choice.choice_type,
      ability_scores_json: choice.ability_scores_json,
      feat_id: choice.feat_id,
    })),
    [
      {
        class_id: 'fighter',
        level: 4,
        choice_type: 'asi',
        ability_scores_json: '{"str":2}',
        feat_id: null,
      },
      {
        class_id: 'fighter',
        level: 6,
        choice_type: 'feat',
        ability_scores_json: null,
        feat_id: 'alert',
      },
    ],
  );
  assert.ok(character.features.some(
    (feature) =>
      feature.feature_id === 'alert'
      && feature.source_type === 'feat',
  ));
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

await test('Feat list exposes fixed ability increases derived from rule effects', async () => {
  const feats = await getJson<Array<{
    id: string;
    ability_increase_json: string | null;
  }>>('/feats');
  const actor = feats.find((feat) => feat.id === 'actor');
  assert.ok(actor);
  assert.deepEqual(JSON.parse(actor.ability_increase_json ?? '{}'), { cha: 1 });
});

await test('Rule diagnostics reports complete M3 database coverage', async () => {
  const audit = await getJson<{
    totals: { grants: number; effects: number; classifiedEffects: number };
    invalidGrantTargets: unknown[];
    unsupportedEffects: unknown[];
    malformedPayloads: unknown[];
    duplicateGrants: number;
    duplicateEffects: number;
    ready: boolean;
  }>('/rules/diagnostics');
  assert.ok(audit.totals.grants >= 732);
  assert.ok(audit.totals.effects >= 175);
  assert.equal(audit.totals.classifiedEffects, audit.totals.effects);
  assert.deepEqual(audit.invalidGrantTargets, []);
  assert.deepEqual(audit.unsupportedEffects, []);
  assert.deepEqual(audit.malformedPayloads, []);
  assert.equal(audit.duplicateGrants, 0);
  assert.equal(audit.duplicateEffects, 0);
  assert.equal(audit.ready, true);
});

await test('Granted spell flags and rule snapshot round-trip', async () => {
  const ruleSnapshot = {
    resistances: ['fire'],
    visions: ['darkvision'],
    capabilities: ['ritual-casting'],
    stats: { initiative: { numeric: 5, text: [], effectIds: [1] } },
    diagnostics: [],
  };
  const saved = await postJson<{ id: number }>('/characters', {
    name: 'RuleSnapshotCharacter',
    race_id: 'tiefling',
    class_id: 'warlock',
    level: 3,
    ability_scores_json: JSON.stringify({
      str: 8, dex: 14, con: 12, int: 13, wis: 10, cha: 16,
    }),
    custom_traits_json: JSON.stringify(ruleSnapshot),
    _classes: [{
      class_id: 'warlock',
      subclass_id: 'fiend',
      level: 3,
    }],
    _spells: [{
      spell_id: 'hellish-rebuke',
      is_prepared: 1,
      is_always_prepared: 1,
    }],
    _inventory: [],
    _features: [],
  });
  const character = await getJson<CharacterRecord & {
    custom_traits_json: string | null;
  }>(`/characters/${saved.id}`);
  assert.deepEqual(
    JSON.parse(character.custom_traits_json ?? '{}'),
    ruleSnapshot,
  );
  assert.ok(character.spells.some(
    (spell) =>
      spell.spell_id === 'hellish-rebuke'
      && spell.is_prepared === 1
      && spell.is_always_prepared === 1,
  ));
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

await test('Versioned input and computed snapshots round-trip', async () => {
  const inputSnapshot = {
    version: 1,
    raceId: 'human',
    subraceId: '',
    classes: [{ classId: 'fighter', level: 4 }],
    backgroundId: 'soldier',
    abilityMode: 'pointbuy',
    baseAbilityScores: { str: 15, dex: 14, con: 13, int: 10, wis: 12, cha: 8 },
    racialBonusMode: 'default',
    customRacialBonuses: [],
    skillProficiencies: ['athletics'],
    selectedSpells: [],
    levelChoices: [{ classId: 'fighter', level: 4, type: 'feat', featId: 'alert' }],
    featureChoices: {},
    inventory: [],
    gold: 10,
    silver: 0,
    copper: 0,
    characterName: 'SnapshotRoundTrip',
    playerName: '',
  };
  const computedSnapshot = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalLevel: 4,
    armorClass: 16,
    speed: 30,
    initiative: 7,
  };
  const saved = await postJson<CharacterRecord>('/characters', {
    name: 'SnapshotRoundTrip',
    race_id: 'human',
    class_id: 'fighter',
    background_id: 'soldier',
    level: 4,
    data_version: 1,
    input_json: JSON.stringify(inputSnapshot),
    computed_snapshot_json: JSON.stringify(computedSnapshot),
    ability_scores_json: JSON.stringify(inputSnapshot.baseAbilityScores),
    _classes: [{ class_id: 'fighter', level: 4 }],
    _level_choices: [{
      class_id: 'fighter', level: 4, choice_type: 'feat', feat_id: 'alert',
    }],
    _features: [{ feature_id: 'alert', name: '警觉', source_type: 'feat', level_gained: 4 }],
    _rule_choices: [],
    _spells: [],
    _inventory: [],
  });
  const character = await getJson<CharacterRecord & {
    input_json: string;
    computed_snapshot_json: string;
    data_version: number;
  }>(`/characters/${saved.id}`);
  assert.equal(character.data_version, 1);
  assert.deepEqual(JSON.parse(character.input_json), inputSnapshot);
  assert.deepEqual(JSON.parse(character.computed_snapshot_json), computedSnapshot);
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

await test('Full character update removes choices and grants above downgraded level', async () => {
  const saved = await postJson<CharacterRecord>('/characters', {
    name: 'DowngradeRoundTrip',
    race_id: 'human',
    class_id: 'fighter',
    background_id: 'soldier',
    level: 6,
    ability_scores_json: '{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":8}',
    _classes: [{ class_id: 'fighter', level: 6 }],
    _level_choices: [{ class_id: 'fighter', level: 6, choice_type: 'feat', feat_id: 'alert' }],
    _features: [{ feature_id: 'alert', name: '警觉', source_type: 'feat', level_gained: 6 }],
    _rule_choices: [{
      choice_id: 'fighter-level-6-feat', option_type: 'feat', option_id: 'alert',
      owner_type: 'class_feature', owner_id: 'fighter-asi-6', class_id: 'fighter', level: 6,
    }],
    _spells: [{ spell_id: 'magic-missile', is_prepared: 1, is_always_prepared: 0 }],
    _inventory: [{ equipment_id: 'chain-mail', quantity: 1, is_equipped: 1 }],
  });
  const updated = await putJson<CharacterRecord>(`/characters/${saved.id}`, {
    name: 'DowngradeRoundTrip',
    race_id: 'human',
    class_id: 'fighter',
    background_id: 'soldier',
    level: 3,
    ability_scores_json: '{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":8}',
    _classes: [{ class_id: 'fighter', level: 3 }],
    _level_choices: [],
    _features: [],
    _rule_choices: [],
    _spells: [],
    _inventory: [{ equipment_id: 'chain-mail', quantity: 1, is_equipped: 1 }],
  });
  assert.equal(updated.level, 3);
  assert.deepEqual(updated.classes.map((entry) => entry.level), [3]);
  assert.deepEqual(updated.levelChoices, []);
  assert.deepEqual(updated.features, []);
  assert.deepEqual(updated.ruleChoices, []);
  assert.deepEqual(updated.spells, []);
  assert.equal(updated.inventory.length, 1);
  await fetch(`${BASE}/characters/${saved.id}`, { method: 'DELETE' });
});

await test('Character copy and JSON export/import preserve the complete document', async () => {
  const source = await postJson<CharacterRecord>('/characters', {
    name: 'PortableCharacter',
    race_id: 'dwarf',
    class_id: 'cleric',
    background_id: 'acolyte',
    level: 2,
    data_version: 1,
    input_json: JSON.stringify({ version: 1, characterName: 'PortableCharacter' }),
    computed_snapshot_json: JSON.stringify({ version: 1, armorClass: 18 }),
    ability_scores_json: '{"str":14,"dex":10,"con":16,"int":10,"wis":16,"cha":8}',
    _classes: [{ class_id: 'cleric', level: 2 }],
    _level_choices: [],
    _features: [{ feature_id: 'spellcasting-cleric', name: '施法', source_type: 'class', level_gained: 1 }],
    _rule_choices: [],
    _spells: [{ spell_id: 'bless', is_prepared: 1, is_always_prepared: 0 }],
    _inventory: [{ equipment_id: 'mace', quantity: 1, is_equipped: 1 }],
  });
  const copy = await postJson<CharacterRecord>(`/characters/${source.id}/copy`, {});
  assert.equal(copy.name, 'PortableCharacter（副本）');
  assert.equal(copy.classes.length, 1);
  assert.equal(copy.features.length, 1);
  assert.equal(copy.spells[0]?.spell_id, 'bless');
  assert.equal(copy.inventory[0]?.equipment_id, 'mace');

  const exported = await getJson<{
    format: string;
    version: number;
    character: Record<string, unknown>;
  }>(`/characters/${source.id}/export`);
  assert.equal(exported.format, 'dnd5e-character');
  assert.equal(exported.version, 2);
  const imported = await postJson<CharacterRecord>('/characters/import', exported);
  assert.equal(imported.name, source.name);
  assert.deepEqual(
    imported.classes.map((entry) => [entry.class_id, entry.level]),
    source.classes.map((entry) => [entry.class_id, entry.level]),
  );
  assert.equal(imported.spells[0]?.spell_id, 'bless');
  assert.equal(imported.inventory[0]?.equipment_id, 'mace');
  for (const id of [source.id, copy.id, imported.id]) {
    await fetch(`${BASE}/characters/${id}`, { method: 'DELETE' });
  }
});

const integrationProvider: RuleDataProvider = {
  getRace: (id) => getJson<RaceData>(`/races/${id}`),
  getRaceTrait: (id) => getJson<RaceTraitData>(`/races/traits/${id}`),
  async getSubrace(id) {
    for (const race of races) {
      const detail = await getJson<RaceData & { subraces: SubraceData[] }>(
        `/races/${race.id}`,
      );
      const match = detail.subraces.find((subrace) => subrace.id === id);
      if (match) return match;
    }
    throw new Error(`subrace ${id}`);
  },
  getClass: (id) => getJson<ClassData>(`/classes/${id}`),
  async getSubclass(id) {
    for (const classSummary of classes) {
      const detail = await getJson<ClassData & { subclasses: SubclassData[] }>(
        `/classes/${classSummary.id}`,
      );
      const match = detail.subclasses.find((subclass) => subclass.id === id);
      if (match) return match;
    }
    throw new Error(`subclass ${id}`);
  },
  getClassFeatures: (classId, maxLevel) =>
    getJson<ClassFeatureData[]>(`/classes/${classId}/features?level=${maxLevel}`),
  async getSubclassFeatures(subclassId, maxLevel) {
    const subclass = await this.getSubclass(subclassId);
    const detail = await getJson<SubclassData & { features: ClassFeatureData[] }>(
      `/classes/${subclass.class_id}/subclasses/${subclassId}`,
    );
    return detail.features.filter((feature) => feature.level <= maxLevel);
  },
  getSpell: (id) => getJson<SpellData>(`/spells/${id}`),
  getEquipment: (id) => getJson<EquipmentData>(`/equipment/${id}`),
  getBackground: (id) => getJson<BackgroundData>(`/backgrounds/${id}`),
  getFeat: (id) => getJson<FeatData>(`/feats/${id}`),
  getSkills: () => getJson<SkillData[]>('/skills'),
  async resolveRuleChoiceOptions(id) {
    const response = await getJson<{
      options: Array<{
        choice_id: string;
        option_type: string;
        option_id: string;
        name_en: string | null;
        name_zh: string | null;
        sort_order: number;
        is_default: number;
        metadata_json: string | null;
      }>;
    }>(`/rule-choices/${encodeURIComponent(id)}/options`);
    return response.options;
  },
};

await test('Real rule provider applies dwarf and feat effects to character output', async () => {
  const result = await buildCharacter({
    name: 'M3 Dwarf',
    raceId: 'dwarf',
    subraceId: 'hill-dwarf',
    backgroundId: 'soldier',
    classes: [{ classId: 'fighter', level: 4 }],
    baseAbilityScores: {
      str: 15, dex: 12, con: 13, int: 8, wis: 10, cha: 10,
    },
    levelChoices: [{
      classId: 'fighter',
      level: 4,
      type: 'feat',
      featId: 'alert',
    }],
    selectedFeatIds: ['alert'],
    skillProficiencies: ['athletics'],
  }, integrationProvider);

  assert.equal(result.abilityScores.con, 15);
  assert.equal(result.abilityScores.wis, 11);
  assert.equal(result.maxHp, 40);
  assert.equal(result.initiative, 6);
  assert.equal(result.speed, 25);
  assert.ok(result.resistances.includes('poison'));
  assert.ok(result.armorProfs.includes('heavy'));
  assert.ok(result.features.some((feature) => feature.id === 'alert'));
});

await test('Real rule provider grants level-gated tiefling spells and resistance', async () => {
  const result = await buildCharacter({
    name: 'M3 Tiefling',
    raceId: 'tiefling',
    backgroundId: 'sage',
    classes: [{ classId: 'warlock', level: 5 }],
    baseAbilityScores: {
      str: 8, dex: 14, con: 12, int: 13, wis: 10, cha: 15,
    },
    levelChoices: [],
    skillProficiencies: ['arcana'],
  }, integrationProvider);

  assert.deepEqual(
    result.grantedSpells.map((spell) => spell.id).sort(),
    ['darkness', 'hellish-rebuke', 'thaumaturgy'],
  );
  assert.ok(result.resistances.includes('fire'));
  assert.ok(result.visions.includes('darkvision'));
  assert.equal(result.abilityScores.int, 14);
  assert.equal(result.abilityScores.cha, 17);
  assert.equal(
    result.features.some((feature) =>
      feature.id.startsWith('eldritch-invocation-')
      || feature.id.startsWith('pact-of-the-')),
    false,
    'unselected invocation and pact-boon options must not become features',
  );
});

await test('Real rule provider applies selected Defense fighting style while armored', async () => {
  const result = await buildCharacter({
    name: 'M3 Defense Fighter',
    raceId: 'human',
    backgroundId: 'soldier',
    classes: [{ classId: 'fighter', level: 1 }],
    baseAbilityScores: {
      str: 15, dex: 14, con: 13, int: 10, wis: 12, cha: 8,
    },
    levelChoices: [],
    skillProficiencies: ['athletics'],
    ruleChoices: [{
      choiceId: 'choice--core--fighter-fighting-style--1',
      optionType: 'class_feature',
      optionId: 'fighter-fighting-style-defense',
      ownerType: 'class_feature',
      ownerId: 'fighter-fighting-style',
      classId: 'fighter',
      level: 1,
    }],
    inventory: [
      { equipmentId: 'chain-mail', quantity: 1, isEquipped: true },
      { equipmentId: 'shield', quantity: 1, isEquipped: true },
    ],
  }, integrationProvider);

  assert.equal(result.armorClass, 19);
  assert.equal(result.ruleInterpretation.stats['ac:misc']?.numeric, 1);
  assert.ok(result.features.some((feature) =>
    feature.id === 'fighter-fighting-style-defense'));
});

await test('Character update clears optionals and preserves runtime state', async () => {
  const created = await postJson<CharacterRecord>('/characters', {
    name: 'M4 Runtime Preservation',
    player_name: 'Tester',
    race_id: 'elf',
    subrace_id: 'high-elf',
    background_id: 'soldier',
    class_id: 'wizard',
    subclass_id: 'evocation',
    level: 3,
    ability_scores_json: JSON.stringify({
      str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10,
    }),
    max_hp: 17,
    current_hp: 5,
    temp_hp: 3,
    hit_dice_used: 1,
    spellcasting_ability_id: 'int',
    spell_slots_total_json: '[4,2,0,0,0,0,0,0,0]',
    spell_slots_used_json: '[2,1,0,0,0,0,0,0,0]',
    custom_overrides_json: '{"armorClass":18}',
    data_version: 2,
    _classes: [{
      class_id: 'wizard', subclass_id: 'evocation', level: 3,
      hit_die_rolls: '[4,5]', spellcasting_ability: 'int',
    }],
  });

  try {
    const updated = await putJson<CharacterRecord>(`/characters/${created.id}`, {
      name: 'M4 Runtime Preservation',
      player_name: null,
      race_id: 'human',
      subrace_id: null,
      background_id: 'soldier',
      class_id: 'fighter',
      subclass_id: null,
      level: 1,
      ability_scores_json: JSON.stringify({
        str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 8,
      }),
      max_hp: 12,
      spellcasting_ability_id: null,
      spell_slots_total_json: null,
      data_version: 2,
      _classes: [{
        class_id: 'fighter', subclass_id: null, level: 1,
        hit_die_rolls: '[]', spellcasting_ability: null,
      }],
      _spells: [],
    });

    assert.equal(updated.player_name, null);
    assert.equal(updated.subrace_id, null);
    assert.equal(updated.subclass_id, null);
    assert.equal(updated.spellcasting_ability_id, null);
    assert.equal(updated.spell_slots_total_json, null);
    assert.equal(updated.current_hp, 5);
    assert.equal(updated.temp_hp, 3);
    assert.equal(updated.hit_dice_used, 1);
    assert.equal(updated.spell_slots_used_json, '[2,1,0,0,0,0,0,0,0]');
    assert.equal(updated.custom_overrides_json, '{"armorClass":18}');
    assert.equal(updated.classes[0]?.hit_die_rolls, '[]');
  } finally {
    await fetch(`${BASE}/characters/${created.id}`, { method: 'DELETE' });
  }
});

// ============================================================
console.log('\n========================================');
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log('========================================\n');

if (failed > 0) process.exit(1);
