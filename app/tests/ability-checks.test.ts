import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, classCombatAbilityFor, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { MAGICAL_GUIDANCE, abilityCheckBonus, abilityCheckMode } from '../shared/ability-checks.js';
import { CHECK_ABILITIES, CHECK_SKILLS } from '../shared/ability-check-state.js';
import { SORCERY_POINTS } from '../shared/sorcerer-combat.js';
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
    _spells: ['hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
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


const c = (level=5, features=['font-of-magic',MAGICAL_GUIDANCE]) => fixture([{class_id:'sorcerer',level}],features);
const latest = (f:ReturnType<typeof fixture>)=>f.combat.classState.abilityChecks.at(-1)!;
const check = (f:ReturnType<typeof fixture>, values={})=>f.resolve({ability:'roll-ability-check',attribute:'wis',rolls:[3],dc:10,...values});
const guide = (f:ReturnType<typeof fixture>, values={})=>f.resolve({ability:'magical-guidance',checkId:latest(f).id,resultId:(latest(f).guidance??latest(f).original).id,dieIndex:0,stillResolving:true,roll:1,...values});
const points=(f:ReturnType<typeof fixture>)=>f.runtime.featureResources[SORCERY_POINTS].used;
const f=c(); check(f); const original=f.combat.history[0];
assert.equal(classCombatAbilityFor(f.character,MAGICAL_GUIDANCE),'magical-guidance');
assert.equal(latest(f).original.total,5); assert.equal(latest(f).outcome,'failed');
f.character.ability_scores_json='{"wis":30}'; guide(f);
assert.equal(latest(f).guidance!.total,3,'reroll keeps the old modifier and accepts a lower roll'); assert.equal(points(f),1);
assert.deepEqual(f.combat.history[1],original); assert.equal(f.combat.history[0].adjustmentOf,original.id);
assert.throws(()=>guide(f),/once/); assert.equal(points(f),1);
for(const mode of ['advantage','disadvantage'] as const){ const q=c();check(q,{mode,rolls:[2,7],dc:30});guide(q,{dieIndex:1,roll:20});
 assert.deepEqual(latest(q).guidance!.dice,[2,20]);assert.equal(latest(q).guidance!.total,mode==='advantage'?22:4);assert.equal(latest(q).outcome,'failed','natural 20 is not an automatic check success'); }
const pending=c();check(pending,{dc:undefined});assert.throws(()=>guide(pending),/failed check/);
pending.resolve({ability:'ability-check-outcome',checkId:latest(pending).id,resultId:latest(pending).original.id,outcome:'failed',adjudicated:true});guide(pending,{roll:20});
assert.equal(latest(pending).outcome,'pending');assert.throws(()=>pending.resolve({ability:'ability-check-outcome',checkId:latest(pending).id,resultId:latest(pending).original.id,outcome:'passed',adjudicated:true}),/current result/);
pending.resolve({ability:'ability-check-outcome',checkId:latest(pending).id,resultId:latest(pending).guidance!.id,outcome:'passed',adjudicated:true});
for(const invalid of [c(4),c(5,['font-of-magic']),c(5,[MAGICAL_GUIDANCE])]){check(invalid);assert.throws(()=>guide(invalid));}
const empty=c();check(empty);empty.runtime.featureResources[SORCERY_POINTS].used=5;assert.throws(()=>guide(empty));assert.equal(latest(empty).guidance,null);
const success=c();check(success,{dc:1});assert.throws(()=>guide(success));
const expired=c();check(expired);expired.resolve({ability:'next-turn'});assert.throws(()=>guide(expired),/once/);
const second=c();check(second);const oldId=latest(second).id;check(second);assert.throws(()=>guide(second,{checkId:oldId,resultId:oldId}),/once/);
const physical=c();assert.throws(()=>check(physical,{rolls:[1,2]}),/number/);assert.throws(()=>check(physical,{extraBonus:2}),/Describe/);
check(physical,{extraBonus:4,extraReason:'Guidance d4 already rolled',rolls:[1],dc:30});guide(physical,{roll:2});assert.equal(latest(physical).guidance!.total,8);
for(const attribute of CHECK_ABILITIES){const q=c();check(q,{attribute});assert.equal(latest(q).attribute,attribute);}
for(const skill of CHECK_SKILLS){const q=c();check(q,{skill});assert.equal(latest(q).skill,skill);}
const reliable=fixture([{class_id:'sorcerer',level:5},{class_id:'rogue',level:11}],['font-of-magic',MAGICAL_GUIDANCE,'reliable-talent'],{skill_prof_json:'["perception"]'});
check(reliable,{skill:'perception',dc:30});assert.equal(latest(reliable).floor,10);guide(reliable);assert.equal(latest(reliable).guidance!.total,18);
const bard=fixture([{class_id:'sorcerer',level:5},{class_id:'bard',level:3}],['font-of-magic',MAGICAL_GUIDANCE,'eloquence--silver-tongue--lvl3']);
bard.resolve({ability:'silver-tongue',skill:'persuasion',rolls:[2]});assert.equal(latest(bard).floor,10);
bard.resolve({ability:'ability-check-outcome',checkId:latest(bard).id,resultId:latest(bard).original.id,outcome:'failed',adjudicated:true});guide(bard);assert.equal(latest(bard).guidance!.total,12);
const champion=fixture([{class_id:'fighter',level:7},{class_id:'bard',level:2}],['remarkable-athlete','jack-of-all-trades'],{proficiency_bonus:3});
assert.equal(abilityCheckBonus(champion.character,'str').bonus,6);assert.equal(abilityCheckBonus(champion.character,'int').bonus,3);
const bookkeeping=c();check(bookkeeping);const state=bookkeeping.combat;state.classState.reactionUsed=true;state.classState.attacks.bonusUsed=true;state.classState.monk.missile={id:crypto.randomUUID(),weaponId:'dagger',attackId:null,damageId:null,outcome:'pending'};bookkeeping.character.combat_state_json=JSON.stringify(state);
guide(bookkeeping);assert.equal(bookkeeping.combat.classState.reactionUsed,true);assert.equal(bookkeeping.combat.classState.attacks.bonusUsed,true);assert.ok(bookkeeping.combat.classState.monk.missile);
bookkeeping.setHp(0);bookkeeping.resolve({ability:'close-ability-check',checkId:latest(bookkeeping).id,resolvedOrCancelled:true});assert.equal(points(bookkeeping),1);
const full = c();
full.resolve({ ability: 'roll-initiative', newCombat: true, surprised: false, rolls: [10] });
const initiativeId = latest(full).id;
check(full);
const oldestCheckId = latest(full).id;
for (let index = 0; index < 39; index++) check(full);
assert.equal(full.combat.classState.abilityChecks.length, 40);
assert.equal(full.combat.classState.abilityChecks[0].id, initiativeId, 'an active initiative record stays addressable');
assert.ok(!full.combat.classState.abilityChecks.some(entry => entry.id === oldestCheckId), 'new checks retire the oldest prior check');
assert.equal(latest(full).original.total, 5);
assert.equal(readCombatState(null).classState.abilityChecks.length,0);
assert.equal(abilityCheckMode(c().character,c().combat,'wis','normal',false),'normal');
const condition=(f:ReturnType<typeof fixture>,name:'poisoned'|'frightened'|'blinded'|'unconscious'|'incapacitated')=>{const state=f.combat;state.selfEffects.push({id:crypto.randomUUID(),name,nameEn:name,kind:'other',fromSpell:false,conditions:[name],expiry:null});f.character.combat_state_json=JSON.stringify(state);};
const poison=c();condition(poison,'poisoned');check(poison,{rolls:[3,7]});assert.equal(latest(poison).mode,'disadvantage');check(poison,{mode:'advantage',rolls:[4]});assert.equal(latest(poison).mode,'normal');
const fear=c();condition(fear,'frightened');check(fear,{fearSourceVisible:true,rolls:[1,9]});assert.equal(latest(fear).mode,'disadvantage');check(fear);assert.equal(latest(fear).mode,'normal');
const blind=c();condition(blind,'blinded');assert.throws(()=>check(blind,{sightOnly:true}),/automatically fails/);check(blind,{attribute:'str'});
const asleep=c();condition(asleep,'unconscious');assert.throws(()=>check(asleep));
const stunned=c();condition(stunned,'incapacitated');check(stunned);guide(stunned);assert.equal(points(stunned),1,'a conscious check reroll costs no action or reaction');
console.log('Ability checks/Magical Guidance: frozen modifiers, lower replacements, one-of-two d20, outcomes/DCs, selected feature/level, resource rollback, all skills/abilities, floors, bookkeeping and record limits passed');
