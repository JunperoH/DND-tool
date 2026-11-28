import {activeConditions} from '../shared/conditions.js';
import {selfEffectSchema} from '../shared/effect-state.js';
import {effectiveCreatureSize,sizeCapacityRatio,effectiveCarryingCapacity} from '../shared/creature-size.js';
import {advanceSurgeTime} from '../shared/wild-surge-state.js';
import {planWeaponRoll} from '../shared/weapon-combat.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { characterFightingStyles, SWORDS_STYLE, SWORDS_STYLE_CHOICE } from '../shared/weapon-styles.js';
import { resolveChoiceOptions } from '../server/choice-resolver.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classes: Array<{ class_id: string; level: number }>, features: string[], extra: Record<string, unknown> = {}) {
  const id = createCharacterRecord(db, { name: 'Weapon rules', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: [{ spell_id: 'hex' }, { spell_id: 'shield' }, { spell_id: 'healing-word' }],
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

const choice = resolveChoiceOptions(ruleDb, SWORDS_STYLE_CHOICE)!;
assert.equal(choice.resolution.status, 'resolved');
assert.deepEqual(choice.options.map((entry) => entry.option_id).sort(), ['fighter-fighting-style-dueling', 'fighter-fighting-style-two-weapon-fighting']);
const styleChoice = (style: string) => ({ choice_id: SWORDS_STYLE_CHOICE, option_type: 'class_feature', option_id: style, owner_type: 'class_feature', owner_id: SWORDS_STYLE, class_id: 'bard', level: 3 });
const equip = (c: ReturnType<typeof fixture>, ids: string[]) => { for (const item of c.character.inventory) item.is_equipped = Number(ids.includes(item.equipment_id!)); };
const damage = (weaponId: string, options = {}): ClassCombatSelection => ({ ability: 'weapon-roll', weaponId, kind: 'damage', options });
for (const [classId, level, feature] of [['fighter', 1, 'fighter-fighting-style-dueling'], ['paladin', 2, 'fighting-style-dueling'], ['ranger', 2, 'ranger-fighting-style-dueling']] as const) {
  const c = fixture([{ class_id: classId, level }], [feature]); equip(c, ['longsword']);
  assert.equal(c.resolve(damage('longsword')).combat.history[0].rows[0].bonus, 6);
  assert.equal(c.resolve({ ability: 'weapon-roll', weaponId: 'longsword', kind: 'attack', options: {}, manual: [19] }).combat.history[0].total, 19, 'no dueling bonus on attack');
  assert.equal(c.resolve(damage('longsword', { critical: true })).combat.history[0].total, 10, 'fixed style bonus is not doubled');
  equip(c, ['longsword', 'shield']); assert.equal(c.resolve(damage('longsword')).combat.history[0].rows[0].bonus, 6);
  assert.throws(() => c.resolve(damage('longsword', { grip: 'two' })), /shield/);
  equip(c, ['longsword']); const versatile = c.resolve(damage('longsword', { grip: 'two' })).combat.history[0];
  assert.equal(versatile.formula, '1d10 + 4');
  equip(c, ['longsword', 'dagger']); assert.equal(c.resolve(damage('longsword')).combat.history[0].rows[0].bonus, 4);
  equip(c, ['longbow']); assert.equal(c.resolve(damage('longbow')).combat.history[0].rows[0].bonus, 2);
  equip(c, []); assert.equal(c.resolve(damage('longsword')).combat.history[0].rows[0].bonus, 4);
  assert.throws(() => c.resolve(damage('rapier', { grip: 'two' })), /no two-handed/);
  assert.throws(() => c.resolve(damage('greatsword', { grip: 'one' })), /two hands/);
}
const bard = fixture([{ class_id: 'bard', level: 3 }], [SWORDS_STYLE], { _rule_choices: [styleChoice('fighter-fighting-style-dueling')] });
equip(bard, ['longsword']); assert.equal(bard.resolve(damage('longsword')).combat.history[0].rows[0].bonus, 6);
const noChoice = fixture([{ class_id: 'bard', level: 3 }], [SWORDS_STYLE]); assert.equal(characterFightingStyles(noChoice.character).dueling, false);
const tooLow = fixture([{ class_id: 'bard', level: 2 }], [SWORDS_STYLE], { _rule_choices: [styleChoice('fighter-fighting-style-dueling')] }); assert.equal(characterFightingStyles(tooLow.character).dueling, false);
const duplicate = fixture([{ class_id: 'bard', level: 3 }, { class_id: 'fighter', level: 1 }], [SWORDS_STYLE, 'fighter-fighting-style-dueling'], { _rule_choices: [styleChoice('fighter-fighting-style-dueling')] });
equip(duplicate, ['longsword']); assert.equal(duplicate.resolve(damage('longsword')).combat.history[0].rows[0].bonus, 6, 'identical styles never stack');
function dual(c: ReturnType<typeof fixture>, kind: 'attack' | 'damage', extra: Partial<ClassCombatSelection & { ability: 'weapon-roll' }> = {}): ClassCombatSelection {
  return { ability: 'weapon-roll', weaponId: 'shortsword', kind, options: { offhand: { otherWeaponId: 'dagger' } }, afterAttack: true,
    hit: true, offhandAttackId: c.combat.classState.twoWeapon?.attackId ?? undefined, ...extra };
}
for (const [cls, lvl, style] of [['fighter', 1, 'fighter-fighting-style-two-weapon-fighting'], ['ranger', 2, 'ranger-fighting-style-two-weapon-fighting'], ['bard', 3, SWORDS_STYLE], ['rogue', 1, '']] as const) {
  // A real bard source lets Healing Word test the shared bonus-action budget.
  const classes = [{ class_id: cls, level: lvl }, ...(cls === 'bard' ? [] : [{ class_id: 'bard', level: 1 }])];
  const c = fixture(classes, style ? [style] : [], {
    _spells: [{ spell_id: 'healing-word', spellcasting_source: 'bard' }],
    ...(cls === 'bard' ? { _rule_choices: [styleChoice('fighter-fighting-style-two-weapon-fighting')] } : {}),
  });
  equip(c, ['shortsword', 'dagger']);
  assert.throws(() => c.resolve(dual(c, 'attack', { afterAttack: false })), /Confirm the Attack/);
  c.resolve(dual(c, 'attack'), () => 20);
  assert.equal(c.combat.classState.twoWeapon!.natural, 20);
  assert.throws(() => c.resolve(dual(c, 'attack')), /already used/);
  assert.throws(() => c.resolve(dual(c, 'damage')), /critical hit/);
  assert.throws(() => c.resolve(dual(c, 'damage', { offhandAttackId: crypto.randomUUID() })), /already used/);
  const result = c.resolve(dual(c, 'damage', { options: { critical: true, offhand: { otherWeaponId: 'dagger' } } }));
  assert.deepEqual(result.combat.history[0].rows[0].dice, [2, 2]);
  assert.equal(result.combat.history[0].rows[0].bonus, style ? 4 : 0);
  assert.throws(() => c.resolve(dual(c, 'damage')), /already used/);
  assert.throws(() => c.resolve({ ability: 'cast-spell', spellId: 'healing-word', pool: 'regular', slotLevel: 1 }), /bonus action/);
  c.resolve({ ability: 'next-turn' }); assert.throws(() => c.resolve(dual(c, 'attack')), /own turn/);
  c.resolve({ ability: 'start-own-turn' }); c.resolve(dual(c, 'attack'), () => 1);
  assert.throws(() => c.resolve(dual(c, 'damage')), /natural 1/);
  c.resolve({ ability: 'next-turn' }); c.resolve({ ability: 'start-own-turn', sameRound: true });
  c.resolve({ ability: 'cast-spell', spellId: 'healing-word', pool: 'regular', slotLevel: 1 });
  assert.throws(() => c.resolve(dual(c, 'attack')), /bonus action/);
}
const negative = fixture([{ class_id: 'rogue', level: 1 }], [], { ability_scores_json: '{"str":6,"dex":8}' }); equip(negative, ['shortsword', 'dagger']);
assert.equal(negative.resolve(dual(negative, 'damage')).combat.history[0].rows[0].bonus, -1);
const monk = fixture([{ class_id: 'monk', level: 2 }], ['martial-arts', 'flurry-of-blows', 'ki']); equip(monk, ['shortsword', 'dagger']);
monk.resolve({ ability: 'flurry-of-blows', afterAttack: true }); assert.throws(() => monk.resolve(dual(monk, 'attack')), /bonus action/);
monk.resolve({ ability: 'next-turn' }); monk.resolve({ ability: 'start-own-turn' }); monk.resolve(dual(monk, 'attack')); assert.throws(() => monk.resolve({ ability: 'flurry-of-blows', afterAttack: true }), /bonus action/);
const pair = fixture([{ class_id: 'fighter', level: 4 }], []); equip(pair, ['shortsword']); assert.throws(() => pair.resolve(dual(pair, 'attack')), /equipped light/);
equip(pair, ['shortsword', 'dagger', 'shield']); assert.throws(() => pair.resolve(dual(pair, 'attack')), /equipped light/);
equip(pair, ['rapier', 'longsword']); const nonlight = { ...damage('rapier', { offhand: { otherWeaponId: 'longsword' } }), afterAttack: true, hit: true } as ClassCombatSelection;
assert.throws(() => pair.resolve(nonlight), /equipped light/);
pair.character.levelChoices.push({ class_id: 'fighter', level: 4, choice_type: 'feat', feat_id: 'dual-wielder', ability_scores_json: null });
assert.equal(pair.resolve(nonlight).combat.history[0].rows[0].bonus, 0);
pair.resolve({ ability: 'next-turn' }); pair.resolve({ ability: 'start-own-turn' }); equip(pair, ['dagger']);
const same = { ...damage('dagger', { offhand: { otherWeaponId: 'dagger' } }), afterAttack: true, hit: true } as ClassCombatSelection;
assert.throws(() => pair.resolve(same), /equipped light/); pair.character.inventory.find((entry) => entry.equipment_id === 'dagger')!.quantity = 2;
assert.equal(pair.resolve(same).combat.history[0].rows[0].bonus, 0, 'two copies of the same weapon are valid');
console.log('Weapon styles: choices, class eligibility, grip, damage, bonus attack lifecycle and shared restrictions passed');

// Size changes affect both preview and resolution, without permanently editing the race.
for (const size of ['Tiny','Small','Medium','Gargantuan']) {
 const c=fixture([{class_id:'sorcerer',level:3}],[],{computed_snapshot_json:JSON.stringify({size})});
 const attack=(mode:'normal'|'advantage'='normal')=>({ability:'weapon-roll' as const,weaponId:'greatsword',kind:'attack' as const,options:{mode}});
 const before=size==='Tiny'||size==='Small'?'disadvantage':'normal';
 assert.equal(c.resolve(attack()).combat.history[0].mode,before);
 const active=c.combat;active.classState.sorcerer.surge={records:[],growth:{sourceId:crypto.randomUUID(),seconds:60}};
 c.character.combat_state_json=JSON.stringify(active);
 assert.equal(effectiveCreatureSize(c.character),size==='Tiny'?'Small':size==='Small'?'Medium':size==='Medium'?'Large':'Gargantuan');
 assert.equal(sizeCapacityRatio(c.character),size==='Tiny'||size==='Medium'?2:1);
 assert.equal(effectiveCarryingCapacity(c.character,14),size==='Gargantuan'?1680:size==='Medium'?420:210);
 assert.equal(effectiveCarryingCapacity(c.character,14,2),size==='Gargantuan'?3360:size==='Medium'?840:420);
 assert.equal(planWeaponRoll(c.character,c.combat,rules.equipment!('greatsword')!,attack()).mode,size==='Tiny'?'disadvantage':'normal');
 assert.equal(c.resolve(attack()).combat.history[0].mode,size==='Tiny'?'disadvantage':'normal');
 assert.equal(c.resolve(attack('advantage')).combat.history[0].mode,size==='Tiny'?'normal':'advantage');
 const expired=c.combat;advanceSurgeTime(expired,60);c.character.combat_state_json=JSON.stringify(expired);
 assert.equal(effectiveCreatureSize(c.character),size);
 assert.equal(c.resolve(attack()).combat.history[0].mode,before);
 assert.equal(JSON.parse(c.character.computed_snapshot_json!).size,size);
}

for(const variant of ['normal','poisoned','other-invisibility','ignore'] as const){
 const c=fixture([{class_id:'sorcerer',level:3}],[]);
 const combat=c.combat;combat.classState.sorcerer.surge={records:[],invisibility:{sourceId:crypto.randomUUID(),seconds:60}};
 if(variant==='poisoned'||variant==='other-invisibility')combat.selfEffects.push(selfEffectSchema.parse({id:'independent',name:'Independent source',kind:'other',conditions:[variant==='poisoned'?'poisoned':'invisible']}));
 c.character.combat_state_json=JSON.stringify(combat);
 const attack={ability:'weapon-roll' as const,weaponId:'dagger',kind:'attack' as const,options:{},context:{ignoreInvisibility:variant==='ignore'}};
 assert.throws(()=>c.resolve({...attack,rolls:[0]}));
 assert.ok(activeConditions(c.character).has('invisible'));
 const result=c.resolve(attack);assert.equal(result.combat.history[0].mode,variant==='poisoned'||variant==='ignore'?'normal':'advantage');
 assert.equal(c.combat.classState.sorcerer.surge!.invisibility!.ended,'attack');
 assert.equal(activeConditions(c.character).has('invisible'),variant==='other-invisibility');
 if(variant==='other-invisibility')assert.equal(c.combat.selfEffects[0].id,'independent');
}
