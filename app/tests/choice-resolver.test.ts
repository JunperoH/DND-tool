import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import { resolveChoiceOptions } from '../server/choice-resolver.js';
import { queryAll } from '../server/db.js';

const here = dirname(fileURLToPath(import.meta.url));
const databasePath = resolve(here, '../../data/generated/dnd5e.db');
const SQL = await initSqlJs();
const db = new SQL.Database(readFileSync(databasePath));

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  FAIL ${name}:`, error);
  }
}

function resolveChoice(choiceId: string) {
  const result = resolveChoiceOptions(db, choiceId);
  assert.ok(result, `choice not found: ${choiceId}`);
  return result;
}

console.log('\n=== Dynamic Rule Choice Resolver ===');

await test('all 75 unexpanded dynamic choices are classified', () => {
  const choices = queryAll(db, `
    SELECT c.id, c.choice_type
    FROM feature_choices c
    WHERE c.option_filter_json IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM feature_choice_options o WHERE o.choice_id = c.id
      )
    ORDER BY c.id
  `);
  assert.equal(choices.length, 75);

  const unresolved: string[] = [];
  const missingData: string[] = [];
  for (const choice of choices) {
    const result = resolveChoice(String(choice.id));
    if (result.resolution.status === 'missing_data') {
      missingData.push(String(choice.id));
      continue;
    }
    if (
      result.resolution.status !== 'resolved'
      || result.resolution.option_count === 0
    ) {
      unresolved.push(String(choice.id));
    }
  }

  assert.deepEqual(unresolved, []);
  assert.deepEqual(
    missingData,
    ['choice--class-feature--beast-master-ranger-companion-lvl3--3--1'],
  );
});

await test('Athlete ability choice resolves Strength and Dexterity', () => {
  const result = resolveChoice('choice--feat--athlete--0--1');
  assert.equal(result.resolution.source, 'dynamic');
  assert.deepEqual(
    result.options.map((option) => option.option_id),
    ['str', 'dex'],
  );
});

await test('Half-Elf ability choice excludes Charisma', () => {
  const result = resolveChoice('choice--race--half-elf--0--1');
  assert.equal(result.options.length, 5);
  assert.ok(!result.options.some((option) => option.option_id === 'cha'));
});

await test('Variant Human feat choice returns all 42 PHB feats', () => {
  const result = resolveChoice('choice--subrace--variant-human--0--3');
  assert.equal(result.options.length, 42);
  assert.ok(result.resolution.warnings.some((warning) => warning.includes('先决条件')));
});

await test('Dwarven Tool Proficiency resolves exactly three tools', () => {
  const result = resolveChoice('choice--race-trait--tool-proficiency--0--1');
  assert.deepEqual(
    result.options.map((option) => option.name_en).sort(),
    ["Brewer's Supplies", "Mason's Tools", "Smith's Tools"].sort(),
  );
});

await test('Background gaming-set choice resolves exactly two gaming sets', () => {
  const result = resolveChoice(
    'choice--creation--background--criminal--tools',
  );
  assert.equal(result.options.length, 2);
  assert.ok(result.options.every((option) => {
    const data = JSON.parse(option.metadata_json ?? '{}') as {
      tool_category?: string;
    };
    return data.tool_category === 'Gaming Sets';
  }));
});

await test('Background musical-instrument choice resolves ten instruments', () => {
  const result = resolveChoice(
    'choice--creation--background--entertainer--tools',
  );
  assert.equal(result.options.length, 10);
});

await test('Background artisan-tool choice resolves seventeen artisan tools', () => {
  const result = resolveChoice(
    'choice--creation--background--folk-hero--tools',
  );
  assert.equal(result.options.length, 17);
});

await test('Human language choice resolves 16 standard and exotic languages', () => {
  const result = resolveChoice('choice--race--human--0--1');
  assert.equal(result.options.length, 16);
});

await test('Draconic Ancestry resolves ten dragon ancestries', () => {
  const result = resolveChoice('choice--race-trait--draconic-ancestry--0--1');
  assert.equal(result.options.length, 10);
  assert.ok(result.options.every((option) => option.option_type === 'race_trait'));
});

await test('Additional Fighting Style resolves the six Fighter styles', () => {
  const result = resolveChoice(
    'choice--class-feature--additional-fighting-style--10--1',
  );
  assert.equal(result.options.length, 6);
});

await test('High Elf cantrip choice only returns Wizard cantrips', () => {
  const result = resolveChoice('choice--race-trait--cantrip--0--1');
  assert.ok(result.options.length > 0);
  for (const option of result.options) {
    const optionMetadata = JSON.parse(option.metadata_json ?? '{}') as {
      level?: number;
      class_ids?: string[];
    };
    assert.equal(optionMetadata.level, 0);
    assert.deepEqual(optionMetadata.class_ids, ['wizard']);
  }
});

await test('Arcane Trickster restricted spells only use enchantment or illusion', () => {
  const result = resolveChoice(
    'choice--class-feature--arcane-trickster-spellcasting-lvl3--3--4',
  );
  assert.ok(result.options.length > 0);
  for (const option of result.options) {
    const optionMetadata = JSON.parse(option.metadata_json ?? '{}') as {
      level?: number;
      school_id?: string;
    };
    assert.equal(optionMetadata.level, 1);
    assert.ok(
      optionMetadata.school_id === 'enchantment'
      || optionMetadata.school_id === 'illusion',
    );
  }
});

await test('Eldritch Knight unrestricted level choice includes other schools', () => {
  const result = resolveChoice(
    'choice--class-feature--eldritch-knight-spellcasting-lvl3--8--7',
  );
  const schools = new Set(result.options.map((option) => {
    const data = JSON.parse(option.metadata_json ?? '{}') as { school_id?: string };
    return data.school_id;
  }));
  assert.ok([...schools].some((school) =>
    school !== 'abjuration' && school !== 'evocation'));
});

await test('Improved Minor Illusion forces Minor Illusion as default', () => {
  const result = resolveChoice(
    'choice--class-feature--illusion-improved-minor-illusion-lvl2--2--1',
  );
  assert.equal(result.options.length, 1);
  assert.equal(result.options[0].option_id, 'minor-illusion');
  assert.equal(result.options[0].is_default, 1);
});

await test('already-selected options can be excluded', () => {
  const choiceId = 'choice--race--human--0--1';
  const initial = resolveChoice(choiceId);
  const excludedId = initial.options[0].option_id;
  const result = resolveChoiceOptions(db, choiceId, {
    excludeOptionIds: [excludedId],
  });
  assert.ok(result);
  assert.equal(result.options.length, initial.options.length - 1);
  assert.ok(!result.options.some((option) => option.option_id === excludedId));
});

await test('Beast Master companion reports the missing beast dataset', () => {
  const result = resolveChoice(
    'choice--class-feature--beast-master-ranger-companion-lvl3--3--1',
  );
  assert.equal(result.resolution.status, 'missing_data');
  assert.equal(result.options.length, 0);
  assert.ok(result.resolution.warnings[0].includes('野兽属性表'));
});

await test('static Battle Master choices remain static and complete', () => {
  const result = resolveChoice(
    'choice--class-feature--battle-master-combat-superiority-lvl3--3--1',
  );
  assert.equal(result.resolution.source, 'static');
  assert.equal(result.options.length, 16);
});

db.close();

console.log('\n========================================');
console.log(`  Choice resolver results: ${passed} passed, ${failed} failed`);
console.log('========================================\n');

if (failed > 0) process.exit(1);
