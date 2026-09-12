import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { emptyCombatState } from '../shared/combat.js';
import { artificerRitualSpell, startArtificerRitual, reconcileArtificerRitual, requireArtificerRitualFocus } from '../shared/artificer-rituals.js';
import { startWizardRitual } from '../shared/wizard-rituals.js';
import { advanceCombatTime } from '../shared/combat-time.js';
import { setConcentration } from '../shared/concentration.js';
import type { SpellData } from '../src/engine/types.js';
const SQL = await initSqlJs(), db = new SQL.Database(), ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const rules = {spell: (id: string) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id=?', [id]) as unknown as SpellData | null,
  spellClasses: (id: string) => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id=?', [id]).map(row => String(row.class_id))};
const rituals = queryAll(ruleDb, "SELECT s.id,s.level FROM spells s JOIN spell_classes sc ON s.id=sc.spell_id WHERE sc.class_id='artificer' AND s.ritual=1");
assert.equal(rituals.length, 8);
const id = createCharacterRecord(db, {name: 'Artificer ritual rules', class_id: 'artificer', level: 10, max_hp: 45, current_hp: 45,
  ability_scores_json: '{"str":13,"dex":14,"con":14,"int":30,"wis":13,"cha":13}',
  _classes: [{class_id: 'artificer', level: 9}, {class_id: 'wizard', level: 1}],
  _features: [{feature_id: 'artificer--spellcasting--lvl1', name: 'Spellcasting'}, {feature_id: 'spellcasting-wizard', name: 'Spellcasting'}],
  _spells: [...rituals.map(s => ({spell_id: String(s.id), spellcasting_source: 'artificer', is_prepared: 1})), {spell_id: 'comprehend-languages', spellcasting_source: 'wizard', is_prepared: 0}],
  _inventory: [{equipment_id: 'thieves-tools', quantity: 1}, {custom_name: '100 gp pearl and owl feather', quantity: 1}]});
const c = loadCharacterRecord(db, id, false)!, combat = emptyCombatState();
combat.classState.artificer.preparation.prepared = rituals.map(s => String(s.id));
for (const level of [1, 4, 5, 8, 9, 13, 17, 20]) {
  const atLevel = {...c, classes: [{...c.classes[0], level}, c.classes[1]]};
  for (const spell of rituals) assert.equal(!!artificerRitualSpell(atLevel, combat, String(spell.id), rules), Number(spell.level) <= Math.ceil(level / 4), `${spell.id} at artificer ${level}`);
}
assert.equal(artificerRitualSpell({...c, features: c.features.map(f => ({...f, is_custom: 1}))}, combat, 'alarm', rules), null);
assert.equal(artificerRitualSpell(c, combat, 'comprehend-languages', rules), null);
const tool = c.inventory[0].instance_id!, pearl = c.inventory[1].instance_id!, focus = {itemKey: tool, held: true as const};
const ritual = startArtificerRitual(c, combat, 'detect-magic', crypto.randomUUID(), focus, rules);
assert.equal(ritual.seconds, 606); assert.equal(combat.classState.spellCasts.length, 0);
advanceCombatTime(combat, 60); assert.equal(ritual.elapsed, 60);
assert.throws(() => startWizardRitual(c, combat, 'comprehend-languages', crypto.randomUUID(), rules), /current ritual/);
setConcentration(combat, ''); assert.equal(ritual.status, 'interrupted');
advanceCombatTime(combat, 60); assert.equal(ritual.elapsed, 60);
const wizard = startWizardRitual(c, combat, 'comprehend-languages', crypto.randomUUID(), rules);
assert.throws(() => startArtificerRitual(c, combat, 'alarm', crypto.randomUUID(), focus, rules), /current ritual/);
setConcentration(combat, ''); assert.equal(wizard.status, 'interrupted');
const identify = startArtificerRitual(c, combat, 'identify', crypto.randomUUID(), {...focus, materials: {requirementsConfirmed: true, items: [{itemKey: pearl, quantity: 1}]}}, rules);
assert.equal(identify.seconds, 660); assert.equal(identify.focus.materials!.consumed, false);
assert.throws(() => requireArtificerRitualFocus({...c, inventory: c.inventory.map(i => i.instance_id === pearl ? {...i, custom_name: 'ordinary stone'} : i)}, combat, identify), /material stack changed/);
reconcileArtificerRitual({...c, inventory: []}, combat, rules); assert.equal(identify.status, 'interrupted');
reconcileArtificerRitual(c, combat, rules); assert.equal(identify.status, 'interrupted');
const retry = startArtificerRitual(c, combat, 'alarm', crypto.randomUUID(), focus, rules); assert.equal(retry.elapsed, 0);
combat.classState.artificer.preparation.prepared = []; reconcileArtificerRitual(c, combat, rules);
assert.equal(retry.reason, 'source-removed'); assert.equal(combat.concentration, '');
const muted = emptyCombatState();
muted.classState.artificer.preparation.prepared = ['detect-magic'];
muted.classState.sorcerer.surge={records:[],mute:{sourceId:crypto.randomUUID(),seconds:60}};
const muteBefore=JSON.stringify(muted);
assert.throws(()=>startArtificerRitual(c,muted,'detect-magic',crypto.randomUUID(),focus,rules),/verbal components/);
assert.equal(JSON.stringify(muted),muteBefore,'Rejected ritual must not change concentration, timing or materials');
advanceCombatTime(muted,60);
assert.equal(startArtificerRitual(c,muted,'detect-magic',crypto.randomUUID(),focus,rules).status,'casting','Ritual is available after speech returns');
const interruptedByMute=muted.classState.artificer.rituals.find(r=>r.status==='casting')!;
advanceCombatTime(muted,30);
muted.classState.sorcerer.surge!.mute!.seconds=60;
reconcileArtificerRitual(c,muted,rules);
assert.equal(interruptedByMute.status,'interrupted');
assert.equal(interruptedByMute.reason,'verbal-components-unavailable');
assert.equal(muted.concentration,'');
advanceCombatTime(muted,60);reconcileArtificerRitual(c,muted,rules);
assert.equal(interruptedByMute.status,'interrupted','Speech returning must not resume a failed attempt');
assert.equal(interruptedByMute.elapsed,30);
console.log('PASS artificer ritual rules: all eight installed rituals, class-level gates, preparation/source, cross-class exclusion, casting time, concentration, bound materials and interruption');
db.close(); ruleDb.close();
