import assert from 'node:assert/strict';
import type { CharacterRecord } from '../shared/character-document.js';
import type { RuleReferenceDetail, RuleReferenceIndexEntry } from '../shared/rule-reference.js';
import type { EquipmentSummary } from '../src/lib/api.js';

const base = process.env.API_BASE ?? 'http://127.0.0.1:3101/api';

async function request<T>(path: string, body?: unknown, status = 200): Promise<T> {
  const response = await fetch(base + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const text = await response.text();
  assert.equal(response.status, status, text);
  return JSON.parse(text) as T;
}

const rules = await request<RuleReferenceIndexEntry[]>('/rules/reference');
if (!rules.some(rule => rule.kind === 'monster')) {
  console.log('Legacy catalogs are not installed in this fixture.');
  process.exit(0);
}
assert.equal(rules.filter(rule => rule.kind === 'monster').length, 334);
assert.equal(rules.filter(rule => rule.kind === 'basic' && rule.id === 'concentration').length, 1);
const exhaustion = await request<RuleReferenceDetail>('/rules/reference/basic/exhaustion-levels');
assert.match(exhaustion.description_zh ?? '', /6 级死亡/);
const wolf = await request<RuleReferenceDetail>('/rules/reference/monster/wolf');
assert.equal(wolf.cr, 0.25);
assert.equal(JSON.parse(wolf.stat_block_json!).hit_points, 11);

const equipment = await request<EquipmentSummary[]>('/equipment?includeMagic=true');
assert.equal(equipment.filter(item => item.id === 'potion-of-healing').length, 1);
assert.equal(equipment.find(item => item.id === 'potion-of-healing')?.cost_cp, 5000);
assert.equal(equipment.find(item => item.id === 'bag-of-holding')?.magic_rarity, 'uncommon');
assert.equal(equipment.filter(item => item.id === 'enhanced:longsword:1').length, 1);
const basicEquipment = await request<EquipmentSummary[]>('/equipment');
assert.ok(!basicEquipment.some(item => item.id === 'bag-of-holding'));

const choice = await request<{ options: { option_id: string }[] }>(
  '/rule-choices/choice--class-feature--beast-master-ranger-companion-lvl3--3--1/options?sources=phb2014',
);
assert.ok(choice.options.some(option => option.option_id === 'wolf'));
assert.ok(!choice.options.some(option => option.option_id === 'brown-bear' || option.option_id === 'swarm-of-rats'));

const pirate = await request<{ feature_name_en: string }>('/backgrounds/pirate');
assert.equal(pirate.feature_name_en, 'Bad Reputation');
const cleric = await request<{ subclasses: { id: string }[] }>('/classes/cleric');
assert.ok(cleric.subclasses.some(row => row.id === 'arcana'));
const fighter = await request<{ subclasses: { id: string }[] }>('/classes/fighter');
assert.ok(fighter.subclasses.some(row => row.id === 'echo-knight'));
const wizard = await request<{ id: string }[]>('/spells?class=wizard&subclass=chronurgy');
assert.ok(wizard.some(row => row.id === 'gift-of-alacrity'));
assert.ok(!wizard.some(row => row.id === 'immovable-object'));
await request('/races/owlin');
await request('/backgrounds/scc2021-lorehold-student');

const created = await request<CharacterRecord>('/characters', { name: 'Legacy catalog test', level: 1, max_hp: 8 }, 201);
await request(`/characters/${created.id}/actions`, { type: 'addInventory', equipmentId: 'bag-of-holding', quantity: 1 });
const reopened = await request<CharacterRecord>(`/characters/${created.id}`);
assert.ok(reopened.inventory.some(item => item.equipment_id === 'bag-of-holding'));
console.log('PASS 2014 catalog queries and magic item persistence');
