import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { castMetamagicProfiles as M, knowsCastMetamagic, prepareCastMetamagic } from '../shared/spell-metamagic.js';
import { spellCastRecordSchema, type CastMetamagic } from '../shared/spell-cast-state.js';
import { BLADESINGER_EXTRA } from '../shared/attack-actions.js';
import { SORCERER_FEATURES as F, SORCERY_POINTS } from '../shared/sorcerer-combat.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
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
    _spells: ['hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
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


const picks = (options: CastMetamagic[]) => options.map((option, i) => {
  const level = i < 2 ? 3 : i === 2 ? 10 : 17;
  return { choice_id: `choice--core--metamagic--${level}`, owner_type: 'class_feature', owner_id: `metamagic-${i < 2 ? 1 : i === 2 ? 2 : 3}`,
    class_id: 'sorcerer', option_type: 'class_feature', option_id: M[option].feature, level };
});
const opts: CastMetamagic[] = ['quickened', 'subtle', 'distant', 'extended'];
const features = [...Object.values(F), 'metamagic-1', 'metamagic-2', 'metamagic-3', ...opts.map((option) => M[option].feature)];
const c = (level = 20, options = opts, extra = {}) => fixture([{ class_id: 'sorcerer', level }], features, { _rule_choices: picks(options), ...extra });

{
 const owner=c(),state=owner.combat;state.classState.sorcerer.surge={records:[],bonusCasting:{sourceId:crypto.randomUUID(),seconds:60}};
 const accelerated={...owner.character,combat_state_json:JSON.stringify(state)};
 const spell=rules.spell!('fire-bolt')!,originalTime=spell.casting_time;
 const automatic=prepareCastMetamagic(accelerated,spell);assert.equal(automatic.spell.casting_time,'1 bonus action');assert.equal(automatic.cost,0);assert.equal(spell.casting_time,originalTime);
 assert.equal(prepareCastMetamagic(accelerated,spell,'quickened').error,'action');
 assert.equal(prepareCastMetamagic(accelerated,spell,'subtle').spell.casting_time,'1 bonus action');
 for(const id of ['shield','mending','misty-step']){const other=rules.spell!(id)!;assert.equal(prepareCastMetamagic(accelerated,other).spell.casting_time,other.casting_time);}
 state.classState.sorcerer.surge.bonusCasting!.seconds=0;
 assert.equal(prepareCastMetamagic({...accelerated,combat_state_json:JSON.stringify(state)},spell).spell.casting_time,originalTime);
}
const cast = (spellId: string, metamagic?: CastMetamagic, slotLevel?: number, pool: 'regular' | 'pact' | 'created' = 'regular'): ClassCombatSelection => ({ ability: 'cast-spell', spellId, metamagic, ...(slotLevel ? { slotLevel, pool } : {}) });
const latest = (f: ReturnType<typeof c>) => f.combat.classState.spellCasts[0];
const used = (f: ReturnType<typeof c>) => f.runtime.featureResources[SORCERY_POINTS]?.used ?? 0;
const next = (f: ReturnType<typeof c>) => { f.resolve({ ability: 'next-turn' }); f.resolve({ ability: 'start-own-turn' }); };

// Actual selected options, their owners and class levels determine eligibility.
assert.equal(c(1).combat.classState.spellCasts.length, 0);
for (const level of [1, 2]) assert.throws(() => c(level).resolve(cast('fire-bolt', 'quickened')), /eligible Metamagic/);
assert.throws(() => c(3, opts, { _rule_choices: [] }).resolve(cast('fire-bolt', 'quickened')), /eligible Metamagic/);
assert.throws(() => c(9, opts).resolve(cast('fire-bolt', 'distant')), /eligible Metamagic/);
assert.throws(() => c(16, opts).resolve(cast('haste', 'extended', 3)), /eligible Metamagic/);
assert.equal(knowsCastMetamagic(c(10).character, 'distant'), true);
assert.equal(knowsCastMetamagic(c(17).character, 'extended'), true);
const forged = c(20, opts, { _features: features.map((id) => ({ feature_id: id, name: id, is_custom: id === M.quickened.feature ? 1 : 0 })) });
assert.throws(() => forged.resolve(cast('fire-bolt', 'quickened')), /eligible Metamagic/);
const extraPick = c(); extraPick.character.ruleChoices.push({ ...extraPick.character.ruleChoices[0], option_id: 'metamagic-careful-spell' });
assert.throws(() => extraPick.resolve(cast('fire-bolt', 'quickened')), /eligible Metamagic/);
assert.throws(() => classCombatCommandSchema.parse({ type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: 1, selection: { ability: 'cast-spell', spellId: 'fire-bolt', metamagic: ['quickened', 'subtle'] } }));

const q = c(3); q.resolve(cast('fire-bolt', 'quickened'));
assert.equal(used(q), 2); assert.deepEqual(q.runtime.spellSlotsUsed, [0, 0, 0]);
assert.equal(latest(q).effective.castingTime, '1 bonus action'); assert.equal(latest(q).original.castingTime, '1 action');
assert.equal(latest(q).castingClass, 'sorcerer'); assert.equal(latest(q).pool, null); assert.equal(q.combat.history.length, 0);
assert.throws(() => q.resolve(cast('thunderwave', undefined, 1)), /one-action cantrips/);
assert.throws(() => q.resolve(cast('fire-bolt', 'quickened')), /one-action cantrips/);
q.resolve(cast('mage-hand')); assert.equal(used(q), 2);
next(q); q.runtime.featureResources[SORCERY_POINTS].used = 0;
q.resolve(cast('thunderwave', 'quickened', 3)); assert.equal(latest(q).baseLevel, 1); assert.equal(latest(q).castLevel, 3);
assert.equal(q.runtime.spellSlotsUsed[2], 1); assert.equal(q.combat.classState.spellTiming.bonus, true);
q.resolve(cast('fire-bolt')); assert.equal(used(q), 2);
const prior = c(); prior.resolve(cast('thunderwave', undefined, 1));
assert.throws(() => prior.resolve(cast('fire-bolt', 'quickened')), /one-action cantrips/);
for (const [id, level] of [['misty-step', 2], ['counterspell', 3], ['mending', undefined]] as const) assert.throws(() => c().resolve(cast(id, 'quickened', level)), /casting time of one action/);
const poor = c(); poor.runtime.featureResources[SORCERY_POINTS].used = 20;
assert.throws(() => poor.resolve(cast('thunderwave', 'quickened', 1)), /No feature resource/); assert.equal(poor.combat.classState.spellCasts.length, 0);
// Incapacitation and HP use the existing authoritative action gate.
const down = c(); down.setHp(0); assert.throws(() => down.resolve(cast('fire-bolt', 'quickened')), /conscious/);

const d = c(20,opts,{_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:20}],_features:[...features,'divine-soul--divine-magic--lvl1'].map(feature_id=>({feature_id,name:feature_id}))}); d.resolve(cast('cure-wounds', 'distant', 1)); assert.equal(latest(d).effective.range, '30 feet'); assert.equal(latest(d).original.range, 'Touch');
next(d); d.resolve(cast('fire-bolt', 'distant')); assert.equal(latest(d).effective.range, '240 feet');
assert.throws(() => c().resolve(cast('shield', 'distant', 1)), /range of at least 5 feet/);
assert.throws(() => c().resolve(cast('thunderwave', 'distant', 1)), /range of at least 5 feet/);
assert.equal(prepareCastMetamagic(d.character, { range: '1 mile' }, 'distant').spell.range, '2 miles');
assert.equal(prepareCastMetamagic(d.character, { range: '3 feet' }, 'distant').error, 'range');
assert.equal(prepareCastMetamagic(d.character, { range: 'Sight' }, 'distant').error, 'range');
const counter = c(); counter.resolve(cast('counterspell', 'distant', 3));
assert.equal(latest(counter).effective.range, '120 feet'); assert.match(latest(counter).effective.castingTime, /within 60 feet/);
assert.equal(counter.combat.classState.reactionUsed, true);
assert.throws(() => counter.resolve(cast('shield', 'subtle', 1)), /reaction was already used/);
next(counter); counter.resolve(cast('shield', 'subtle', 1)); assert.equal(latest(counter).effective.components, '[]');

