import { castingSources } from '../shared/spell-source.js';
import { divineFlightSpeed } from '../shared/sorcerer-movement.js';
import { applyConditionConsequences } from '../shared/conditions.js';
import { SORCERER_FEATURES as F, SORCERY_POINTS, resolveSorcererRest } from '../shared/sorcerer-combat.js';
import { combatSlots, castCombatSpell } from '../src/lib/combat-costs.js';
import { emptyCreatedSpellSlots } from '../shared/spell-slots.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import { applyCharacterRuntimeAction, type CharacterRuntimeState } from '../shared/character-runtime.js';
import { reconcileFeatureResources } from '../shared/character-resources.js';
import { newPreset } from '../shared/combat-rolls.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  spellClasses: (id) => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id = ?', [id]).map((row) => String(row.class_id)),
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classes: Array<{ class_id: string; level: number }>, features: string[], extra: Record<string, unknown> = {}) {
  const id = createCharacterRecord(db, { name: 'Weapon rules', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, spellcasting_ability_id: 'wis', ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['hex','shield','expeditious-retreat','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 2], spellSlotsUsed: [0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    setHp(hp: number) { runtime.currentHp = hp; character.current_hp = hp; },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2) {
      const command = classCombatCommandSchema.parse({ type: 'resolveClassAction', selection, expectedRevision: character.revision, requestId: crypto.randomUUID() });
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failed resolution leaves its inputs unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), spell_slots_used_json: JSON.stringify(runtime.spellSlotsUsed), pact_slots_used: runtime.pactSlotsUsed,
        feature_resources_json: JSON.stringify(runtime.featureResources) };
      return result;
    },
  };
}

const c = (level: number, features = Object.values(F), extra = {}) => fixture([{ class_id: 'sorcerer', level }], features, extra);
const create = (level = 1): ClassCombatSelection => ({ ability: 'create-spell-slot', level, bonusAvailable: true });
const convert = (pool: 'regular' | 'pact' | 'created', level = 1, allowOverflow = false): ClassCombatSelection => ({ ability: 'convert-spell-slot', pool, level, bonusAvailable: true, allowOverflow });
const next = (f: ReturnType<typeof fixture>) => { f.resolve({ ability: 'next-turn' }); f.resolve({ ability: 'start-own-turn' }); };
const used = (f: ReturnType<typeof fixture>) => f.runtime.featureResources[SORCERY_POINTS].used;
const slots = (f: ReturnType<typeof fixture>) => f.combat.classState.sorcerer.createdSlots;

