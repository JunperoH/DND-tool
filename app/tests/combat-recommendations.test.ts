import assert from 'node:assert/strict';
import { recommendCombatActions } from '../src/lib/combat-recommendations.js';
import { makePart, type CombatAction } from '../src/lib/combat-presets.js';

const action = (id: string, extra: Partial<CombatAction> = {}): CombatAction => ({
  id, sourceId: id, name: id, nameEn: id, sourceType: 'feature', category: 'action',
  range: '', description: '', descriptionEn: '', parts: [makePart()], beams: 1, ...extra,
});
const many = Array.from({ length: 20 }, (_, index) => action(`attack-${index}`));
const bonus = action('bonus', { category: 'bonus' });
const reaction = action('reaction', { category: 'reaction' });
const passive = action('passive', { category: 'other', parts: [] });
const unavailable = action('removed', { unavailable: true });
const candidates = [...many, bonus, reaction, passive, unavailable];
const before = candidates.map(entry => entry.id);
const result = recommendCombatActions(candidates, { inventory: [] });
assert.equal(result.length, 8, 'a large action set stays compact');
assert.ok(result.includes(bonus) && result.includes(reaction), 'attack lists cannot crowd out bonus actions or reactions');
assert.ok(!result.includes(passive) && !result.includes(unavailable), 'passives and removed sources are not recommended');
assert.deepEqual(candidates.map(entry => entry.id), before, 'ranking never mutates the full action list');
assert.deepEqual(recommendCombatActions([], { inventory: [] }), []);
const spell = { spell_id: 'shield', level: 1, is_prepared: 0, is_always_prepared: 0 };
const wizard = action('wizard-spell', { spell: { ...spell, spellcasting_source: 'wizard' } });
const sorcerer = action('sorcerer-spell', { spell: { ...spell, spellcasting_source: 'sorcerer' } });
assert.deepEqual(recommendCombatActions([wizard, sorcerer], { inventory: [] }).map(entry => entry.id), ['sorcerer-spell'], 'known casters do not need preparation; prepared casters do');
const shape = action('shape', { category: 'other', classAbility: 'wild-shape', parts: [] });
assert.ok(recommendCombatActions([...many, shape], { inventory: [] }).includes(shape), 'active form controls remain discoverable');
console.log('PASS compact recommendations, timing diversity, unavailable sources, stable input, and form controls');