const subtle = c(); subtle.resolve(cast('chromatic-orb', 'subtle', 1));
assert.equal(latest(subtle).effective.components, '["M"]');
assert.equal(latest(subtle).effective.material, rules.spell('chromatic-orb')!.material);
assert.equal(latest(subtle).original.components, rules.spell('chromatic-orb')!.components);
assert.equal(used(subtle), 1);
const extended = c(); extended.resolve(cast('haste', 'extended', 3));
assert.equal(latest(extended).effective.duration, 'Concentration, up to 2 minutes');
assert.equal(extended.combat.concentration, 'haste');
next(extended); extended.resolve(cast('mage-armor', 'extended', 1)); assert.equal(latest(extended).effective.duration, '16 hours');
assert.equal(extended.combat.concentration, 'haste');
assert.equal(prepareCastMetamagic(extended.character, { duration: '18 hours' }, 'extended').spell.duration, '24 hours');
for (const duration of ['1 round', 'Instantaneous', 'Until dispelled', '24 hours', '7 days']) assert.equal(prepareCastMetamagic(extended.character, { duration }, 'extended').error, 'duration');
assert.throws(() => c().resolve(cast('shield', 'extended', 1)), /duration of at least 1 minute/);

// Mixed durations require a player-selected lasting effect; normal casts stay unchanged.
for (const spellId of ['control-flames', 'mold-earth', 'shape-water']) {
  const f = c(), original = rules.spell(spellId)!;
  assert.equal(prepareCastMetamagic(f.character, original, 'extended').error, 'durationChoice');
  assert.equal(prepareCastMetamagic(f.character, { ...original, id: 123, spell_id: spellId }, 'extended', { extendedMode: 'lasting' }).spell.duration, '2 hours');
  assert.throws(() => f.resolve(cast(spellId, 'extended')), /Choose a one-hour lasting effect/);
  f.resolve({ ability: 'cast-spell', spellId, metamagic: 'extended', extendedMode: 'lasting' });
  assert.equal(used(f), 1); assert.deepEqual(f.runtime.spellSlotsUsed, [0, 0, 0]);
  assert.equal(latest(f).effective.duration, '2 hours'); assert.equal(latest(f).original.duration, original.duration);
  assert.equal(latest(f).extendedMode, 'lasting'); assert.equal(original.duration, rules.spell(spellId)!.duration);
  assert.throws(() => f.resolve({ ability: 'cast-spell', spellId, metamagic: 'subtle', extendedMode: 'lasting' }), /only applies to Extended Spell/);
  assert.throws(() => f.resolve({ ability: 'cast-spell', spellId, extendedMode: 'lasting' }), /only applies to Extended Spell/);
  next(f); f.resolve(cast(spellId)); assert.equal(latest(f).effective.duration, original.duration); assert.equal(latest(f).extendedMode, null); assert.equal(used(f), 1);
}
assert.throws(() => c().resolve({ ability: 'cast-spell', spellId: 'mage-armor', metamagic: 'extended', slotLevel: 1, pool: 'regular', extendedMode: 'lasting' }), /only applies to Extended Spell/);
const summonOriginal = rules.spell('summon-aberration')!;
assert.equal(prepareCastMetamagic(extended.character, summonOriginal, 'extended').spell.duration, 'Concentration, up to 2 hours');
assert.equal(summonOriginal.duration, 'Concentration, up to 1 hour.');
assert.equal(spellCastRecordSchema.parse({ ...latest(extended), extendedMode: undefined }).extendedMode, null);