assert.equal(reconcileFeatureResources([{ class_id: 'sorcerer', level: 1 }], ['font-of-magic'], { cha: 5, wis: 5 }, {})[SORCERY_POINTS], undefined);
for (const [level, cost] of [[1, 2], [2, 3], [3, 5], [4, 6], [5, 7]]) {
  const sorcerer = c(cost);
  sorcerer.runtime.spellSlotsTotal = [4]; sorcerer.character.spell_slots_total_json = '[4]';
  sorcerer.resolve(create(level));
  assert.equal(used(sorcerer), cost); assert.deepEqual(sorcerer.runtime.spellSlotsTotal, [4]);
  assert.deepEqual(slots(sorcerer)[level - 1], { total: 1, used: 0 });
  assert.equal(sorcerer.combat.classState.attacks.bonusUsed, true);
  assert.equal(sorcerer.combat.history.length, 0, 'Flexible Casting does not roll dice');
  assert.throws(() => sorcerer.resolve(create(level)), /bonus action/);
  next(sorcerer); assert.throws(() => sorcerer.resolve(create(level)), /resource/i);
  const option = combatSlots(sorcerer.character, level).find((entry) => entry.created)!;
  assert.equal(option.level, level); assert.equal(option.remaining, 1);
  const command = castCombatSpell(sorcerer.character, 'thunderwave', { slot: option });
  assert.equal(command.type, 'resolveClassAction');
  if (command.type === 'resolveClassAction') sorcerer.resolve(command.selection);
  assert.equal(slots(sorcerer)[level - 1].used, 1); assert.equal(sorcerer.runtime.spellSlotsUsed[0], 0);
  assert.match(sorcerer.combat.classState.events[0].summary, /临时创造/);
  next(sorcerer); // Isolate the exhausted slot check from the action already spent casting it.
  assert.throws(() => sorcerer.resolve({ ability: 'cast-spell', spellId: 'thunderwave', pool: 'created', slotLevel: level }), /created/);
}
const low = c(1); assert.throws(() => low.resolve(create()), /class ability/);
const multiclass = fixture([{ class_id: 'sorcerer', level: 2 }, { class_id: 'wizard', level: 18 }], Object.values(F));
assert.equal(multiclass.runtime.featureResources[SORCERY_POINTS].max, 2); assert.throws(() => multiclass.resolve(create(5)), /resource/);
for (const features of [[F['font-of-magic']], [F['create-spell-slot'], F['convert-spell-slot']]]) {
  const missing = c(20, features); assert.throws(() => missing.resolve(create()), /class ability|unavailable/);
}
const custom = c(20, [], { _features: Object.values(F).map((feature_id) => ({ feature_id, name: feature_id, is_custom: 1 })) });
assert.throws(() => custom.resolve(create()), /class ability/);
const invalid = c(20);
assert.throws(() => invalid.resolve(create(6))); assert.throws(() => invalid.resolve({ ...create(), bonusAvailable: false } as ClassCombatSelection));
invalid.resolve({ ability: 'next-turn' }); assert.throws(() => invalid.resolve(create()), /own turn/);
const unconscious = c(20); unconscious.setHp(0); assert.throws(() => unconscious.resolve(create()), /conscious/);
const incap = readCombatState(null); incap.selfEffects.push({ id: 'stun', name: 'Stun', nameEn: 'Stun', kind: 'other', fromSpell: false, conditions: ['stunned'], expiry: null });
assert.throws(() => c(20, Object.values(F), { combat_state_json: JSON.stringify(incap) }).resolve(create()), /Incapacitated/);

const pool = c(7); pool.resolve(create(5));
assert.throws(() => pool.resolve(convert('created', 5)), /bonus action/);
next(pool); pool.resolve(convert('created', 5));
assert.equal(used(pool), 2); assert.equal(slots(pool)[4].used, 1);
next(pool); pool.resolve(convert('regular', 1)); assert.equal(used(pool), 1); assert.equal(pool.runtime.spellSlotsUsed[0], 1);
next(pool); assert.throws(() => pool.resolve(convert('pact', 2)), /Pact/);
assert.throws(() => pool.resolve(convert('pact', 3)), /excess/);
pool.resolve(convert('pact', 3, true)); assert.equal(used(pool), 0); assert.equal(pool.runtime.pactSlotsUsed, 1);
assert.match(pool.combat.classState.events[0].summary, /2 点舍弃/);
next(pool); assert.throws(() => pool.resolve(convert('regular')), /already full/);
pool.resolve(create()); next(pool);
assert.throws(() => pool.resolve(convert('regular', 9, true)), /Invalid spell slot/);
assert.throws(() => pool.resolve(convert('created', 5, true)), /remaining/);

const empty = c(20); empty.resolve(create(2));
const snapshot = JSON.stringify(empty.runtime);
let runtime = applyCharacterRuntimeAction(empty.runtime, { type: 'spendSpellSlot', pool: 'created', level: 2 });
assert.equal(JSON.stringify(empty.runtime), snapshot, 'created slots are copied before mutation');
assert.deepEqual(runtime.createdSpellSlots?.[1], { total: 1, used: 1 });
runtime = applyCharacterRuntimeAction(runtime, { type: 'returnSpellSlot', pool: 'created', level: 2 });
assert.deepEqual(runtime.createdSpellSlots?.[1], { total: 1, used: 0 });
assert.throws(() => applyCharacterRuntimeAction(runtime, { type: 'returnSpellSlot', pool: 'created', level: 2 }), /spent/);
const short = applyCharacterRuntimeAction(runtime, { type: 'shortRest' });
assert.deepEqual(short.createdSpellSlots, runtime.createdSpellSlots); assert.equal(short.featureResources[SORCERY_POINTS].used, 3);
assert.deepEqual(applyCharacterRuntimeAction(runtime, { type: 'longRest' }).createdSpellSlots, emptyCreatedSpellSlots());
assert.equal(applyCharacterRuntimeAction(runtime, { type: 'longRest' }).featureResources[SORCERY_POINTS].used, 0);
const restored = resolveSorcererRest(empty.character, short, empty.combat);
assert.equal(restored.featureResources[SORCERY_POINTS].used, 0, 'cap restoration at missing points');
const capped = c(20); capped.resolve(create(5));
assert.equal(resolveSorcererRest(capped.character, capped.runtime, capped.combat).featureResources[SORCERY_POINTS].used, 3);
const nineteen = c(19); nineteen.resolve(create(5)); assert.equal(resolveSorcererRest(nineteen.character, nineteen.runtime, nineteen.combat).featureResources[SORCERY_POINTS].used, 7);

