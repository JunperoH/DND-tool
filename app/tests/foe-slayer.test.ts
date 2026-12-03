import { FOE_SLAYER as FS,type FoeSlayerChoice } from '../shared/foe-slayer-state.js';
import { UNARMED_STRIKE } from '../shared/martial-arts.js';
import { advanceCombatTime } from '../shared/combat-time.js';
import { FAVORED_ENEMY_FEATURES as FEATURES,FAVORED_FOE as FF,FAVORED_FOE_CHOICE } from '../shared/ranger-feature-choice.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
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



const actor=(extra={})=>fixture([{class_id:'ranger',level:20}],[...FEATURES,FS],{race_id:'human',background_id:'soldier',...extra});
type Actor=ReturnType<typeof actor>;
const target={target:'Dragon',type:'dragon' as const,confirmed:true as const};
const choice:FoeSlayerChoice={source:'enemy',enemy:target,beforeEffects:true};
const weapon=(kind:'attack'|'damage'='damage',extra={}):ClassCombatSelection=>({ability:'weapon-roll',weaponId:'rapier',kind,options:{},hit:true,context:{attackTarget:{target:'Dragon',creature:true}},...extra});
const configure=(c:Actor)=>c.resolve({ability:'configure-favored-enemy',level:1,choice:{kind:'type',type:'dragon'},speaks:false});
const next=(c:Actor)=>{c.resolve({ability:'next-turn'});c.resolve({ability:'start-own-turn'});};
const after=(c:Actor,id:string,input=choice)=>c.resolve({ability:'foe-slayer-after',rollId:id,choice:input});
for(const score of [8,10,14,20]){
 const c=actor({ability_scores_json:JSON.stringify({str:18,dex:14,con:14,int:14,wis:score,cha:14})});configure(c);const bonus=Math.floor((score-10)/2);
 const initial=c.resolve(weapon('damage',{foeSlayer:choice}));assert.equal(initial.combat.history[0].total,6+bonus);assert.equal(initial.combat.history[0].foeSlayer!.bonus,bonus);assert.ok(c.combat.classState.usedThisTurn.includes(FS));
 assert.throws(()=>c.resolve(weapon('attack',{foeSlayer:choice})),/share one use/);next(c);
 const attack=c.resolve(weapon('attack'),()=>10).combat.history[0],original=JSON.parse(JSON.stringify(attack));const adjusted=after(c,attack.id).combat.history[0];
 assert.equal(adjusted.total,attack.total+bonus);assert.equal(adjusted.adjustmentOf,attack.id);assert.deepEqual(c.combat.history.find(row=>row.id===attack.id),original);assert.equal(adjusted.foeSlayer!.timing,'after');
 assert.throws(()=>after(c,attack.id),/closed|already/);assert.throws(()=>c.resolve(weapon('damage',{foeSlayer:choice,attackId:attack.id})),/share one use/);
 c.resolve(weapon('damage',{attackId:attack.id}));next(c);
 const damage=c.resolve(weapon('damage')).combat.history[0];const modified=after(c,damage.id).combat.history[0];assert.equal(modified.total,damage.total+bonus);assert.equal(modified.rows[0].dice.length,1);
}
const critical=actor();configure(critical);critical.resolve(weapon('damage',{options:{critical:true},foeSlayer:choice}));assert.equal(critical.combat.history[0].rows[0].dice.length,2);assert.equal(critical.combat.history[0].total,10,'critical doubles dice, never Wisdom');
const plain=actor();configure(plain);plain.resolve(weapon('damage',{weaponId:UNARMED_STRIKE,foeSlayer:choice}));assert.equal(plain.combat.history[0].total,7);
const low=actor({level:20,_classes:[{class_id:'ranger',level:19},{class_id:'fighter',level:1}]});configure(low);assert.throws(()=>low.resolve(weapon('damage',{foeSlayer:choice})),/ranger level 20/);
const copy=actor({_features:[...FEATURES.map(feature_id=>({feature_id,name:feature_id})),{feature_id:FS,name:'copy',is_custom:1}]});configure(copy);assert.throws(()=>copy.resolve(weapon('damage',{foeSlayer:choice})),/real ranger/);
const naturalOne=actor();configure(naturalOne);const one=naturalOne.resolve(weapon('attack'),()=>1).combat.history[0];after(naturalOne,one.id);assert.equal(naturalOne.combat.history[0].rows[0].dice[0],1);assert.throws(()=>naturalOne.resolve(weapon('damage',{attackId:one.id})),/recorded miss or critical hit/);
const closed=actor();configure(closed);const done=closed.resolve(weapon()).combat.history[0];closed.resolve({ability:'close-foe-slayer-roll',rollId:done.id,effectsApplied:true});assert.throws(()=>after(closed,done.id),/closed/);
const stale=actor();configure(stale);const old=stale.resolve(weapon()).combat.history[0];next(stale);assert.throws(()=>after(stale,old.id),/this own turn|window is closed/);
const changed=actor();const unchosen=changed.resolve(weapon()).combat.history[0];configure(changed);assert.throws(()=>after(changed,unchosen.id),/existed when/);
const settled=actor();configure(settled);const hit=settled.resolve(weapon('attack')).combat.history[0];settled.resolve(weapon('damage',{attackId:hit.id}));assert.throws(()=>after(settled,hit.id),/closed|resolved/);
const wrong=actor();configure(wrong);assert.throws(()=>wrong.resolve(weapon('damage',{foeSlayer:{...choice,enemy:{...target,target:'Other'}}})),/actual attack target/);assert.throws(()=>wrong.resolve(weapon('damage',{foeSlayer:choice,context:{attackTarget:{target:'Dragon',creature:false}}})),/creature target/);
wrong.resolve({ability:'next-turn'});assert.throws(()=>wrong.resolve(weapon('damage',{foeSlayer:choice})),/own turn/);
const markChoice={choice_id:FAVORED_FOE_CHOICE,owner_type:'class_feature',owner_id:FF,option_type:'class_feature',option_id:FF,class_id:'ranger',level:1};
const marked=actor({_features:[FS,FF].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[markChoice]});
const markSlayer:FoeSlayerChoice={source:'mark',beforeEffects:true};
assert.throws(()=>marked.resolve(weapon('attack',{foeSlayer:markSlayer})),/mark recorded/);
marked.resolve(weapon('damage',{favoredFoe:{mode:'mark',addDamage:true,firstHitThisTurn:true},foeSlayer:markSlayer}));assert.equal(marked.combat.history[0].total,10);assert.equal(marked.combat.history[0].foeSlayer!.markId,marked.combat.classState.favoredFoe!.id);
next(marked);const attack=marked.resolve(weapon('attack')).combat.history[0];after(marked,attack.id,markSlayer);assert.equal(marked.combat.history[0].foeSlayer!.markId,marked.combat.classState.favoredFoe!.id);
const timed=actor();configure(timed);const timeRoll=timed.resolve(weapon()).combat.history[0];const elapsed=timed.combat;advanceCombatTime(elapsed,60);timed.edit({combat_state_json:JSON.stringify(elapsed)});assert.throws(()=>after(timed,timeRoll.id),/closed/);
// The original Attack-action strike keeps its identity after an adjustment.
const sequence=actor();configure(sequence);sequence.resolve({ability:'start-attack-action',source:'normal',actionAvailable:true,reason:''});
const sequenceId=sequence.combat.classState.attacks.action!.id;
const strike=(kind:'attack'|'damage'|'miss'):ClassCombatSelection=>({ability:'sequence-strike',sequenceId,source:'action',index:0,kind,weaponId:'rapier',options:{},hit:true,bonusAvailable:true,context:{attackTarget:{target:'Dragon',creature:true}}});
const sequenceAttack=sequence.resolve(strike('attack')).combat.history[0];after(sequence,sequenceAttack.id);sequence.resolve(strike('damage'));
assert.equal(sequence.combat.classState.attacks.action!.strikes[0].attackId,sequenceAttack.id);
const miss=actor();configure(miss);miss.resolve({ability:'start-attack-action',source:'normal',actionAvailable:true,reason:''});
const missInput={...strike('attack'),sequenceId:miss.combat.classState.attacks.action!.id};const missed=miss.resolve(missInput).combat.history[0];miss.resolve({...missInput,kind:'miss'});assert.throws(()=>after(miss,missed.id),/resolved/);
const invalidTime=timed.combat;const unchanged=JSON.stringify(invalidTime);assert.throws(()=>advanceCombatTime(invalidTime,0.5));assert.equal(JSON.stringify(invalidTime),unchanged);
console.log('PASS Foe Slayer weapon rules: before/after attack and damage, shared turn use, frozen originals, signed Wisdom, critical/unarmed, actual enemy/mark, level/custom gates, closed/stale/settled windows and atomic failures');
ruleDb.close();db.close();
