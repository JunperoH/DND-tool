import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import { resolveChoiceOptions } from '../server/choice-resolver.js';
import { queryAll } from '../server/db.js';

const here = dirname(fileURLToPath(import.meta.url));
const databasePath = process.env.DND5E_DB_PATH ?? resolve(here, '../../data/generated/dnd5e.db');
const SQL = await initSqlJs();
const db = new SQL.Database(readFileSync(databasePath));
const companionChoice = 'choice--class-feature--beast-master-ranger-companion-lvl3--3--1';
const hasCatalog = queryAll(db, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='monsters'").length > 0;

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

await test('all core-book unexpanded dynamic choices remain classified', () => {
  const choices = queryAll(db, `
    SELECT c.id, c.choice_type
    FROM feature_choices c
    WHERE c.option_filter_json IS NOT NULL
      AND c.source_document_id IN ('community-aurora-phb2014', 'wotc-srd51')
      AND NOT EXISTS (
        SELECT 1 FROM feature_choice_options o WHERE o.choice_id = c.id
      )
    ORDER BY c.id
  `);
  assert.ok(choices.length >= 74);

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
    hasCatalog ? [] : [companionChoice],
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

await test('Variant Human feat choice returns every installed feat source', () => {
  const result = resolveChoice('choice--subrace--variant-human--0--3');
  const featCount = Number(queryAll(db, 'SELECT COUNT(*) AS count FROM feats')[0]?.count ?? 0);
  assert.equal(result.options.length, featCount);
  assert.ok(result.options.some((option) => option.option_id === 'eldritch-adept'));
  assert.ok(result.options.some((option) => option.option_id === 'strike-of-the-giants'));
  assert.ok(result.resolution.warnings.some((warning) => warning.includes('先决条件')));
});

await test('Variant Human feat choice respects enabled rule sources', () => {
  const result = resolveChoiceOptions(
    db,
    'choice--subrace--variant-human--0--3',
    { enabledSources: ['phb2014', 'tcoe2020'] },
  );
  assert.ok(result);
  const expected = Number(queryAll(db, `
    SELECT COUNT(*) AS count FROM feats
    WHERE source IN ('phb2014', 'tcoe2020')
  `)[0]?.count ?? 0);
  assert.equal(result.options.length, expected);
  assert.ok(result.options.some((option) => option.option_id === 'eldritch-adept'));
  assert.ok(!result.options.some((option) => option.option_id === 'strike-of-the-giants'));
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

await test('Human language choice resolves core and expansion languages', () => {
  const result = resolveChoice('choice--race--human--0--1');
  assert.ok(result.options.length >= 19);
  assert.ok(
    result.options.every((option) => option.name_zh?.trim()),
    'every language option must include a Chinese name',
  );
  assert.equal(
    result.options.find((option) => option.option_id === 'elvish')?.name_zh,
    '精灵语',
  );
  assert.equal(
    result.options.find((option) => option.option_id === 'gith')?.name_zh,
    '吉斯语',
  );
  assert.equal(
    result.options.find((option) => option.option_id === 'aquan')?.name_zh,
    '水族语',
  );
  assert.equal(
    result.options.find((option) => option.option_id === 'auran')?.name_zh,
    '风族语',
  );
});

await test('Draconic Ancestry resolves ten dragon ancestries', () => {
  const result = resolveChoice('choice--race-trait--draconic-ancestry--0--1');
  assert.equal(result.options.length, 10);
  assert.ok(result.options.every((option) => option.option_type === 'race_trait'));
});

await test('Additional Fighting Style resolves unique styles and retains the core six', () => {
  const result = resolveChoice(
    'choice--class-feature--additional-fighting-style--10--1',
  );
  const names = result.options.map((option) => option.name_en);
  assert.equal(new Set(names).size, names.length);
  for (const required of [
    'Fighting Style: Archery',
    'Fighting Style: Defense',
    'Fighting Style: Dueling',
    'Fighting Style: Great Weapon Fighting',
    'Fighting Style: Protection',
    'Fighting Style: Two-Weapon Fighting',
  ]) {
    assert.ok(names.includes(required), `missing ${required}`);
  }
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

await test('Beast Master still supports the legacy database without a beast catalog', () => {
  const legacy = new SQL.Database(db.export());
  legacy.run('DROP TABLE IF EXISTS monsters');
  const result = resolveChoiceOptions(legacy, companionChoice);
  legacy.close();
  assert.ok(result);
  assert.equal(result.resolution.status, 'missing_data');
  assert.equal(result.options.length, 0);
  assert.ok(result.resolution.warnings[0].includes('野兽属性表'));
});

if (hasCatalog) await test('Beast Master candidates include wolf and exclude large beasts and swarms', () => {
  const result = resolveChoice(companionChoice);
  const ids = result.options.map(option => option.option_id);
  assert.equal(result.resolution.status, 'resolved');
  assert.ok(ids.includes('wolf'));
  assert.ok(!ids.includes('brown-bear') && !ids.includes('swarm-of-rats'));
  assert.ok(result.options.every(option => option.option_type === 'companion'));
});

await test('static Battle Master choices remain static and complete', () => {
  const result = resolveChoice(
    'choice--class-feature--battle-master-combat-superiority-lvl3--3--1',
  );
  assert.equal(result.resolution.source, 'static');
  assert.equal(result.options.length, 16);
});

await test('Superior Technique dynamically reuses Battle Master maneuvers', () => {
  const result = resolveChoice(
    'choice--class-feature--tcoe2020-fighting-style-superior-technique-maneuver-select--1--1',
  );
  assert.equal(result.resolution.source, 'dynamic');
  assert.equal(result.resolution.status, 'resolved');
  assert.equal(result.options.length, 16);
  assert.ok(result.options.every((option) => option.option_type === 'class_feature'));
  assert.ok(result.options.some((option) => option.option_id === 'battle-master--option--trip-attack'));
});

db.close();

console.log('\n========================================');
console.log(`  Choice resolver results: ${passed} passed, ${failed} failed`);
console.log('========================================\n');

if (failed > 0) process.exit(1);