const smiter = fixture([{ class_id: 'sorcerer', level: 7 }, { class_id: 'paladin', level: 2 }], [...Object.values(F), 'divine-smite']);
smiter.resolve(create(5));
const preset = { ...newPreset(), name: 'Created-slot smite', sourceType: 'weapon' as const, sourceId: 'rapier', parts: [], weaponOptions: { smite: { pool: 'created' as const, level: 5 } } };
smiter.character.combat_state_json = JSON.stringify({ ...smiter.combat, presets: [preset] });
smiter.resolve({ ability: 'weapon-roll', weaponId: 'rapier', presetId: preset.id, kind: 'damage', hit: true, options: { critical: true, smite: { pool: 'created', level: 5 } }, manual: [12, 40] });
assert.match(smiter.combat.history[0].formula, /10d8/); assert.equal(slots(smiter)[4].used, 1);
assert.equal(smiter.runtime.spellSlotsUsed[0], 0); assert.equal(smiter.runtime.pactSlotsUsed, 0);
assert.throws(() => smiter.resolve({ ability: 'divine-smite', weaponId: 'rapier', hit: true, critical: false, target: 'Orc', meleeAttack: true, pool: 'created', slotLevel: 5, undeadOrFiend: false }), /created/);

for (const reverse of [false, true]) {
  const bonus = fixture([{ class_id: 'sorcerer', level: 3 }, { class_id: 'monk', level: 2 }], [...Object.values(F), 'ki', 'patient-defense']);
  if (reverse) { bonus.resolve({ ability: 'patient-defense' }); assert.throws(() => bonus.resolve(create()), /bonus action/); assert.equal(used(bonus), 0); }
  else { bonus.resolve(create()); assert.throws(() => bonus.resolve({ ability: 'patient-defense' }), /bonus action/); assert.equal(bonus.runtime.featureResources['rule:monk:ki'].used, 0); }
  const caster = c(3);
  if (reverse) { caster.resolve({ ability: 'cast-spell', spellId: 'expeditious-retreat', pool: 'regular', slotLevel: 1 }); assert.throws(() => caster.resolve(create()), /bonus action/); }
  else { caster.resolve(create()); assert.throws(() => caster.resolve({ ability: 'cast-spell', spellId: 'expeditious-retreat', pool: 'regular', slotLevel: 1 }), /bonus action/); caster.resolve({ ability: 'cast-spell', spellId: 'thunderwave', pool: 'created', slotLevel: 1 }); }
}

// Created slots also pay for existing abilities that accept any spell slot.
const speech = fixture([{ class_id: 'sorcerer', level: 3 }, { class_id: 'bard', level: 6 }], [...Object.values(F), 'eloquence--universal-speech--lvl6']);
speech.resolve(create()); speech.resolve({ ability: 'universal-speech', targets: ['Ally'], within60: true, payment: { pool: 'created', level: 1 } });
assert.equal(slots(speech)[0].used, 1); assert.equal(speech.runtime.featureResources['rule:bard:universal-speech'].used, 0);
const creator = fixture([{ class_id: 'sorcerer', level: 5 }, { class_id: 'bard', level: 6 }], [...Object.values(F), 'creation--performance-of-creation--lvl3', 'creation--animating-performance--lvl6']);
creator.resolve(create(3)); creator.resolve({ ability: 'animating-performance', name: 'Statue', size: 'medium', eligibleItemWithin30: true, payment: { pool: 'created', level: 3 } });
assert.equal(slots(creator)[2].used, 1);

