import {setConcentration} from '../shared/concentration.js';
import assert from 'node:assert/strict';
import { newPreset } from '../src/lib/combat-presets.js';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState, emptyCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { attackProfile, extraAttackFeatures, BLADESINGER_EXTRA, THIRSTING_BLADE } from '../shared/attack-actions.js';
import { BATTLE_MAGIC, WAR_MAGIC, IMPROVED_WAR_MAGIC } from '../shared/spell-source.js';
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
  const id = createCharacterRecord(db, { combat_state_json: JSON.stringify({ ...emptyCombatState(), turnMode: 'tracked' }), name: 'Weapon rules', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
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


type Fixture = ReturnType<typeof fixture>;
const start = (c: Fixture, source: 'normal' | 'surge' | 'haste' | 'other' = 'normal', pactWeaponId?: string) => c.resolve({ ability: 'start-attack-action', source, actionAvailable: true, reason: source === 'other' ? 'Table-granted action' : '', pactWeaponId });
const turn = (c: Fixture) => { c.resolve({ ability: 'next-turn' }); c.resolve({ ability: 'start-own-turn' }); };
const strike = (c: Fixture, index: number, kind: 'attack' | 'damage' | 'miss', extra = {}, source: 'action' | 'magic' = 'action'): ClassCombatSelection => ({
  ability: 'sequence-strike', sequenceId: source === 'action' ? c.combat.classState.attacks.action!.id : c.combat.classState.attacks.magic!.id,
  source, index, kind, weaponId: 'rapier', options: {}, hit: true, bonusAvailable: true, ...extra,
});
const cast = (spellId: string, extra = {}): ClassCombatSelection => ({ ability: 'cast-spell', spellId, ...extra });
for (const [cls, level, id] of extraAttackFeatures) {
  const low = fixture([{ class_id: cls, level: level - 1 }], [id]); assert.equal(attackProfile(low.character).count, 1);
  const c = fixture([{ class_id: cls, level }], [id]); start(c); assert.equal(c.combat.classState.attacks.action!.strikes.length, 2);
}
for (const level of [1, 4, 5, 10, 11, 19, 20]) {
  const c = fixture([{ class_id: 'fighter', level }], ['extra-attack-1']);
  assert.equal(attackProfile(c.character).count, level < 5 ? 1 : level < 11 ? 2 : level < 20 ? 3 : 4);
}
const f = fixture([{ class_id: 'fighter', level: 20 }], ['extra-attack-3','action-surge-2-uses']);
start(f); f.resolve(strike(f, 0, 'attack'), () => 20);
assert.throws(() => f.resolve(strike(f, 0, 'damage')), /critical hit/);
assert.throws(() => f.resolve(strike(f, 0, 'miss')), /critical hit/);
assert.throws(() => f.resolve(strike(f, 0, 'damage', { weaponId: 'longsword', options: { critical: true } })), /original weapon/);
f.resolve(strike(f, 0, 'damage', { options: { critical: true } }));
assert.equal(f.combat.history[0].rows[0].dice.length, 2);
assert.throws(() => f.resolve(strike(f, 0, 'damage')), /already resolved/);
f.resolve(strike(f, 1, 'attack'), () => 1);
assert.throws(() => f.resolve(strike(f, 1, 'damage')), /natural 1/); f.resolve(strike(f, 1, 'miss'));
f.resolve(strike(f, 2, 'damage', { manual: [10] }));
assert.equal(f.combat.classState.attacks.completedAction, false);
assert.throws(() => start(f, 'other'), /current Attack/);
f.resolve({ ability: 'finish-attack-action', sequenceId: f.combat.classState.attacks.action!.id });
assert.equal(f.combat.classState.attacks.completedAction, true);
assert.throws(() => start(f), /already used/);
assert.throws(() => start(f, 'surge'), /Action Surge/);
f.resolve({ ability: 'action-surge' }); start(f, 'surge'); assert.equal(f.combat.classState.attacks.action!.strikes.length, 4);
assert.equal(f.runtime.featureResources['rule:fighter:action-surge'].used, 1);
f.resolve({ ability: 'finish-attack-action', sequenceId: f.combat.classState.attacks.action!.id });
assert.throws(() => start(f, 'surge'), /Action Surge/);
f.resolve({ability:'haste-receive',caster:'Scene caster',remainingSeconds:60,willingSelfAndSpellResolved:true,concentrationMaintained:true});start(f, 'haste'); assert.equal(f.combat.classState.attacks.action!.strikes.length, 1);
assert.throws(() => f.resolve({ ability: 'sequence-maneuver', sequenceId: f.combat.classState.attacks.action!.id, index: 0, maneuver: 'shove', target: 'Orc', outcome: 'success', resolvedAtTable: true }), /only permits weapon/);
f.resolve(strike(f, 0, 'miss')); assert.throws(() => start(f, 'haste'), /already used/);
const multi = fixture([{ class_id: 'fighter', level: 11 },{ class_id: 'monk', level: 5 }], ['extra-attack-1','monk-extra-attack']); assert.equal(attackProfile(multi.character).count, 3);
const pact = fixture([{ class_id: 'warlock', level: 5 }], [THIRSTING_BLADE,'pact-of-the-blade']);
start(pact); assert.equal(pact.combat.classState.attacks.action!.strikes.length, 1); turn(pact);
start(pact, 'normal','rapier'); assert.equal(pact.combat.classState.attacks.action!.strikes.length, 2);
assert.throws(() => pact.resolve(strike(pact, 0, 'attack', { weaponId: 'dagger' })), /pact weapon/);
pact.resolve(strike(pact, 0, 'damage'));pact.resolve(strike(pact, 1, 'damage'));
const bladesinger = fixture([{ class_id: 'wizard', level: 6 }], [BLADESINGER_EXTRA]);
start(bladesinger);
const replace = (c: Fixture, index: number, spellId = 'mage-hand', extra = {}) => cast(spellId, { attackReplacement: { sequenceId: c.combat.classState.attacks.action!.id, index }, ...extra });
assert.throws(() => bladesinger.resolve(replace(bladesinger, 0, 'mending')), /one-action cantrip/);
assert.throws(() => bladesinger.resolve(replace(bladesinger, 0, 'thunderwave', {pool:'regular',slotLevel:1})), /one-action cantrip/);
bladesinger.resolve(replace(bladesinger, 0)); assert.equal(bladesinger.combat.classState.attacks.action!.strikes[0].outcome, 'spell');
assert.throws(() => bladesinger.resolve(replace(bladesinger, 1, 'fire-bolt')), /one-action cantrip/);
bladesinger.resolve(strike(bladesinger, 1, 'damage'));assert.equal(bladesinger.combat.classState.attacks.completedAction,true);
bladesinger.resolve({ability:'haste-receive',caster:'Scene caster',remainingSeconds:60,willingSelfAndSpellResolved:true,concentrationMaintained:true});start(bladesinger,'haste');assert.throws(() => bladesinger.resolve(replace(bladesinger,0)), /cannot replace/);
const bard = fixture([{ class_id: 'bard', level: 14 }], [BATTLE_MAGIC]);
assert.equal(bard.combat.classState.attacks.magic,null);
bard.resolve(cast('vicious-mockery')); assert.equal(bard.combat.classState.attacks.magic!.featureId, BATTLE_MAGIC);
assert.deepEqual(bard.runtime.spellSlotsUsed,[0,0,0]);
assert.throws(() => bard.resolve(strike(bard,0,'attack',{bonusAvailable:false},'magic')), /bonus action is available/);
bard.resolve(strike(bard,0,'attack',{},'magic'),()=>20);
assert.throws(() => bard.resolve(strike(bard,0,'damage',{},'magic')), /critical hit/);
bard.resolve(strike(bard,0,'damage',{options:{critical:true}},'magic'));
assert.equal(bard.combat.history[0].rows[0].dice.length,2);
assert.throws(() => bard.resolve(strike(bard,0,'attack',{},'magic')), /already resolved/);
assert.throws(() => bard.resolve(cast('healing-word',{pool:'regular',slotLevel:1})), /bonus action/);
turn(bard);bard.resolve(cast('shield',{pool:'regular',slotLevel:1}));assert.equal(bard.combat.classState.attacks.magic,null,'reaction does not grant the bonus attack');
turn(bard);bard.resolve(cast('mending'));assert.equal(bard.combat.classState.attacks.magic,null,'a minute-long spell is not this one-action trigger');
const ambiguous = fixture([{class_id:'bard',level:14},{class_id:'wizard',level:6}],[BATTLE_MAGIC,BLADESINGER_EXTRA]);
assert.throws(() => ambiguous.resolve(cast('thunderwave',{pool:'regular',slotLevel:1})),/Choose which class/);
ambiguous.resolve(cast('thunderwave',{pool:'regular',slotLevel:1,castingClass:'wizard'}));assert.equal(ambiguous.combat.classState.attacks.magic,null);
turn(ambiguous);start(ambiguous);ambiguous.resolve(replace(ambiguous,0,'mage-hand',{castingClass:'bard'}));assert.equal(ambiguous.combat.classState.attacks.magic!.featureId,BATTLE_MAGIC,'the action included casting a bard cantrip');
ambiguous.resolve(strike(ambiguous,1,'damage'));ambiguous.resolve(strike(ambiguous,0,'damage',{},'magic'));
const secret = fixture([{class_id:'bard',level:14}],[BATTLE_MAGIC,'magical-secrets-1'],{ _spells:[{spell_id:'fireball',casting_origin:'feature',spellcasting_source:'Bard'}],
  _rule_choices:[{choice_id:'secret',option_type:'spell',option_id:'fireball',owner_type:'class_feature',owner_id:'magical-secrets-1',class_id:'bard',level:10}] });
secret.resolve(cast('fireball',{pool:'regular',slotLevel:3}));assert.equal(secret.runtime.spellSlotsUsed[2],1);assert.equal(secret.combat.classState.attacks.magic!.featureId,BATTLE_MAGIC);
for (const [level, feature, spell, expected] of [[6,WAR_MAGIC,'fire-bolt',false],[7,WAR_MAGIC,'fire-bolt',true],[7,WAR_MAGIC,'thunderwave',false],[18,IMPROVED_WAR_MAGIC,'thunderwave',true]] as const) {
  const c=fixture([{class_id:'fighter',level}],[feature]);c.resolve(cast(spell,spell==='thunderwave'?{pool:'regular',slotLevel:1}:{}));assert.equal(!!c.combat.classState.attacks.magic,expected);
}
const monk=fixture([{class_id:'monk',level:5}],['monk-extra-attack','martial-arts','flurry-of-blows','ki']);
start(monk);monk.resolve(strike(monk,0,'attack',{weaponId:'unarmed-strike'}));
assert.throws(()=>monk.resolve({ability:'flurry-of-blows',afterAttack:true}),/Finish the Attack/);
monk.resolve(strike(monk,0,'damage',{weaponId:'unarmed-strike'}));monk.resolve(strike(monk,1,'miss',{weaponId:'unarmed-strike'}));
monk.resolve({ability:'flurry-of-blows',afterAttack:true});assert.equal(monk.runtime.featureResources['rule:monk:ki'].used,1);
turn(monk);start(monk);monk.resolve({ ability:'sequence-maneuver',sequenceId:monk.combat.classState.attacks.action!.id,index:0,maneuver:'grapple',target:'Orc',outcome:'success',resolvedAtTable:true });
assert.throws(()=>monk.resolve({ability:'martial-arts',afterAttack:true}),/monk weapon/);
const combination=fixture([{class_id:'fighter',level:11},{class_id:'rogue',level:5},{class_id:'paladin',level:2}],['extra-attack-1','sneak-attack','divine-smite']);
start(combination);const combo={options:{sneak:true,allyNearby:true,smite:{pool:'regular',level:1}},manual:[8,10,12]};
combination.resolve(strike(combination,0,'damage',combo));assert.equal(combination.runtime.spellSlotsUsed[0],1);
assert.throws(()=>combination.resolve(strike(combination,1,'damage',combo)),/already used/);assert.equal(combination.runtime.spellSlotsUsed[0],1);
assert.equal(combination.combat.classState.attacks.action!.strikes[1].damageId,null);
{
  const actor = fixture([{class_id:'rogue',level:3},{class_id:'paladin',level:2},{class_id:'monk',level:5}],
    ['sneak-attack','divine-smite','monk-extra-attack','ki','stunning-strike']);
  start(actor);
  actor.resolve(strike(actor,0,'attack',{rolls:[14,20], options:{mode:'advantage'}, context:{attackTarget:{target:'Guard',creature:true}}}));
  const hit = actor.combat.classState.attacks.action!.strikes[0];
  assert.equal(hit.markAttack?.weaponRoll?.mode, 'advantage');
  actor.resolve({ability:'apply-self-effect',kind:'spell',name:'Poisoned after the hit',conditions:['poisoned']});
  const riders = strike(actor,0,'damage',{options:{mode:'disadvantage',critical:true,sneak:true,stunning:true,
    smite:{pool:'regular',level:1,undeadOrFiend:true}}});
  assert.throws(() => actor.resolve({...riders, stunTarget:'Bystander'} as ClassCombatSelection), /creature hit by this attack/);
  assert.equal(actor.runtime.spellSlotsUsed[0], 0);
  assert.equal(actor.runtime.featureResources['rule:monk:ki'].used, 0);
  const receipt = actor.resolve(riders).combat.history[0];
  assert.equal(receipt.weaponDamageOf, hit.attackId);
  assert.equal(receipt.target, 'Guard');
  assert.equal(receipt.mode, 'advantage');
  assert.deepEqual(receipt.rows.map(row => [row.damageType,row.dice.length]), [['piercing',2],['piercing',4],['radiant',6]]);
  assert.equal(actor.runtime.spellSlotsUsed[0], 1);
  assert.equal(actor.runtime.featureResources['rule:monk:ki'].used, 1);
  const stun = actor.combat.classState.monk.stuns[0];
  assert.equal(stun.target, 'Guard');
  assert.equal(stun.id, receipt.id);
  actor.resolve(strike(actor,1,'attack',{weaponId:'dagger',options:{delivery:'ranged'},context:{attackTarget:{target:'Guard',creature:true}}}));
  assert.throws(() => actor.resolve(strike(actor,1,'damage',{weaponId:'dagger',options:{delivery:'melee'}})), /original attack ability, delivery and grip/);
  assert.throws(() => actor.resolve(strike(actor,1,'damage',{weaponId:'dagger',options:{smite:{pool:'regular',level:1}}})), /a melee weapon attack/);
  assert.throws(() => actor.resolve(strike(actor,1,'damage',{weaponId:'dagger',options:{stunning:true}})), /a melee weapon attack/);
  actor.resolve(strike(actor,1,'damage',{weaponId:'dagger'}));
  assert.equal(actor.runtime.spellSlotsUsed[0], 1);
  assert.equal(actor.runtime.featureResources['rule:monk:ki'].used, 1);
  actor.setHp(0);
  actor.runtime.lifeStatus = actor.character.life_status = 'dying';
  const dice = [19,7];
  actor.resolve({ability:'monk-stun-save',effectId:stun.id,save:'roll',mode:'disadvantage',bonus:1}, sides => {
    assert.equal(sides,20); return dice.shift()!;
  });
  assert.equal(actor.combat.classState.monk.stuns[0].save, 'failed');
  assert.equal(actor.combat.classState.monk.stuns[0].roll?.total, 8);
  assert.deepEqual(actor.combat.history[0].rows[0].dice, [19,7]);
  assert.throws(() => actor.resolve({ability:'monk-stun-save',effectId:stun.id,save:'roll'}), /not pending/);
  actor.setHp(100);
  actor.runtime.lifeStatus = actor.character.life_status = 'alive';
  turn(actor);
  actor.resolve({ability:'stunning-strike',weaponId:'unarmed-strike',hit:true,meleeAttack:true,target:'New guard',save:'pending'});
  const pending = actor.combat.classState.monk.stuns.at(-1)!;
  actor.resolve({ability:'monk-stun-save',effectId:pending.id,save:'roll',mode:'advantage',bonus:2}, () => 19);
  assert.equal(actor.combat.history[0].total, 21);
  assert.equal(actor.combat.classState.monk.stuns.some(row => row.id === pending.id), false);
  assert.equal(actor.runtime.featureResources['rule:monk:ki'].used, 2);
}
const preset = {...newPreset(), name:'Flame rapier',sourceType:'weapon' as const,sourceId:'rapier',parts:[{...newPreset().parts[0],id:'flame',name:'Flame',count:1,die:6,bonus:0,damageType:'fire' as const}]};
const presetFighter=fixture([{class_id:'fighter',level:5}],['extra-attack-1'],{combat_state_json:JSON.stringify({...emptyCombatState(),presets:[preset]})});
start(presetFighter);presetFighter.resolve(strike(presetFighter,0,'attack',{presetId:preset.id}));
assert.equal(presetFighter.combat.classState.attacks.action!.strikes[0].presetId,preset.id);
assert.throws(()=>presetFighter.resolve(strike(presetFighter,0,'damage')),/original weapon preset/);
presetFighter.resolve(strike(presetFighter,0,'damage',{presetId:preset.id,manual:[8,4]}));
assert.equal(presetFighter.combat.history[0].rows[1].total,4);
const charmed=fixture([{class_id:'fighter',level:5}],['extra-attack-1']);
charmed.resolve({ability:'apply-self-effect',name:'Charm',conditions:['charmed'],kind:'spell'});start(charmed);
assert.throws(()=>charmed.resolve(strike(charmed,0,'miss')),/charming you/);
const grapple:ClassCombatSelection={ability:'sequence-maneuver',sequenceId:charmed.combat.classState.attacks.action!.id,index:0,maneuver:'grapple',target:'Orc',outcome:'failure',resolvedAtTable:true};
assert.throws(()=>charmed.resolve(grapple),/charming you/);
charmed.resolve({...grapple,targetNotCharmer:true});
charmed.resolve(strike(charmed,1,'miss',{context:{targetNotCharmer:true}}));
const surgedMonk=fixture([{class_id:'monk',level:5},{class_id:'fighter',level:2}],['monk-extra-attack','flurry-of-blows','ki','action-surge-1-use']);
start(surgedMonk);surgedMonk.resolve({ability:'finish-attack-action',sequenceId:surgedMonk.combat.classState.attacks.action!.id});
surgedMonk.resolve({ability:'action-surge'});start(surgedMonk,'surge');
assert.throws(()=>surgedMonk.resolve({ability:'flurry-of-blows',afterAttack:true}),/Finish the Attack/);
console.log('Attack actions: class counts, independent strikes, sources, pact restriction, cantrip replacement, spell triggers, multiclass sources and shared resources passed');

for(const maneuver of ['grapple','shove'] as const){
 const c=fixture([{class_id:'sorcerer',level:3}],[],{computed_snapshot_json:'{"size":"Medium"}'});
 turn(c);start(c);
 const selection=()=>({ability:'sequence-maneuver' as const,sequenceId:c.combat.classState.attacks.action!.id,index:0,maneuver,target:'Giant',targetSize:'Huge' as const,outcome:'success' as const,resolvedAtTable:true as const});
 assert.throws(()=>c.resolve({...selection(),targetSize:undefined}),/target size/);
 assert.throws(()=>c.resolve(selection()),/one size larger/);
 const active=c.combat;active.classState.sorcerer.surge={records:[],growth:{sourceId:crypto.randomUUID(),seconds:60}};c.character.combat_state_json=JSON.stringify(active);
 c.resolve(selection());assert.equal(c.combat.classState.attacks.action!.strikes[0].outcome,'maneuver');
 c.resolve({ability:'wild-surge-time',seconds:60,elapsedInGame:true});turn(c);start(c);
 assert.throws(()=>c.resolve(selection()),/one size larger/);
 c.resolve({...selection(),targetSize:'Large'});
}

// Repeated surges remain pending across extra turns; the cap must roll back a whole turn.
const recurring=fixture([{class_id:'sorcerer',level:14}],['wild-magic--controlled-chaos--lvl14'],{subclass_id:'wild-magic',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:14}]});
const recurringState=recurring.combat;
recurringState.classState.sorcerer.surge={records:[],recurring:{sourceId:crypto.randomUUID(),castId:crypto.randomUUID(),seconds:60}};
recurring.character.combat_state_json=JSON.stringify(recurringState);
for(let i=0;i<40;i++){
 recurring.resolve({ability:'next-turn'});recurring.resolve({ability:'start-own-turn',sameRound:true});
 assert.equal(recurring.combat.classState.sorcerer.surge!.recurring!.seconds,60);
 assert.equal(recurring.combat.classState.sorcerer.surge!.records.length,i+1);
 assert.throws(()=>recurring.resolve({ability:'start-own-turn',sameRound:true}),/already active/);
}
const pendingIds=recurring.combat.classState.sorcerer.surge!.records.map(r=>r.id);
assert.equal(new Set(pendingIds).size,40);
recurring.resolve({ability:'next-turn'});
assert.throws(()=>recurring.resolve({ability:'start-own-turn',sameRound:true}),/pending surge records/);
assert.deepEqual(recurring.combat.classState.sorcerer.surge!.records.map(r=>r.id),pendingIds);
recurring.character.features=[]; // Existing Controlled Chaos choice was frozen at trigger time.
recurring.resolve({ability:'wild-surge-roll',id:pendingIds[0],rolls:[1,2]});
recurring.resolve({ability:'wild-surge-choose',id:pendingIds[0],index:1});
assert.ok(recurring.combat.classState.sorcerer.surge!.records[0].applied);
recurring.resolve({ability:'start-own-turn',sameRound:true});
assert.equal(recurring.combat.classState.sorcerer.surge!.records.length,40);
assert.equal(recurring.combat.classState.sorcerer.surge!.records[0].controlled,false);
assert.ok(recurring.combat.classState.sorcerer.surge!.records.slice(1).every(r=>pendingIds.slice(1).includes(r.id)));

const plantCaster=fixture([{class_id:'sorcerer',level:3}],[]);
start(plantCaster);const plantState=plantCaster.combat,plantId=crypto.randomUUID();
setConcentration(plantState,'fog-cloud',crypto.randomUUID());
plantState.classState.sorcerer.surge={records:[{id:plantId,castId:crypto.randomUUID(),name:'Surge',nameEn:'Surge',at:new Date().toISOString(),reason:'check',d20:1,controlled:false,tidesId:null,rolls:[41],choice:0,applied:false,note:''}]};
plantCaster.character.combat_state_json=JSON.stringify(plantState);
plantCaster.resolve({ability:'wild-surge-effect',id:plantId});
assert.equal(plantCaster.combat.concentration,'');
assert.equal(plantCaster.combat.classState.attacks.action!.expired,true);
assert.throws(()=>plantCaster.resolve(strike(plantCaster,0,'attack')),/incapacitated/i);
turn(plantCaster);assert.equal(plantCaster.combat.classState.sorcerer.surge!.plant!.ended,'turn-start');start(plantCaster);
