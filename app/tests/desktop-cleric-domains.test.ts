import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { desktopSpellSettlement } from '../server/desktop-spell-settlement.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { DOMAIN_FEATURES } from '../shared/cleric-domain-effects.js';
import { readCombatState } from '../shared/combat.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-cleric-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');

const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type ClericView = {
  casts: ReturnType<typeof desktopSpellSettlement>[];
  history: Array<{ id: string }>;
  classActions: {
    clericFeatures: { currentAttack: { id: string; total: number }; guidedStrikeAttackId?: string; channel: number };
    cleric: { domains: { graves: Array<{ id: string }> } };
  };
};

async function request<T = CharacterRecord>(method: 'GET' | 'POST', path: string, body?: unknown, status = 200) {
  const response = await dispatchDesktopCall(app, { method, path: `/api${path}`, body });
  assert.equal(response.status, status, `${path}: ${JSON.stringify(response.body)}`);
  return response.body as T;
}

const CLASSES = {
  war: { feature: DOMAIN_FEATURES['guided-strike'], spell: 'guiding-bolt' },
  tempest: { feature: DOMAIN_FEATURES['destructive-wrath'], spell: 'thunderwave' },
  grave: { feature: DOMAIN_FEATURES['path-to-grave'], spell: 'inflict-wounds' },
};
const create = (domain: keyof typeof CLASSES) => request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
  name: `Cleric ${domain}`, race_id: 'human', class_id: 'cleric', level: 6, max_hp: 40, current_hp: 40,
  ability_scores_json: '{"str":14,"dex":12,"con":14,"int":10,"wis":18,"cha":14}',
  _classes: [{ class_id: 'cleric', subclass_id: domain, level: 6 }],
  _features: ['channel-divinity-1-rest', CLASSES[domain].feature].map(feature_id => ({ feature_id, name: feature_id })),
  _spells: [{ spell_id: CLASSES[domain].spell, spellcasting_source: 'cleric', is_prepared: 1 }],
  _inventory: [{ equipment_id: 'quarterstaff', quantity: 1, is_equipped: 1 }],
}), 201);
const view = (record: CharacterRecord) => request<ClericView>('GET', `/desktop/combat/${record.id}`);
const resolve = (record: CharacterRecord, selection: Record<string, unknown>) => request('POST', `/characters/${record.id}/actions`, {
  type: 'resolveClassAction', expectedRevision: record.revision, requestId: crypto.randomUUID(), selection,
});
const cast = (record: CharacterRecord, spellId: string, slotLevel = 1) => resolve(record, {
  ability: 'cast-spell', spellId, slotLevel, pool: 'regular', castingClass: 'cleric',
});
const rolls = (record: CharacterRecord) => readCombatState(record.combat_state_json).classState.spellRolls.at(-1)!;
function savedCast(record: ClericView, id: string) {
  const result = record.casts.find(row => row.id === id);
  assert.ok(result, `Missing cast ${id}`);
  return result;
}