// Divine Soul recovery uses HP and its own long-rest charge, never sorcery points.
const recover = { ability: 'unearthly-recovery', bonusAvailable: true } as const;
const recoveryPool = 'rule:sorcerer:divine-soul--unearthly-recovery--lvl18';
const divine = (hp = 49, maxHp = 100, level = 18, origin = 'divine-soul') => c(level, [F['unearthly-recovery']], {
  max_hp: maxHp, current_hp: hp, _classes: [{ class_id: 'sorcerer', subclass_id: origin, level }],
});
const soul = divine(); soul.resolve(recover);
assert.equal(soul.runtime.currentHp, 99); assert.equal(soul.runtime.featureResources[recoveryPool].used, 1);
assert.equal(soul.runtime.featureResources[SORCERY_POINTS], undefined);
assert.equal(soul.combat.classState.attacks.bonusUsed, true);
assert.match(soul.combat.classState.events[0].summaryEn, /regained 50/);
next(soul); soul.setHp(1); assert.throws(() => soul.resolve(recover), /resource/i);
const oddSoul = divine(50, 101); oddSoul.resolve(recover); assert.equal(oddSoul.runtime.currentHp, 100);
assert.throws(() => divine(50).resolve(recover), /fewer than half/);
assert.throws(() => divine(0).resolve(recover), /conscious|bonus action|Incapacitated/);
assert.throws(() => divine(1, 100, 17).resolve(recover), /class ability/);
assert.throws(() => divine(1, 100, 18, 'wild-magic').resolve(recover), /Divine Soul/);
const outside = divine(); outside.resolve({ ability: 'next-turn' }); assert.throws(() => outside.resolve(recover), /own turn/);
const spentBonus = divine();
spentBonus.character.combat_state_json = JSON.stringify({ ...spentBonus.combat, classState: { ...spentBonus.combat.classState, attacks: { ...spentBonus.combat.classState.attacks, bonusUsed: true } } });
assert.throws(() => spentBonus.resolve(recover), /bonus action/);
const fakeSoul = c(18, [], { _classes: [{ class_id: 'sorcerer', level: 18, subclass_id: 'divine-soul' }], current_hp: 1,
  _features: [{ feature_id: F['unearthly-recovery'], name: 'Fake', is_custom: 1 }] });
assert.throws(() => fakeSoul.resolve(recover), /class ability/);