const created = c(); created.resolve({ ability: 'create-spell-slot', level: 3, bonusAvailable: true });
assert.throws(() => created.resolve(cast('fire-bolt', 'quickened')), /bonus action was already used/);
next(created); created.resolve(cast('thunderwave', 'quickened', 3, 'created'));
assert.equal(latest(created).pool, 'created'); assert.equal(created.combat.classState.sorcerer.createdSlots[2].used, 1);
assert.deepEqual(created.runtime.spellSlotsUsed, [0, 0, 0]);
const mixed = c(20, opts, { _classes: [{ class_id: 'sorcerer', level: 3 }, { class_id: 'bard', level: 3 }] });
assert.throws(() => mixed.resolve(cast('thunderwave', 'quickened', 1)), /which class/);
mixed.resolve({ ...cast('thunderwave', 'quickened', 1), castingClass: 'bard' }); assert.equal(latest(mixed).castingClass, 'bard');
const low = c(20, opts, { _classes: [{ class_id: 'sorcerer', level: 2 }, { class_id: 'bard', level: 18 }] });
assert.throws(() => low.resolve(cast('fire-bolt', 'quickened')), /eligible Metamagic/);
const wrongOwner = c(); wrongOwner.character.ruleChoices[0].owner_id = 'metamagic-adept';
assert.throws(() => wrongOwner.resolve(cast('fire-bolt', 'quickened')), /eligible Metamagic/);

