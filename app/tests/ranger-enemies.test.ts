import { FAVORED_ENEMY_FEATURES as FEATURES,FAVORED_FOE as FF,FAVORED_FOE_CHOICE } from '../shared/ranger-feature-choice.js';
import { activeEnemies,matchFavoredEnemy } from '../shared/ranger-enemies.js';
import { liveCharacterInput } from '../server/character-derivation.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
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


const actor=(level=14,extra={})=>fixture([{class_id:'ranger',level}],FEATURES,{race_id:'human',background_id:'soldier',...extra});
const config=(level:1|6|14,type:'dragon'|'undead'|'beast'='dragon'):ClassCombatSelection=>({ability:'configure-favored-enemy',level,choice:{kind:'type',type},speaks:false});
const target={target:'Red dragon',type:'dragon' as const,confirmed:true as const};
const track:ClassCombatSelection={ability:'roll-ability-check',attribute:'wis',skill:'survival',favoredEnemy:{...target,purpose:'track'},rolls:[3,17],dc:15};
for(const level of [1,5,6,13,14,20]){
 const c=actor(level),before=structuredClone(c.runtime);c.resolve(config(1));
 for(const key of ['featureResources','spellSlotsUsed','pactSlotsUsed','currentHp','hitDiceUsed'] as const)assert.deepEqual(c.runtime[key],before[key],'choosing enemies has no combat resource cost');
 if(level>=6)c.resolve(config(6,'undead'));else assert.throws(()=>c.resolve(config(6,'undead')),/required ranger level/);
 if(level>=14)c.resolve(config(14,'beast'));else assert.throws(()=>c.resolve(config(14,'beast')),/required ranger level/);
 assert.equal(activeEnemies(c.character,c.combat).length,level>=14?3:level>=6?2:1);
 c.resolve(track);const check=c.combat.classState.abilityChecks.at(-1)!;assert.equal(check.mode,'advantage');assert.equal(check.original.total,19);assert.equal(check.outcome,'passed');assert.equal(c.combat.history[0].favoredEnemy!.target.target,'Red dragon');
 c.resolve({...track,mode:'disadvantage',rolls:[12]});assert.equal(c.combat.classState.abilityChecks.at(-1)!.mode,'normal');
 assert.throws(()=>c.resolve({...track,skill:'perception'}),/WIS Survival/);
}
const c=actor();c.resolve(config(1));const chosen=c.combat.classState.rangerEnemies.choices[0];
assert.throws(()=>c.resolve(config(6)),/additional enemies/);
assert.throws(()=>c.resolve({...track,favoredEnemy:{...target,type:'ooze',purpose:'track'}}),/does not match/);
assert.throws(()=>c.resolve({...track,rolls:[12]}),/correct number/);
c.resolve({ability:'configure-favored-enemy',level:6,choice:{kind:'humanoids',races:['Orc','Gnoll']},speaks:true,language:'Orc',languageSpokenByEnemy:true});
assert.ok(liveCharacterInput(c.character).languages!.includes('Orc'));
assert.ok(matchFavoredEnemy(c.character,c.combat,{target:'Scout',type:'humanoid',race:' orc ',confirmed:true}));
assert.equal(matchFavoredEnemy(c.character,c.combat,{target:'Scout',type:'humanoid',race:'Goblin',confirmed:true}),undefined);
assert.throws(()=>c.resolve({ability:'configure-favored-enemy',level:14,choice:{kind:'humanoids',races:['orc','ＯＲＣ']},speaks:false}),/distinct/);
assert.throws(()=>c.resolve({ability:'configure-favored-enemy',level:14,choice:{kind:'humanoids',races:['Human','Orc']},speaks:false}),/additional enemies/);
assert.throws(()=>c.resolve({ability:'configure-favored-enemy',level:14,choice:{kind:'type',type:'beast'},speaks:true,language:'Draconic'}),/language spoken/);
c.resolve({...track,attribute:'int',skill:'history',favoredEnemy:{...target,purpose:'recall'}});assert.equal(c.combat.classState.abilityChecks.at(-1)!.mode,'advantage');
const old=c.combat.history[0];c.resolve(config(1,'undead'));assert.equal(c.combat.history[0].favoredEnemy!.choiceId,chosen.id);assert.deepEqual(c.combat.history[0],old,'changing choices does not rewrite an old check');
assert.throws(()=>c.resolve(track),/does not match/);
c.edit({classes:c.character.classes.map(row=>({...row,level:1}))});assert.equal(activeEnemies(c.character,c.combat).length,1);assert.ok(!liveCharacterInput(c.character).languages!.includes('Orc'));
const multiclass=fixture([{class_id:'ranger',level:1},{class_id:'fighter',level:19}],FEATURES);assert.throws(()=>multiclass.resolve(config(6)),/required ranger level/);
const higherOnly=actor(1,{_features:[{feature_id:FEATURES[2],name:'Only higher feature'}]});assert.throws(()=>higherOnly.resolve(config(1)),/real, unreplaced/);
const settings=actor();settings.resolve(config(1));settings.resolve({...track,dc:30});assert.ok(settings.combat.classState.abilityChecks.at(-1)!.opportunity);settings.resolve(config(6,'undead'));assert.ok(settings.combat.classState.abilityChecks.at(-1)!.opportunity,'configuration is bookkeeping, not a new game action');settings.setHp(0);settings.resolve(config(14,'beast'));
const copied=actor(20,{_features:FEATURES.map(feature_id=>({feature_id,name:'copy',is_custom:1}))});assert.throws(()=>copied.resolve(config(1)),/real, unreplaced/);
const replaced=actor(14,{_features:[...FEATURES,FF].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:FAVORED_FOE_CHOICE,owner_type:'class_feature',owner_id:FF,option_type:'class_feature',option_id:FF,class_id:'ranger',level:1}]});assert.throws(()=>replaced.resolve(config(1)),/real, unreplaced/);
console.log('PASS ranger enemies: actual feature and ranger-level slots, distinct types/two humanoid races, language qualification, tracking and recall advantage, disadvantage cancellation, target mismatch, history snapshots and multiclass/replacement gates');
ruleDb.close();db.close();
