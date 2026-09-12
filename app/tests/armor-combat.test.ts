import { MANTLE_MAJESTY } from '../shared/bard-glamour.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { resolveClassCombat, type ClassCombatSelection } from '../shared/class-combat.js';
import { armorEffects, armorDisadvantage, armorSpellIssue } from '../shared/armor-rules.js';
import { abilityCheckMode } from '../shared/ability-checks.js';
import { savingThrowMode } from '../shared/saving-throws.js';
import { readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { CharacterPayload } from '../shared/character-document.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE } from '../shared/wild-shape-forms.js';
import { inventoryItemKey } from '../shared/inventory-identity.js';
import { projectDruidCharacter } from '../shared/druid-view.js';

const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
function lookup<T>(table: string, id: string): T | null {
  const stmt = rules.prepare(`SELECT * FROM ${table} WHERE id = ?`);
  try { stmt.bind([id]); return stmt.step() ? stmt.getAsObject() as T : null; } finally { stmt.free(); }
}
const equipment = (id: string) => lookup<EquipmentData>('equipment', id), spell = (id: string) => lookup<SpellData>('spells', id);
function fixture(extra: CharacterPayload = {}) {
  const id = createCharacterRecord(db, { name:'Armor rules',class_id:'fighter',level:10,max_hp:30,current_hp:30,proficiency_bonus:4,
    ability_scores_json:'{"str":14,"dex":14,"con":14,"int":16,"wis":10,"cha":12}', armor_prof_json:'[]', weapon_prof_json:'["quarterstaff"]',
    _classes:[{class_id:'fighter',level:9},{class_id:'wizard',level:1}], _features:[{feature_id:'indomitable-1-use',name:'Indomitable'}],
    _inventory:[{equipment_id:'padded-armor',quantity:1,is_equipped:1},{equipment_id:'quarterstaff',quantity:1,is_equipped:1}],
    _spells:[{spell_id:'fire-bolt',spellcasting_source:'wizard',is_prepared:1},{spell_id:'magic-missile',spellcasting_source:'wizard',is_prepared:1}], ...extra });
  let character = loadCharacterRecord(db,id,false)!;
  character.inventory = character.inventory.map(i=>({...i,...(i.equipment_id?equipment(i.equipment_id):{}),id:i.id}));
  let runtime: CharacterRuntimeState = { maxHp:30,currentHp:30,tempHp:0,lifeStatus:'alive',deathSaveSuccesses:0,deathSaveFailures:0,hitDiceTotal:10,hitDiceUsed:0,constitutionModifier:2,
    spellSlotsTotal:[4,3,3],spellSlotsUsed:[0,0,0],pactSlotsTotal:0,pactSlotsUsed:0,
    featureResources:{'rule:fighter:indomitable':{max:3,used:0,reset:'long'},'rule:monk:ki':{max:20,used:0,reset:'short'},[WILD_SHAPE_RESOURCE]:{max:2,used:0,reset:'short'}} };
  function act(selection: ClassCombatSelection, dice: number[] = []) {
    const before = structuredClone({character,runtime});let result;
    try { result=resolveClassCombat(character,runtime,{type:'resolveClassAction',expectedRevision:character.revision!,requestId:crypto.randomUUID(),selection},()=>dice.shift()??7,
      {equipment,spell,form:id=>getWildShapeForm(rules,id)}); } finally { assert.deepEqual({character,runtime},before); }
    runtime=result.runtime;character={...character,revision:character.revision!+1,combat_state_json:JSON.stringify(result.combat)};return result;
  }
  return {act,get character(){return character;},get state(){return readCombatState(character.combat_state_json);},get runtime(){return runtime;}};
}
try {
  const rows=rules.exec('SELECT id,armor_prof_json FROM classes ORDER BY id')[0].values;assert.equal(rows.length,13);
  for (const row of rows) {
    const trained=JSON.parse(String(row[1]??'[]')) as string[];
    const c=fixture({class_id:String(row[0]),_classes:[{class_id:String(row[0]),level:10}],armor_prof_json:String(row[1]??'[]'),_inventory:[{equipment_id:'plate-armor',quantity:1,is_equipped:1}]});
    assert.equal(armorEffects(c.character).untrained.length,trained.some(p=>['all-armor','heavy','heavy-armor'].includes(p))?0:1,String(row[0]));
  }
  const c=fixture();assert.equal(armorEffects(c.character).untrained.length,1);
  for(const ability of ['str','dex']) assert.equal(armorDisadvantage(c.character,ability),true);
  for(const ability of ['con','int','wis','cha','none']) assert.equal(armorDisadvantage(c.character,ability),false);
  const check=c.act({ability:'roll-ability-check',attribute:'dex',skill:'stealth',rolls:[19,3]});assert.equal(check.combat.history[0].total,5);
  assert.equal(check.combat.history[0].mode,'disadvantage');
  c.act({ability:'roll-ability-check',attribute:'dex',skill:'stealth',mode:'advantage',rolls:[12]});
  assert.equal(abilityCheckMode(c.character,c.state,'wis','normal',false,'stealth'),'normal');
  const physical=c.act({ability:'weapon-roll',weaponId:'quarterstaff',kind:'attack',options:{}},[19,2]);
  assert.equal(physical.combat.history[0].mode,'disadvantage');assert.deepEqual(physical.combat.history[0].rows[0].dice,[19,2]);
  assert.throws(()=>c.act({ability:'cast-spell',spellId:'fire-bolt'}),/without proficiency/);
  assert.throws(()=>c.act({ability:'cast-spell',spellId:'magic-missile',pool:'regular',slotLevel:1}),/without proficiency/);
  assert.deepEqual(c.runtime.spellSlotsUsed,[0,0,0]);
  assert.throws(()=>c.act({ability:'roll-saving-throw',save:'dex',rolls:[19]}),/correct number/);
  const save=c.act({ability:'roll-saving-throw',save:'dex',rolls:[19,2],dc:10});assert.equal(save.combat.history[0].total,4);assert.equal(save.combat.history[0].purpose,'save');
  c.act({ability:'roll-saving-throw',save:'str',saveMode:'advantage',rolls:[12]});
  assert.throws(()=>c.act({ability:'indomitable',save:'dex',failedSave:true,roll:20}),/other original/);
  const reroll=c.act({ability:'indomitable',save:'dex',failedSave:true,roll:20,retainedRoll:2});
  assert.deepEqual(reroll.combat.history[0].rows[0].dice,[20,2]);assert.equal(reroll.combat.history[0].total,4);assert.equal(c.runtime.featureResources['rule:fighter:indomitable'].used,1);

  const light=fixture({armor_prof_json:'["light-armor"]'});assert.equal(armorSpellIssue(light.character),null);
  assert.equal(armorDisadvantage(light.character,'str','athletics'),false);assert.equal(armorDisadvantage(light.character,'dex','stealth'),true);
  assert.equal(armorDisadvantage(light.character,'dex','acrobatics'),false);
  assert.equal(armorDisadvantage(light.character,'wis','stealth'),false);
  const cast=light.act({ability:'cast-spell',spellId:'fire-bolt'});const castId=cast.combat.classState.spellRolls[0].cast.id;
  light.character.armor_prof_json='[]';
  light.act({ability:'spell-roll-attack',castId,index:0,target:'Enemy',rolls:[14]});
  light.act({ability:'spell-roll-outcome',castId,index:0,attackId:light.state.classState.spellRolls[0].instances[0].attack!.id,outcome:'hit'});
  light.act({ability:'spell-roll-damage',castId,index:0,rolls:[[4,5]]});
  assert.equal(light.state.classState.spellRolls[0].instances[0].damage!.total,9,'already paid spell damage remains resolvable');
  assert.throws(()=>light.act({ability:'cast-spell',spellId:'fire-bolt'}),/without proficiency/);

  const shield=fixture({armor_prof_json:'["all-armor"]',_inventory:[{equipment_id:'shield',quantity:1,is_equipped:1}]});
  assert.equal(armorEffects(shield.character).untrained[0].kind,'shield');shield.character.armor_prof_json='["shields"]';assert.equal(armorSpellIssue(shield.character),null);
  const master=fixture({armor_prof_json:'["medium"]',_inventory:[{equipment_id:'half-plate-armor',quantity:1,is_equipped:1}],
    _level_choices:[{class_id:'fighter',level:4,choice_type:'feat',feat_id:'medium-armor-master'}]});
  assert.ok(equipment('half-plate-armor'));assert.equal(armorDisadvantage(master.character,'dex','stealth'),false);
  master.character.armor_prof_json='[]';assert.equal(armorDisadvantage(master.character,'dex','stealth'),true,'feat does not grant armor proficiency');

  const monk=fixture({class_id:'monk',level:14,_classes:[{class_id:'monk',level:14}],_features:[{feature_id:'diamond-soul',name:'Diamond Soul'}]});
  assert.throws(()=>monk.act({ability:'diamond-soul',save:'str',failedSave:true,roll:18}),/other original/);
  const diamond=monk.act({ability:'diamond-soul',save:'str',failedSave:true,roll:18,retainedRoll:3});assert.equal(diamond.combat.history[0].total,9);assert.equal(monk.runtime.featureResources['rule:monk:ki'].used,1);
  const restrained=readCombatState('{}');restrained.selfEffects.push({id:'restrained',name:'Restrained',nameEn:'Restrained',kind:'other',fromSpell:false,conditions:['restrained'],expiry:null});
  assert.equal(savingThrowMode(light.character,restrained,'dex','advantage'),'normal');assert.equal(savingThrowMode(light.character,restrained,'con'),'normal');

  const barb=fixture({class_id:'barbarian',level:2,_classes:[{class_id:'barbarian',level:2}],_features:['rage','danger-sense'].map(feature_id=>({feature_id,name:feature_id}))});
  const raging=barb.state;raging.classState.effects.rage={roundsLeft:10,sustained:true};
  assert.equal(savingThrowMode(barb.character,raging,'str'),'normal','Rage advantage cancels untrained armor');
  assert.equal(savingThrowMode(barb.character,raging,'dex','normal',true),'normal','Danger Sense cancels untrained armor');
  barb.character.armor_prof_json='["light"]';assert.equal(savingThrowMode(barb.character,raging,'dex','normal',true),'advantage');
  raging.selfEffects.push({id:'blinded',name:'Blinded',nameEn:'Blinded',kind:'other',fromSpell:false,conditions:['blinded'],expiry:null});
  assert.equal(savingThrowMode(barb.character,raging,'dex','normal',true),'normal','Blinded prevents Danger Sense');
  const dodging=fixture({class_id:'monk',level:14,_classes:[{class_id:'monk',level:14}],
    _features:['ki','patient-defense'].map(feature_id=>({feature_id,name:feature_id}))});
  dodging.act({ability:'patient-defense'});
  const blind=dodging.act({ability:'apply-self-effect',name:'Blindness',kind:'spell',conditions:['blinded']});
  assert.equal(savingThrowMode(dodging.character,blind.combat,'dex'),'normal','Dodge cancels armor even for unseen effects while blinded');
  dodging.character.inventory[0].is_equipped=0;
  const unseenSave=dodging.act({ability:'roll-saving-throw',save:'dex',rolls:[18,3]});
  assert.equal(unseenSave.combat.history[0].mode,'advantage');assert.equal(unseenSave.combat.history[0].total,20);
  const grapple=dodging.act({ability:'apply-self-effect',name:'Grapple',kind:'other',conditions:['grappled']});
  assert.equal(grapple.combat.classState.monk.dodge,false,'Speed-zero condition ends Dodge');
  assert.equal(savingThrowMode(dodging.character,grapple.combat,'dex'),'normal');
  const unable=readCombatState('{}');unable.classState.monk.dodge=true;
  for(const condition of ['incapacitated','grappled','restrained'] as const){
    unable.selfEffects=[{id:condition,name:condition,nameEn:condition,kind:'other',fromSpell:false,conditions:[condition],expiry:null}];
    assert.equal(savingThrowMode(dodging.character,unable,'dex'),condition==='restrained'?'disadvantage':'normal');
  }
  const bard=fixture({class_id:'bard',level:6,_classes:[{class_id:'bard',level:6}],_features:[MANTLE_MAJESTY,'countercharm'].map(feature_id=>({feature_id,name:feature_id}))});
  bard.runtime.featureResources['rule:bard:mantle-of-majesty']={max:1,used:0,reset:'long'};
  const command={ability:'mantle-of-majesty',target:'Guard',word:'halt',visibleWithin60:true,canCastVerbal:true,spellTimingConfirmed:true,understands:true,undead:false,directlyHarmful:false} as const;
  assert.throws(()=>bard.act(command),/without proficiency/);assert.equal(bard.runtime.featureResources['rule:bard:mantle-of-majesty'].used,0);
  bard.act({ability:'countercharm',canPerform:true});
  const counter=bard.act({ability:'countercharm-save',save:'dex',against:'frightened',canHear:true,rolls:[15]});assert.equal(counter.combat.history[0].mode,'normal');
  bard.character.armor_prof_json='["light"]';bard.act(command);assert.equal(bard.runtime.featureResources['rule:bard:mantle-of-majesty'].used,1);
  const astral=fixture({class_id:'monk',level:18,_classes:[{class_id:'monk',level:18}],_features:[{feature_id:'empty-body',name:'Empty Body'}]});
  assert.throws(()=>astral.act({ability:'empty-body',mode:'astral',castingTimeCompleted:true}),/without proficiency/);assert.equal(astral.runtime.featureResources['rule:monk:ki'].used,0);
  astral.character.inventory[0].is_equipped=0;astral.act({ability:'empty-body',mode:'astral',castingTimeCompleted:true});assert.equal(astral.runtime.featureResources['rule:monk:ki'].used,8);

  const druid=fixture({class_id:'druid',level:18,_classes:[{class_id:'druid',level:18}],_features:[F.wildShape,F.circleForms,F.combatWildShape,F.beastSpells].map(feature_id=>({feature_id,name:feature_id}))});
  druid.act({ability:'wild-shape',formId:'wolf',timing:'bonus',seen:true,mergeEquipment:true});assert.equal(armorSpellIssue(druid.character),null);
  assert.equal(armorSpellIssue(projectDruidCharacter(druid.character,equipment)),null);
  const kept=fixture({class_id:'druid',level:18,_classes:[{class_id:'druid',level:18}],_features:[F.wildShape,F.circleForms,F.combatWildShape].map(feature_id=>({feature_id,name:feature_id}))});
  kept.act({ability:'wild-shape',formId:'wolf',timing:'bonus',seen:true,equipmentChoices:[{itemKey:inventoryItemKey(kept.character.inventory[0]),mode:'retained',fitConfirmed:true}]});
  assert.ok(armorSpellIssue(kept.character));assert.ok(armorSpellIssue(projectDruidCharacter(kept.character,equipment)));
  const shape=kept.state.classState.druid.shape!,bite=shape.form.actions.find(a=>a.nameEn==='Bite')!;
  const attack=kept.act({ability:'wild-shape-roll',shapeId:shape.id,actionId:bite.id,kind:'attack',target:'Enemy',rolls:[18,2]});assert.equal(attack.combat.history[0].mode,'disadvantage');
  console.log('Armor rules passed: actual worn items/proficiencies, typed checks and attacks, saves/one-die rerolls, spell gates/paid continuation, feat exception and form equipment');
} finally { db.close();rules.close(); }