const wingFeature = F['otherworldly-wings'];
const winged = (origin = 'divine-soul', level = 14) => fixture([{ class_id: 'sorcerer', level }], [wingFeature, 'divine-soul--option--good'], {
  _classes: [{ class_id: 'sorcerer', level, subclass_id: origin }],
});
const manifest = { ability: 'otherworldly-wings', manifest: true, bonusAvailable: true } as const;
const dismiss = { ...manifest, manifest: false };
const boostedAngel=winged();boostedAngel.resolve(manifest);
boostedAngel.resolve({ability:'longstrider-receive',caster:'Druid',remainingSeconds:3600,selfTargetAndSpellResolved:true});assert.equal(divineFlightSpeed(boostedAngel.character,boostedAngel.combat),40);
boostedAngel.resolve({ability:'haste-receive',caster:'Wizard',remainingSeconds:60,willingSelfAndSpellResolved:true,concentrationMaintained:true});assert.equal(divineFlightSpeed(boostedAngel.character,boostedAngel.combat),80);
boostedAngel.resolve({ability:'haste-receive',caster:'Second wizard',remainingSeconds:60,willingSelfAndSpellResolved:true,concentrationMaintained:true});assert.equal(divineFlightSpeed(boostedAngel.character,boostedAngel.combat),80);
boostedAngel.resolve({ability:'haste-end',id:boostedAngel.combat.classState.haste![0].id,reason:'dispelled',resolvedAtTable:true});assert.equal(divineFlightSpeed(boostedAngel.character,boostedAngel.combat),0);
boostedAngel.resolve({ability:'haste-time',seconds:12,elapsedInGame:true});assert.equal(divineFlightSpeed(boostedAngel.character,boostedAngel.combat),80);
console.log('PASS Divine Soul wings: Longstrider and Haste, no stacking, overlapping lethargy and recovery');
const angel = winged(); angel.resolve(manifest);
assert.equal(angel.combat.classState.sorcerer.wings?.appearance, 'eagle');
assert.equal(divineFlightSpeed(angel.character, angel.combat), 30);
assert.equal(angel.combat.classState.attacks.bonusUsed, true);
assert.throws(() => angel.resolve(dismiss), /bonus action/);
next(angel); assert.throws(() => angel.resolve(manifest), /requested state/);
angel.resolve(dismiss); assert.equal(divineFlightSpeed(angel.character, angel.combat), null);
next(angel); angel.resolve(manifest);
const restrained = angel.combat;
restrained.selfEffects.push({id:'net',name:'Net',nameEn:'Net',kind:'other',fromSpell:false,conditions:['restrained'],expiry:null});
assert.equal(divineFlightSpeed(angel.character, restrained), 0);
applyConditionConsequences(angel.character, restrained); assert.ok(restrained.classState.sorcerer.wings);
restrained.selfEffects[0].conditions = ['stunned'];
applyConditionConsequences(angel.character, restrained); assert.equal(restrained.classState.sorcerer.wings, null);
assert.match(restrained.classState.events[0].summaryEn, /ended your wings/);
restrained.selfEffects = []; applyConditionConsequences(angel.character, restrained); assert.equal(restrained.classState.sorcerer.wings, null);
const deadWings = angel.combat; applyConditionConsequences({...angel.character, current_hp:0},deadWings); assert.equal(deadWings.classState.sorcerer.wings,null);
const removedWings = angel.combat; applyConditionConsequences({...angel.character,features:[]},removedWings); assert.equal(removedWings.classState.sorcerer.wings,null);
assert.throws(() => winged('wild-magic').resolve(manifest), /Divine Soul/);
assert.throws(() => winged('divine-soul',13).resolve(manifest), /class ability/);
const offTurn = winged(); offTurn.resolve({ability:'next-turn'}); assert.throws(() => offTurn.resolve(manifest), /own turn/);
assert.equal(combatStateSchema.parse({...angel.combat, classState:{...angel.combat.classState, sorcerer:{createdSlots:angel.combat.classState.sorcerer.createdSlots}}}).classState.sorcerer.wings,null);

const divineMagic = 'divine-soul--divine-magic--lvl1';
const divineCaster = fixture([{class_id:'sorcerer',level:3}], [divineMagic,'divine-soul--option--evil'], {
  _classes:[{class_id:'sorcerer',level:3,subclass_id:'divine-soul'}],
  _spells:[{spell_id:'inflict-wounds',is_prepared:0}, {spell_id:'sacred-flame',is_prepared:0}],
});
const clericSpell = divineCaster.character.spells.find(spell=>spell.spell_id==='inflict-wounds')!;
assert.deepEqual(castingSources(divineCaster.character,clericSpell,['cleric']),['sorcerer']);
const divineCast = divineCaster.resolve({ability:'cast-spell',spellId:'inflict-wounds',pool:'regular',slotLevel:1});
assert.equal(divineCast.combat.classState.spellCasts.at(-1)?.castingClass,'sorcerer');
assert.deepEqual(castingSources({...divineCaster.character,features:[]},clericSpell,['cleric']),[]);
assert.deepEqual(castingSources({...divineCaster.character,classes:[{...divineCaster.character.classes[0],subclass_id:'wild-magic'}]},clericSpell,['cleric']),[]);
const grant = {...clericSpell,casting_origin:'feature' as const,spellcasting_source:'sorcerer',grant_owner_id:'divine-soul--option--evil'};
assert.deepEqual(castingSources(divineCaster.character,grant,['cleric']),['sorcerer']);
assert.deepEqual(castingSources({...divineCaster.character,features:[]},grant,['cleric']),[]);
db.close(); ruleDb.close();
console.log('Sorcerer rules: 2014 costs/levels, capped points, independent created/regular/pact pools, action timing, slot consumers/presets, short-rest restoration, long-rest expiry and Divine Soul recovery gates passed');