const singer = fixture([{ class_id: 'sorcerer', level: 3 }, { class_id: 'wizard', level: 6 }], [...features, BLADESINGER_EXTRA], { _rule_choices: picks(['quickened', 'subtle']) });
singer.resolve({ ability: 'start-attack-action', source: 'normal', actionAvailable: true });
const replacement = { sequenceId: singer.combat.classState.attacks.action!.id, index: 0 };
assert.throws(() => singer.resolve({ ...cast('fire-bolt', 'quickened'), castingClass: 'wizard', attackReplacement: replacement }), /one-action cantrip/);
singer.resolve({ ...cast('fire-bolt', 'subtle'), castingClass: 'wizard', attackReplacement: replacement });
assert.equal(singer.combat.classState.attacks.action!.strikes[0].outcome, 'spell');
const knight = fixture([{ class_id: 'sorcerer', level: 3 }, { class_id: 'fighter', level: 7 }], [...features, 'eldritch-knight--war-magic--lvl7'], { _rule_choices: picks(['quickened']) });
knight.resolve(cast('fire-bolt', 'quickened')); assert.equal(knight.combat.classState.attacks.magic, null);
next(knight); knight.resolve(cast('fire-bolt')); assert.ok(knight.combat.classState.attacks.magic);
for (let i = 0; i < 24; i++) {next(extended);extended.resolve(cast('fire-bolt'));}
assert.equal(extended.combat.classState.spellCasts.length, 20);
assert.equal(combatStateSchema.parse({ ...extended.combat, classState: { ...extended.combat.classState, spellCasts: undefined } }).classState.spellCasts.length, 0);

{
 const pending=readCombatState(null),sourceId=crypto.randomUUID();pending.classState.sorcerer.surge={records:[],nextSave:{sourceId,seconds:60}};
 const owner=c(20,opts,{combat_state_json:JSON.stringify(pending)});
 owner.resolve(cast('fire-bolt'));assert.equal(owner.combat.classState.sorcerer.surge!.nextSave!.seconds,60);next(owner);
 assert.throws(()=>owner.resolve(cast('thunderwave')));assert.ok(owner.combat.classState.sorcerer.surge!.nextSave!.seconds>0);
 owner.resolve({ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,targets:{targets:[{name:'Target A',metamagic:false},{name:'Target B',metamagic:false},{name:'Target C',metamagic:false}],eligibleTargets:true,carefulSavesNow:false,targetNotCharmer:true}});
 const receipt=owner.combat.classState.spellCasts[0];assert.equal(receipt.surgeSaveId,sourceId);assert.equal(owner.combat.classState.sorcerer.surge!.nextSave!.seconds,0);
 const save={ability:'spell-target-save' as const,castId:receipt.id,index:0,number:1,saveAbility:'con' as const,result:'roll' as const,rolls:[3,18]};
 owner.resolve(save);let session=owner.combat.classState.spellSaves.at(-1)!;assert.equal(session.targets[0].saves[0].mode,'disadvantage');assert.equal(session.targets[0].saves[0].total,3);
 owner.resolve({...save,index:1,advantage:true,rolls:[12]});session=owner.combat.classState.spellSaves.at(-1)!;assert.equal(session.targets[1].saves[0].mode,'normal');
 owner.resolve({ ability: 'spell-save-applied', castId: receipt.id, index: 0, saveId: session.targets[0].saves[0].id });
 owner.resolve({ ability: 'wild-surge-time', seconds: 60, elapsedInGame: true });
 assert.throws(() => owner.resolve({ ...save, number: 2 }), /Each target saves only once/);
 owner.resolve({ ...save, index: 2 });
 assert.equal(owner.combat.classState.spellSaves.at(-1)!.targets[2].saves[0].mode, 'disadvantage');
 next(owner);owner.resolve(cast('thunderwave',undefined,1));assert.equal(owner.combat.classState.spellCasts[0].surgeSaveId,undefined);
 const expired=c(20,opts,{combat_state_json:JSON.stringify(pending)});expired.resolve({ability:'wild-surge-time',seconds:60,elapsedInGame:true});expired.resolve(cast('thunderwave',undefined,1));assert.equal(expired.combat.classState.spellCasts[0].surgeSaveId,undefined);
}

