import { buildCharacter } from '../src/engine/character-builder.js';
import { SqlRuleDataProvider, liveCharacterInput } from '../server/character-derivation.js';
import { collectFeatures } from '../src/engine/features.js';
import { collectRuleSources } from '../src/engine/rule-sources.js';
import { FAVORED_FOE as FF, FAVORED_FOE_CHOICE, FAVORED_FOE_RESOURCE as RESOURCE, FAVORED_ENEMY_FEATURES } from '../shared/ranger-feature-choice.js';
import { ownsFavoredFoe, reconcileFavoredFoe } from '../shared/favored-foe.js';
import { DRUID_FEATURES } from '../shared/wild-shape-forms.js';
import { advanceCombatTime } from '../shared/combat-time.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { UNARMED_STRIKE } from '../shared/martial-arts.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState, dicePresetSchema } from '../shared/combat.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  form: id => getWildShapeForm(ruleDb, id),
  spellClasses: (id) => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id = ?', [id]).map((row) => String(row.class_id)),
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classes: Array<{ class_id: string; level: number }>, features: string[], extra: Record<string, unknown> = {}) {
  const id = createCharacterRecord(db, { name: 'Weapon rules', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, spellcasting_ability_id: 'wis', ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,3,3,3]', spell_slots_used_json: '[0,0,0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":5}',
    _classes: classes, _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['eldritch-blast','hunters-mark','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 3, 3, 3], spellSlotsUsed: [0, 0, 0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    edit(patch: Partial<typeof character>) { character = { ...character, ...patch }; },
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

const choice = { choice_id: FAVORED_FOE_CHOICE, owner_type: 'class_feature', owner_id: FF, option_type: 'class_feature', option_id: FF, class_id: 'ranger', level: 1 };
const actor = (ranger = 6, extra = {}) => fixture([{ class_id: 'ranger', level: ranger }, { class_id: 'warlock', level: 2 }], [FF], { _rule_choices: [choice], ...extra });
type Actor = ReturnType<typeof actor>;
const mark = { mode: 'mark' as const, addDamage: true, firstHitThisTurn: true };
const next = (c: Actor) => { c.resolve({ ability: 'next-turn' }); c.resolve({ ability: 'start-own-turn' }); };
const foe = (c: Actor) => c.combat.classState.favoredFoe!;
const used = (c: Actor) => c.runtime.featureResources[RESOURCE].used;
const weapon = (extra = {}): ClassCombatSelection => ({ ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage', hit: true, options: {}, context: { attackTarget: { target: 'Guard', creature: true } }, ...extra });
const damageChoice = (c: Actor) => ({ mode: 'damage' as const, markId: foe(c).id, firstHitThisTurn: true });
for (const [level, sides] of [[1,4],[5,4],[6,6],[13,6],[14,8]]) {
  const c = actor(level); assert.ok(ownsFavoredFoe(c.character));
  c.resolve(weapon({ favoredFoe: mark }), () => 2);
  assert.equal(used(c), 1); assert.equal(foe(c).remainingSeconds, 60); assert.ok(c.combat.classState.usedThisTurn.includes(FF));
  assert.equal(c.combat.history[0].favoredFoe!.die, sides);
  assert.equal(c.combat.history[0].rows[1].total, 2);
  assert.throws(() => c.resolve(weapon({ favoredFoe: damageChoice(c) })), /first damaging hit/);
  next(c); c.resolve(weapon({ favoredFoe: damageChoice(c), options: { critical: true } }));
  assert.equal(c.combat.history[0].rows[1].dice.length, 2); assert.equal(used(c), 1);
}
const many = actor(1, { level: 20, _classes: [{ class_id: 'ranger', level: 1 }, { class_id: 'fighter', level: 19 }] });
assert.equal(many.runtime.featureResources[RESOURCE].max, 6, 'total level determines resource proficiency while ranger level determines d4');
const overridden = actor(1, { custom_proficiency_bonus: 4 }); assert.equal(overridden.runtime.featureResources[RESOURCE].max, 4);
for (const extra of [{ _rule_choices: [] }, { _rule_choices: [{ ...choice, owner_id: 'wrong' }] }, { _rule_choices: [choice, { ...choice, option_id: 'wrong' }] }, { _features: [{ feature_id: FF, name: 'copy', is_custom: 1 }] }, { _classes: [{ class_id: 'fighter', level: 8 }] }]) {
 const invalid = actor(6, extra); assert.equal(ownsFavoredFoe(invalid.character), false); assert.throws(() => invalid.resolve(weapon({ favoredFoe: mark })), /real Favored Foe/);
}
const unarmed = actor(); unarmed.resolve(weapon({ weaponId: UNARMED_STRIKE, favoredFoe: mark })); assert.equal(used(unarmed), 1); assert.equal(unarmed.combat.history[0].rows[1].damageType, 'bludgeoning');
const lost = actor(); lost.resolve(weapon({ favoredFoe: mark })); const lostCombat=lost.combat; lost.edit({ruleChoices:[]}); reconcileFavoredFoe(lost.character,lostCombat); assert.equal(lostCombat.classState.favoredFoe!.endedReason,'source-removed'); assert.equal(lostCombat.concentration,'');
const replaced = actor(6, { _features: [FF, ...FAVORED_ENEMY_FEATURES].map(feature_id => ({ feature_id, name: feature_id })) });
assert.ok(!replaced.character.features.some(feature => FAVORED_ENEMY_FEATURES.includes(feature.feature_id!)));
const spent = actor(); spent.resolve(weapon({favoredFoe:mark})); spent.resolve(weapon({favoredFoe:{mode:'mark',addDamage:false,replaceConcentration:true},context:{attackTarget:{target:'Other',creature:true}}})); assert.throws(()=>spent.resolve(weapon({favoredFoe:damageChoice(spent),context:{attackTarget:{target:'Other',creature:true}}})),/first damaging hit/);
const skipped = actor(); skipped.resolve(weapon({ favoredFoe: mark })); next(skipped);
skipped.resolve(weapon()); assert.throws(() => skipped.resolve(weapon({ favoredFoe: damageChoice(skipped) })), /first damaging hit/, 'declining the first qualifying hit loses this turn opportunity');
assert.throws(() => skipped.resolve(weapon({ favoredFoe: { ...mark, replaceConcentration: true }, context: { attackTarget: { target: 'Other', creature: true } } })), /first damaging hit/, 're-marking cannot restore a used opportunity');
next(skipped); assert.throws(() => skipped.resolve(weapon({ favoredFoe: damageChoice(skipped), context: { attackTarget: { target: 'Other', creature: true } } })), /current Favored Foe target/);
assert.throws(() => skipped.resolve(weapon({ favoredFoe: damageChoice(skipped), manual: [0,2] })), /must deal damage/);
assert.throws(() => skipped.resolve(weapon({ favoredFoe: damageChoice(skipped), manual: [3,0] })), /outside its dice range/);
assert.throws(() => skipped.resolve(weapon({ favoredFoe: { ...mark, replaceConcentration: true }, context: { attackTarget: { target: 'Box', creature: false } } })), /creature/);


const healingOnly=actor(),healingCombat=healingOnly.combat;
healingCombat.presets=[dicePresetSchema.parse({id:'healing-rider',name:'Healing rider',sourceType:'weapon',sourceId:'rapier',category:'action',attack:true,attackAbility:'dex',attackProficiency:true,attackBonus:0,parts:[{id:'custom-healing',name:'Healing',nameEn:'Healing',count:1,die:6,bonus:0,ability:'none',damageType:'healing',optional:false,enabled:true,critical:false,condition:''}]})];
healingOnly.edit({combat_state_json:JSON.stringify(healingCombat)});
assert.throws(()=>healingOnly.resolve(weapon({presetId:'healing-rider',favoredFoe:mark,manual:[0,2,5]})),/must deal damage/,'healing cannot qualify a zero-damage hit for Favored Foe');

// Spell attacks use the same once-per-own-turn opportunity and typed rider.
const spell = actor(); spell.resolve({ ability: 'cast-spell', spellId: 'eldritch-blast', castingClass: 'warlock' });
const spellId = spell.combat.classState.spellRolls[0].cast.id;
spell.resolve({ ability: 'spell-roll-attack', castId: spellId, index: 0, target: 'Guard', rolls: [20] });
spell.resolve({ ability: 'spell-roll-damage', castId: spellId, index: 0, favoredFoe: mark, rolls: [[2,3],[1,2]] });
assert.equal(used(spell), 1); assert.equal(spell.combat.classState.spellRolls[0].instances[0].damage!.total, 8);
assert.equal(spell.combat.classState.spellRolls[0].instances[0].damage!.parts[1].type, 'force');
assert.throws(() => spell.resolve(weapon({ favoredFoe: damageChoice(spell) })), /first damaging hit/);
spell.resolve({ ability: 'spell-roll-attack', castId: spellId, index: 1, target: 'Guard', rolls: [12] });
spell.resolve({ ability: 'spell-roll-outcome', castId: spellId, index: 1, attackId: spell.combat.classState.spellRolls[0].instances[1].attack!.id, outcome: 'hit' });
assert.throws(() => spell.resolve({ ability: 'spell-roll-damage', castId: spellId, index: 1, favoredFoe: damageChoice(spell), rolls: [[2],[2]] }), /first damaging hit/);
next(spell); assert.throws(() => spell.resolve({ ability: 'spell-roll-damage', castId: spellId, index: 1, favoredFoe: damageChoice(spell), rolls: [[2],[2]] }), /turn of this recorded attack/);
spell.resolve({ ability: 'spell-roll-damage', castId: spellId, index: 1, rolls: [[2]] });

// A concentration transition requires an explicit choice and ends the old mark.
const focus = actor(); focus.resolve({ ability: 'cast-spell', spellId: 'hex', castingClass: 'warlock', pool: 'regular', slotLevel: 1, targetMark: { target: 'Guard', eligibleCreature: true, hexAbility: 'wis' } });
assert.throws(() => focus.resolve(weapon({ favoredFoe: mark })), /ending the current concentration/);
focus.resolve(weapon({ favoredFoe: { ...mark, replaceConcentration: true } }));
assert.equal(focus.combat.classState.targetMark!.state, 'ended'); assert.equal(focus.combat.concentration, FF);
next(focus); focus.resolve({ ability: 'cast-spell', spellId: 'hex', castingClass: 'warlock', pool: 'regular', slotLevel: 1 });
assert.equal(foe(focus).state, 'ended');
const fallen=actor();fallen.resolve(weapon({favoredFoe:mark}));fallen.setHp(0);const fallenCombat=fallen.combat;reconcileFavoredFoe(fallen.character,fallenCombat);assert.equal(fallenCombat.classState.favoredFoe!.state,'ended');assert.equal(fallenCombat.concentration,'');
const timed = actor(); timed.resolve(weapon({ favoredFoe: mark }));
const elapsed = timed.combat; advanceCombatTime(elapsed, 59); assert.equal(elapsed.classState.favoredFoe!.remainingSeconds, 1); advanceCombatTime(elapsed, 1); assert.equal(elapsed.classState.favoredFoe!.state, 'ended'); assert.equal(elapsed.concentration, '');
const reaction = actor(); reaction.resolve({ ability: 'next-turn' });
assert.throws(() => reaction.resolve(weapon({ favoredFoe: mark })), /own turn/);
reaction.resolve(weapon({ favoredFoe: { mode: 'mark', addDamage: false } })); assert.equal(used(reaction), 1); assert.equal(reaction.combat.history[0].rows.length, 1);
reaction.resolve({ ability: 'start-own-turn' }); reaction.resolve(weapon({ favoredFoe: damageChoice(reaction) }));
assert.equal(used(reaction), 1);
const poor = actor(1); for (let i=0; i<2; i++) { poor.resolve(weapon({ favoredFoe: { ...mark, replaceConcentration: true } })); next(poor); }
assert.throws(() => poor.resolve(weapon({ favoredFoe: { ...mark, replaceConcentration: true } })), /No Favored Foe uses/);

// Natural weapon attacks retain the form target and share the same resource.
const natural = actor(6, { _classes: [{ class_id: 'ranger', level: 6 }, { class_id: 'druid', level: 2 }], _features: [FF, ...Object.values(DRUID_FEATURES)].map(feature_id => ({ feature_id, name: feature_id })) });
natural.resolve({ ability: 'wild-shape', formId: 'brown-bear', timing: 'bonus', seen: true, mergeEquipment: true });
const shape = natural.combat.classState.druid.shape!, bite = shape.form.actions.find(action => action.nameEn === 'Bite')!;
natural.resolve({ ability: 'wild-shape-roll', shapeId: shape.id, actionId: bite.id, kind: 'attack', target: 'Guard', rolls: [20] });
const single = natural.combat.classState.druid.singleAttacks.at(-1)!;
natural.resolve({ ability: 'wild-shape-roll', shapeId: shape.id, actionId: bite.id, singleId: single.id, kind: 'damage', target: 'Guard', hit: true, rolls: [1,2,3,4], classOptions: { favoredFoe: mark } });
assert.equal(natural.combat.history[0].favoredFoe!.die, 6); assert.equal(used(natural), 1); assert.equal(natural.combat.history[0].rows[1].total, 7);

// Use the real provider used by the live sheet, including a stale explicit selection.
const buildActor=actor(14,{race_id:'human',background_id:'soldier'}),provider=new SqlRuleDataProvider(ruleDb),input=liveCharacterInput(buildActor.character);
const collected=await collectFeatures(input.classes,'human',undefined,'soldier',provider,input.ruleChoices);
assert.ok(collected.some(f=>f.id===FF));for(const id of FAVORED_ENEMY_FEATURES)assert.ok(!collected.some(f=>f.id===id));
const collectedSources=await collectRuleSources({...input,ruleChoices:[...input.ruleChoices!,{choiceId:'stale-favored-enemy',optionType:'class_feature',optionId:FAVORED_ENEMY_FEATURES[0]}]},provider);
for(const id of FAVORED_ENEMY_FEATURES)assert.ok(!collectedSources.activeIds.includes(id));
const built=await buildCharacter(input,provider);assert.ok(built.features.some(f=>f.id===FF));for(const id of FAVORED_ENEMY_FEATURES)assert.ok(!built.features.some(f=>f.id===id));

console.log('PASS Favored Foe: real replacement, proficiency uses, ranger dice tiers, shared first-hit opportunity, spell and natural attacks, critical, zero damage, concentration, duration, other-turn marking and failures roll back');
ruleDb.close(); db.close();
