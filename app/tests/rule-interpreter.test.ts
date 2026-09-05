import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import initSqlJs from 'sql.js';
import {
  interpretRuleSources,
  normalizeRuleGrant,
  type RuleSourceData,
} from '../src/engine/rule-interpreter.js';
import { auditRuleDatabase } from '../server/rule-diagnostics.js';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  FAIL ${name}:`, error);
  }
}

console.log('\n=== Rule Grant & Effect Interpreter ===');

await test('grant IDs normalize to stable application IDs', () => {
  assert.deepEqual(normalizeRuleGrant({
    granted_type: 'Spell',
    granted_id: 'ID_PHB_SPELL_MELFS_ACID_ARROW',
  }), {
    category: 'spell',
    id: 'acid-arrow',
  });
  assert.deepEqual(normalizeRuleGrant({
    granted_type: 'Proficiency',
    granted_id: 'ID_PROFICIENCY_ARMOR_PROFICIENCY_HEAVY_ARMOR',
  }), {
    category: 'armor_proficiency',
    id: 'heavy',
  });
  assert.deepEqual(normalizeRuleGrant({
    granted_type: 'Condition',
    granted_id: 'ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE',
  }), {
    category: 'condition',
    id: 'damage-resistance-fire',
  });
});

await test('level, condition, duplicate, reference and prepared spell rules resolve', () => {
  const sources: RuleSourceData[] = [
    {
      ownerType: 'race',
      ownerId: 'human',
      ownerLevel: 4,
      grants: [
        {
          id: 1, owner_type: 'race', owner_id: 'human',
          granted_type: 'Language', granted_id: 'ID_LANGUAGE_COMMON',
          level: 0, optional: 0, condition_json: null,
        },
      ],
      effects: [
        {
          id: 1, owner_type: 'race', owner_id: 'human',
          effect_type: 'stat', target: 'innate speed', operation: 'add',
          value_json: '{"bonus":"base","value":"30"}',
          condition_json: null, level: 0, priority: 0,
        },
      ],
    },
    {
      ownerType: 'feat',
      ownerId: 'alert',
      ownerLevel: 4,
      grants: [
        {
          id: 2, owner_type: 'feat', owner_id: 'alert',
          granted_type: 'Language', granted_id: 'ID_LANGUAGE_COMMON',
          level: 0, optional: 0, condition_json: null,
        },
        {
          id: 3, owner_type: 'feat', owner_id: 'alert',
          granted_type: 'Spell', granted_id: 'ID_PHB_SPELL_BLESS',
          level: 0, optional: 0,
          condition_json: '{"prepared":"true","spellcasting":"Cleric"}',
        },
        {
          id: 4, owner_type: 'feat', owner_id: 'alert',
          granted_type: 'Condition',
          granted_id: 'ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE',
          level: 5, optional: 0, condition_json: null,
        },
      ],
      effects: [
        {
          id: 2, owner_type: 'feat', owner_id: 'alert',
          effect_type: 'stat', target: 'initiative', operation: 'add',
          value_json: '{"value":"5"}',
          condition_json: null, level: 0, priority: 0,
        },
        {
          id: 3, owner_type: 'feat', owner_id: 'alert',
          effect_type: 'stat', target: 'alert:test', operation: 'add',
          value_json: '{"value":"initiative"}',
          condition_json: null, level: 0, priority: 0,
        },
      ],
    },
  ];
  const result = interpretRuleSources(sources, {
    totalLevel: 4,
    classLevels: { fighter: 4 },
    abilityScores: {
      str: 10, dex: 14, con: 12, int: 10, wis: 10, cha: 10,
    },
    proficiencyBonus: 2,
  });

  assert.equal(result.stats['innate speed'].numeric, 30);
  assert.equal(result.stats.initiative.numeric, 5);
  assert.equal(result.stats['alert:test'].numeric, 5);
  assert.deepEqual(result.languages, ['common']);
  assert.equal(
    result.grants.find((grant) => grant.relation.id === 2)?.status,
    'skipped',
  );
  assert.deepEqual(result.spells, [{
    id: 'bless',
    prepared: true,
    spellcastingSource: 'Cleric',
    grantOwnerType: 'feat',
    grantOwnerId: 'alert',
  }]);
  assert.deepEqual(result.resistances, []);
});

await test('equipment wildcard conditions match equipped items but not none tags', () => {
  const sources: RuleSourceData[] = [{
    ownerType: 'class_feature',
    ownerId: 'fighter-fighting-style-defense',
    ownerLevel: 1,
    effects: [{
      id: 999,
      owner_type: 'class_feature',
      owner_id: 'fighter-fighting-style-defense',
      effect_type: 'stat',
      target: 'ac:misc',
      operation: 'add',
      value_json: '{"equipped":"[armor:any]","value":1}',
      condition_json: null,
      level: 1,
      priority: 10,
    }],
  }];
  const context = {
    totalLevel: 1,
    classLevels: { fighter: 1 },
    abilityScores: {
      str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10,
    },
    proficiencyBonus: 2,
  };

  const armored = interpretRuleSources(sources, {
    ...context,
    equippedTags: ['[armor:any]'],
  });
  const unarmored = interpretRuleSources(sources, {
    ...context,
    equippedTags: ['[armor:none]'],
  });

  assert.equal(armored.stats['ac:misc']?.numeric, 1);
  assert.equal(armored.effects[0]?.status, 'applied');
  assert.equal(unarmored.stats['ac:misc'], undefined);
  assert.equal(unarmored.effects[0]?.status, 'skipped');
});

await test('all installed core and expansion grants/effects have valid database coverage', async () => {
  const SQL = await initSqlJs();
  const dbPath = resolve(process.cwd(), '..', 'data', 'generated', 'dnd5e.db');
  const db = new SQL.Database(readFileSync(dbPath));
  try {
    const audit = auditRuleDatabase(db);
    assert.ok(audit.totals.grants >= 732);
    assert.ok(audit.totals.effects >= 175);
    assert.equal(audit.totals.classifiedEffects, audit.totals.effects);
    assert.deepEqual(audit.invalidGrantTargets, []);
    assert.deepEqual(audit.unsupportedEffects, []);
    assert.deepEqual(audit.malformedPayloads, []);
    assert.equal(audit.duplicateGrants, 0);
    assert.equal(audit.duplicateEffects, 0);
    assert.equal(audit.ready, true);
  } finally {
    db.close();
  }
});

console.log(`\nRule interpreter results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
