import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { desktopSpellSettlement } from '../server/desktop-spell-settlement.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-door-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { apiRouter } = await import('../server/api-router.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const { readCombatState } = await import('../shared/combat.js');

const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());
type DoorDiscovery = {
  revision: number;
  candidates: Array<{ casterId: number; casterRevision: number; castId: string; plane: string; issue?: string; forceDamage: number }>;
};
type DoorView = {
  casts: ReturnType<typeof desktopSpellSettlement>[];
  dimensionDoor: { arrivals: Array<{ castId: string; resolution: { damage: number } }> };
};
const request = async <T = CharacterRecord>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, expectedStatus = 200) => {
  const result = await dispatchDesktopCall(app, {method, path: '/api' + path, body});
  assert.equal(result.status, expectedStatus, `${path}: ${JSON.stringify(result.body)}`);
  return result.body as T;
};
const create = (name: string) => request('POST', '/characters', trackedCreationBody('/characters', 'POST', {
  name, race_id: 'human', class_id: 'sorcerer', level: 7, max_hp: 80, current_hp: 80,
  ability_scores_json: '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":16}',
  _classes: [{class_id: 'sorcerer', level: 7}],
  _spells: [{spell_id: 'dimension-door', spellcasting_source: 'sorcerer'}],
}), 201);
const act = (record: CharacterRecord, selection: unknown, expectedStatus = 200) => request('POST', `/characters/${record.id}/actions`, {
  type: 'resolveClassAction', expectedRevision: record.revision, requestId: crypto.randomUUID(), selection,
}, expectedStatus);
const castFor = (caster: CharacterRecord, companion: string, failed: boolean) => act(caster, {
  ability: 'cast-spell', spellId: 'dimension-door', pool: 'regular', slotLevel: 4,
  dimensionDoor: {to: '塔楼', feet: 40, destinationPlane: 'Material', destinationMethod: 'visualized', destinationOccupied: failed,
    carriedWeight: 0, companion: {name: companion, size: 'Medium', feet: 5, gearWeight: 5, carryingCapacity: 210, willing: true},
    ...(failed ? {failureDice: [6, 5, 4, 3]} : {}),
  },
});

try {
  await initDatabases();
  for (const failed of [false, true]) {
    const suffix = failed ? '失败' : '成功';
    const companion = await create(`同伴${suffix}`);
    const caster = await castFor(await create(`施法者${suffix}`), companion.name, failed);
    const path = `/desktop/combat/${companion.id}/dimension-door`;
    const discovered = await request<DoorDiscovery>('GET', path);
    assert.equal(discovered.revision, companion.revision);
    assert.equal(discovered.candidates.length, 1);
    const candidate = discovered.candidates[0];
    assert.equal(candidate.casterId, caster.id);
    assert.equal(candidate.casterRevision, caster.revision);
    assert.equal(candidate.issue, undefined);
    assert.equal(candidate.plane, 'Material');
    assert.equal(candidate.forceDamage, failed ? 18 : 0);
    const unrelated = await create(`另一角色${suffix}`);
    assert.deepEqual((await request<DoorDiscovery>('GET', `/desktop/combat/${unrelated.id}/dimension-door`)).candidates, []);

    const choice = {ability: 'dimension-door-companion', casterId: candidate.casterId, casterRevision: candidate.casterRevision,
      castId: candidate.castId, plane: candidate.plane, confirmed: true,
      ...(failed ? {defense: {external: {source: '已生效的力场防御', confirmed: true, resistant: true}}} : {}),
    };
    const movedCaster = await act(caster, {ability: 'next-turn'});
    await act(companion, choice, 400);
    assert.equal((await request('GET', `/characters/${companion.id}`)).current_hp, 80);
    assert.equal((await request<DoorDiscovery>('GET', path)).candidates[0].casterRevision, movedCaster.revision);

    const resolved = await act(companion, {...choice, casterRevision: movedCaster.revision});
    const view = await request<DoorView>('GET', `/desktop/combat/${resolved.id}`);
    const [arrival] = view.dimensionDoor.arrivals;
    assert.equal(arrival.castId, candidate.castId);
    assert.equal(arrival.resolution.damage, failed ? 9 : 0);
    assert.equal(resolved.current_hp, failed ? 71 : 80);
    if (!failed) assert.equal(readCombatState(resolved.combat_state_json).classState.sorcerer.surge?.planarPosition?.location, '塔楼');
    assert.deepEqual((await request<DoorDiscovery>('GET', path)).candidates, []);
    const source = await request<DoorView>('GET', `/desktop/combat/${caster.id}`);
    const receipt = source.casts.find(row => row.id === candidate.castId);
    assert.ok(receipt?.dimensionDoor);
    assert.equal(receipt.canSettleDoorScene, false);
    assert.deepEqual(receipt.dimensionDoor.companionResolution, arrival.resolution);
    const finalCaster = await request('GET', `/characters/${caster.id}`);
    await act(resolved, {...choice, casterRevision: finalCaster.revision}, 400);
    assert.equal((await request('GET', `/characters/${resolved.id}`)).current_hp, resolved.current_hp);
  }
  console.log('Desktop Dimension Door discovery, stale revision rollback, arrival, resisted failure and duplicate rejection verified');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