try {
  await initDatabases();

  let war = await cast(await create('war'), 'guiding-bolt');
  const guiding = rolls(war).cast.id;
  war = await resolve(war, { ability: 'spell-roll-attack', castId: guiding, index: 0, target: 'Guard', rolls: [9] });
  const attack = rolls(war).instances[0].attack!;
  const pending = await view(war);
  const available = pending.classActions.clericFeatures;
  assert.equal(available.currentAttack.id, attack.id);
  assert.equal(available.currentAttack.total, attack.total);
  assert.equal(available.guidedStrikeAttackId, attack.id);
  const openSpell = savedCast(pending, guiding);
  assert.equal(openSpell.attackOptions.guidedStrikeAttackId, attack.id);
  war = await resolve(war, { ability: 'guided-strike', sourceId: attack.id, self: true, beforeOutcome: true });
  const adjusted = await view(war);
  assert.equal(adjusted.classActions.clericFeatures.currentAttack.total, attack.total + 10);
  assert.equal(adjusted.classActions.clericFeatures.channel, available.channel - 1);
  const guidedSpell = savedCast(adjusted, guiding);
  assert.deepEqual(guidedSpell.attackAdjustments, [10]);
  assert.equal(guidedSpell.attackOptions.guidedStrikeAttackId, undefined);
  assert.equal(guidedSpell.guidedStrikeReceipts[0].total, attack.total + 10);
  assert.equal(rolls(war).instances[0].attack!.total, attack.total);
  war = await resolve(war, { ability: 'spell-roll-outcome', castId: guiding, index: 0, attackId: attack.id, outcome: 'hit' });
  war = await resolve(war, { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {},
    context: {attackTarget: {target: 'Guard', creature: true}}, rolls: [13] });
  const openWeapon = await view(war);
  const weaponAttack = openWeapon.classActions.clericFeatures.guidedStrikeAttackId;
  assert.equal(openWeapon.history[0].id, weaponAttack);
  assert.ok(weaponAttack);
  const olderCast = savedCast(openWeapon, guiding);
  assert.equal(olderCast.attackOptions.guidedStrikeAttackId, weaponAttack);
  assert.equal(olderCast.guidedStrikeReceipts[0].sourceId, attack.id);
  const fixture = process.env.DND_FLUTTER_GUIDED_FIXTURE;
  if (fixture) writeFileSync(fixture, JSON.stringify({openSpell, guidedSpell, openWeapon, olderCast}));

  let tempest = await cast(await create('tempest'), 'thunderwave', 3);
  const thunderwave = rolls(tempest).cast.id;
  const damageBefore = savedCast(await view(tempest), thunderwave);
  assert.equal(damageBefore.destructiveWrathUses, 2);
  tempest = await resolve(tempest, { ability: 'spell-roll-damage', castId: thunderwave, index: 0, destructiveWrath: true });
  const damageAfter = savedCast(await view(tempest), thunderwave);
  assert.equal(damageAfter.destructiveWrathUses, 1);
  assert.equal(damageAfter.rolls.instances[0].damage.total, 32);
  assert.equal(damageAfter.rolls.instances[0].damage.parts[0].maximized, true);

  let grave = await resolve(await create('grave'), { ability: 'path-to-grave', target: 'Guard', visibleWithin30: true });
  const curse = (await view(grave)).classActions.cleric.domains.graves[0];
  grave = await cast(grave, 'inflict-wounds');
  const wounds = rolls(grave).cast.id;
  grave = await resolve(grave, { ability: 'spell-roll-attack', castId: wounds, index: 0, target: 'Guard', rolls: [14] });
  let receipt = savedCast(await view(grave), wounds);
  assert.equal(receipt.graveTargets[0][0].id, curse.id);
  const hit = receipt.rolls.instances[0].attack.id;
  grave = await resolve(grave, { ability: 'spell-grave-hit', castId: wounds, index: 0, attackId: hit, graveId: curse.id, firstHit: true });
  receipt = savedCast(await view(grave), wounds);
  assert.equal(receipt.graveTargets[0][0].status, 'hit');
  assert.equal(receipt.rolls.instances[0].outcome, 'hit');
  grave = await resolve(grave, { ability: 'spell-roll-damage', castId: wounds, index: 0, rolls: [[6, 5, 4]] });
  const raw = rolls(grave).instances[0].damage!;
  grave = await resolve(grave, { ability: 'spell-grave-damage', castId: wounds, index: 0, damageId: raw.id, expectedDamageRevision: raw.revision,
    choice: { graveId: curse.id, attackId: hit, modifiers: [{ type: 'necrotic', resistant: true }] } });
  const settled = savedCast(await view(grave), wounds);
  assert.deepEqual(settled.graveTargets[0], []);
  assert.equal(settled.rolls.instances[0].damage.grave.total, 14);
  assert.equal(settled.rolls.instances[0].damage.locked, true);
  assert.equal(settled.rolls.instances[0].damage.total, 15);
  console.log('Desktop cleric domains: original spell attack and +10 projection, paid maximum damage, bound spell hit, damage revision and typed resistance passed');
} finally {
  closeDatabases();
  rmSync(directory, { recursive: true, force: true });
}