{
 const pending=readCombatState(null),sourceId=crypto.randomUUID();pending.classState.sorcerer.surge={records:[],nextDamage:{sourceId,seconds:60}};
 const owner=c(20,opts,{combat_state_json:JSON.stringify(pending)});owner.resolve(cast('mage-hand'));assert.equal(owner.combat.classState.sorcerer.surge!.nextDamage!.seconds,60);next(owner);
 assert.throws(()=>owner.resolve(cast('thunderwave')));assert.ok(owner.combat.classState.sorcerer.surge!.nextDamage!.seconds>0);
 owner.resolve(cast('thunderwave',undefined,2));const castId=owner.combat.classState.spellCasts[0].id;assert.equal(owner.combat.classState.spellCasts[0].surgeDamageId,sourceId);
 assert.throws(()=>owner.resolve({ability:'spell-roll-damage',castId,index:0,rolls:[[1,1,1]]}));owner.resolve({ability:'spell-roll-damage',castId,index:0});const damage=owner.combat.classState.spellRolls.at(-1)!.instances[0].damage!;assert.equal(damage.total,24);assert.ok(damage.parts[0].maximized);
 assert.throws(()=>owner.resolve({ability:'spell-empower',castId,index:0,damageId:damage.id,expectedDamageRevision:1,dice:[{part:0,die:0}]}));
 next(owner);owner.resolve(cast('thunderwave',undefined,1));assert.equal(owner.combat.classState.spellCasts[0].surgeDamageId,undefined);
 const expired=c(20,opts,{combat_state_json:JSON.stringify(pending)});expired.resolve({ability:'wild-surge-time',seconds:60,elapsedInGame:true});expired.resolve(cast('thunderwave',undefined,1));assert.equal(expired.combat.classState.spellCasts[0].surgeDamageId,undefined);
}
// Unresolved original companions reserve history; imported aliases do not block new casts.
for(const ownership of ['original','copy','legacy']){
 const owner=c();owner.resolve(cast('mage-hand'));next(owner);const state=owner.combat,template=state.classState.spellCasts[0];
 state.classState.spellCasts=Array.from({length:20},()=>spellCastRecordSchema.parse({...template,id:crypto.randomUUID(),spellId:'dimension-door',dimensionDoor:{to:'History landing',feet:50,destinationMethod:'visualized',destinationOccupied:false,carriedWeight:0,companion:{name:'Companion',size:'Medium',feet:5,willing:true,gearWeight:0,carryingCapacity:50},failed:false,failureDice:[],forceDamage:0,companionPending:true,casterCharacterId:ownership==='legacy'?undefined:owner.character.id!+(ownership==='copy'?10000:0)}}));
 owner.character.combat_state_json=JSON.stringify(state);
 if(ownership==='copy'){owner.resolve(cast('mage-hand'));assert.equal(owner.combat.classState.spellCasts.length,20);assert.equal(owner.combat.classState.spellCasts[0].spellId,'mage-hand');}
 else assert.throws(()=>owner.resolve(cast('mage-hand')),/Resolve pending Dimension Door companions/);
}
console.log('Spell casting: owned choices/levels, atomic Metamagic costs, cast snapshots, source/pool isolation, quickened timing, reactions, components, range/duration, attack replacement and rollback passed');
