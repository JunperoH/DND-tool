import assert from 'node:assert/strict';
import type { CharacterRecord } from '../shared/character-document.js';
import type { RuleReferenceDetail, RuleReferenceIndexEntry } from '../shared/rule-reference.js';
import type { BackgroundSummary, EquipmentSummary, RaceDetail, SpellSummary } from '../src/lib/api.js';
import type { ruleReferencePresentation } from '../src/lib/rule-reference-presentation.js';

type PresentedRule = RuleReferenceDetail & { presentation: Record<'zh' | 'en', ReturnType<typeof ruleReferencePresentation>> };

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
assert.equal(rules.filter(rule => rule.kind === 'monster' && rule.source === 'srd2014').length, 334);
assert.equal(rules.filter(rule => rule.kind === 'monster' && rule.source === 'scc2021').length, 5);
assert.equal(rules.filter(rule => rule.kind === 'basic' && rule.id === 'concentration').length, 1);
const exhaustion = await request<RuleReferenceDetail>('/rules/reference/basic/exhaustion-levels');
assert.match(exhaustion.description_zh ?? '', /6 级死亡/);
const wolf = await request<RuleReferenceDetail>('/rules/reference/monster/wolf');
assert.equal(wolf.cr, 0.25);
assert.equal(JSON.parse(wolf.stat_block_json!).hit_points, 11);

const [wolfDetail, fireball, shortsword] = await Promise.all([
  request<PresentedRule>('/rules/reference/monster/wolf?presentation=1'),
  request<PresentedRule>('/rules/reference/spell/fireball?presentation=1'),
  request<PresentedRule>('/rules/reference/equipment/shortsword?presentation=1'),
]);
const wolfZh = wolfDetail.presentation.zh;
const wolfEn = wolfDetail.presentation.en;
assert.ok(wolfZh.kind === 'monster' && wolfEn.kind === 'monster');
assert.match(wolfZh.summary[0], /野兽.*CR 1\/4/);
assert.ok(wolfZh.facts.some(fact => fact.label === '感官' && fact.value.includes('被动察觉')));
assert.ok(wolfZh.sections.some(section => section.label === '动作' && section.entries.some(entry => /啃咬|撕咬/.test(entry.name) && /2d4/.test(entry.desc))));
assert.ok(wolfEn.facts.some(fact => fact.label === 'Proficiencies' && fact.value.includes('Stealth')));
assert.ok(wolfEn.sections.some(section => section.label === 'Actions' && section.entries.some(entry => entry.name === 'Bite')));

const fireballZh = fireball.presentation.zh;
assert.equal(fireballZh.kind, 'rule');
assert.deepEqual(fireballZh.facts.find(fact => fact.label === '成分'), { label: '成分', value: '言语、姿势、材料' });
assert.ok(fireballZh.blocks.length > 0);
assert.match(fireballZh.upcast ?? '', /1d6/);
assert.doesNotMatch(fireballZh.upcast ?? '', /^升环施法/);
assert.ok(shortsword.presentation.en.facts.some(fact => fact.label === 'Damage' && /1d6.*Piercing/i.test(fact.value)));

const [fractal, inkling, scroll] = await Promise.all([
  request<PresentedRule>('/rules/reference/monster/fractal-mascot?presentation=1'),
  request<PresentedRule>('/rules/reference/monster/inkling-mascot?presentation=1'),
  request<RuleReferenceDetail>('/rules/reference/equipment/spell-scroll-6th'),
]);
const fractalZh = fractal.presentation.zh;
const inklingEn = inkling.presentation.en;
assert.ok(fractalZh.kind === 'monster' && inklingEn.kind === 'monster');
assert.ok(fractalZh.sections.some(section => section.label === '附赠动作' && section.entries.length === 2));
assert.ok(inklingEn.sections.some(section => section.entries.some(entry => entry.name === 'Ink Spray (1/Day)')));
assert.match(scroll.description_zh ?? '', /DC 17.*\+9/s);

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
const elf = await request<RaceDetail>('/races/elf');
assert.ok(elf.subraces?.some(row => row.id === 'egw2020-pallid-elf'));
const lorehold = await request<BackgroundSummary>('/backgrounds/scc2021-lorehold-student');
assert.ok(lorehold.grants?.some(row => row.granted_type === 'feat' && row.granted_id === 'strixhaven-initiate'));
const sorcererSpells = '/spells?class=sorcerer&subclass=draconic&level=3';
const [ordinary, expanded] = await Promise.all([
  request<SpellSummary[]>(sorcererSpells),
  request<SpellSummary[]>(sorcererSpells + '&background=scc2021-lorehold-student'),
]);
assert.ok(!ordinary.some(row => row.id === 'spirit-guardians'));
assert.ok(expanded.some(row => row.id === 'spirit-guardians'));

const created = await request<CharacterRecord>('/characters', { name: 'Legacy catalog test', level: 1, max_hp: 8 }, 201);
await request(`/characters/${created.id}/actions`, { type: 'addInventory', equipmentId: 'bag-of-holding', quantity: 1 });
const reopened = await request<CharacterRecord>(`/characters/${created.id}`);
assert.ok(reopened.inventory.some(item => item.equipment_id === 'bag-of-holding'));
console.log('PASS 2014 catalog queries and magic item persistence');
