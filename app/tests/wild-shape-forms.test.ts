import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { getWildShapeForms, getWildShapeForm } from '../server/wild-shape-catalog.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { DRUID_FEATURES as F, wildShapeLimits, wildShapeFormIssues, wildShapeFormSchema } from '../shared/wild-shape-forms.js';

const SQL = await initSqlJs();
const rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const chars = new SQL.Database();
chars.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const forms = getWildShapeForms(rules), form = (id: string) => getWildShapeForm(rules, id)!;
assert.equal(forms.length, 91);
assert.equal(forms.filter(f => f.type === 'beast').length, 87);
assert.equal(new Set(forms.flatMap(f => f.actions.map(a => a.id))).size, 133);
assert.ok(forms.every(f => /[\u4e00-\u9fff]/.test(f.name)));
assert.equal(getWildShapeForm(rules, 'swarm-of-bats'), null);
assert.equal(getWildShapeForm(rules, "' OR 1=1 --"), null);
assert.equal(form('wolf').maxHp, 11);
assert.equal(form('brown-bear').maxHp, 34);
assert.deepEqual(form('brown-bear').actions[0].multiattack.map(a => [a.action_name, a.count]), [['Bite', 1], ['Claws', 1]]);
assert.match(form('giant-spider').actions[0].descriptionEn, /2d8.*poison/);
assert.deepEqual(form('fire-elemental').immunities, ['fire', 'poison']);
assert.equal(form('water-elemental').actions.at(-1)!.usage!.min_value, 4);
assert.equal(form('water-elemental').actions.at(-1)!.save!.dc_value, 15);
assert.equal(form('air-elemental').hover, true);
assert.equal(wildShapeFormSchema.safeParse({ ...form('wolf'), source: { ...form('wolf').source, edition: '2024' } }).success, false);

function druid(level: number, features: string[] = [F.wildShape], fighter = 0) {
  const id = createCharacterRecord(chars, { name: 'Wild Shape limits', level: level + fighter, max_hp: 20, current_hp: 15,
    _classes: [{ class_id: 'druid', level }, ...(fighter ? [{ class_id: 'fighter', level: fighter }] : [])],
    _features: features.map(feature_id => ({ feature_id, name: feature_id })),
  });
  return loadCharacterRecord(chars, id, false)!;
}
const allowed = (level: number, id: string, features?: string[]) => wildShapeFormIssues(druid(level, features), form(id));
assert.deepEqual(allowed(2, 'wolf'), []);
assert.deepEqual(allowed(1, 'wolf'), ['missing-feature']);
assert.deepEqual(allowed(2, 'wolf', []), ['missing-feature']);
assert.ok(allowed(2, 'brown-bear').includes('challenge-rating'));
assert.ok(allowed(2, 'crocodile').includes('swimming-speed'));
assert.deepEqual(allowed(4, 'crocodile'), []);
assert.ok(allowed(7, 'giant-eagle').includes('flying-speed'));
assert.deepEqual(allowed(8, 'giant-eagle'), []);
const moon = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape, F.archdruid];
for (const [level, max] of [[2, 1], [5, 1], [6, 2], [8, 2], [9, 3], [12, 4], [15, 5], [18, 6], [20, 6]]) {
  assert.equal(wildShapeLimits(druid(level, moon)).maxCr, max);
}
assert.deepEqual(allowed(2, 'brown-bear', moon), []);
assert.ok(allowed(2, 'giant-octopus', moon).includes('swimming-speed'));
assert.ok(allowed(6, 'giant-eagle', moon).includes('flying-speed'));
assert.ok(allowed(20, 'giant-ape', moon).includes('challenge-rating'));
assert.ok(allowed(20, 'tyrannosaurus-rex', moon).includes('challenge-rating'));
assert.deepEqual(allowed(10, 'air-elemental', moon), []);
assert.deepEqual(allowed(9, 'air-elemental', moon), ['elemental-feature']);
assert.ok(wildShapeFormIssues(druid(20, moon), { ...form('fire-elemental'), id: 'invisible-stalker' }).includes('elemental-form'));
assert.equal(wildShapeLimits(druid(2, moon, 18)).maxCr, 1);
assert.equal(wildShapeLimits(druid(2, moon, 18)).unlimited, false);
assert.equal(wildShapeLimits(druid(2, moon, 18)).durationMinutes, 60);
assert.equal(wildShapeLimits(druid(20, moon)).unlimited, true);
assert.equal(wildShapeLimits(druid(20)).unlimited, false);
const lookalike = druid(20, [F.wildShape, 'archdruid-homebrew']);
assert.equal(wildShapeLimits(lookalike).unlimited, false);
assert.equal(JSON.parse(lookalike.feature_resources_json!)['rule:druid:wild-shape']?.max, 2, 'an unknown ID prefix must not hide finite Wild Shape uses');
assert.equal(wildShapeLimits(druid(2, moon)).category, 'bonus');
const custom = druid(2); custom.features.forEach(feature => { feature.is_custom = 1; });
assert.equal(wildShapeLimits(custom).enabled, false);
rules.close(); chars.close();
console.log('Wild Shape forms: pinned 91-form catalog, original attacks/riders, Chinese names, CR/movement thresholds, Moon exceptions and multiclass source gates passed');
