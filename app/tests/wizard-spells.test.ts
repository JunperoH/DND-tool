import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord,loadCharacterRecord } from '../server/character-store.js';
import { queryAll,queryOne } from '../server/db.js';
import { emptyCombatState } from '../shared/combat.js';
import { configureWizardSpells,prepareWizardSpells,planWizardCast,isSignatureSpell,isWizardPrepared,wizardPreparationReview } from '../shared/wizard-spells.js';
import type { SpellData } from '../src/engine/types.js';
const SQL=await initSqlJs(),db=new SQL.Database(),ruleDb=new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db',import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql',import.meta.url),'utf-8'));
const rules={spell:(id:string)=>queryOne(ruleDb,'SELECT * FROM spells WHERE id=?',[id]) as unknown as SpellData|null,spellClasses:(id:string)=>queryAll(ruleDb,'SELECT class_id FROM spell_classes WHERE spell_id=?',[id]).map(row=>String(row.class_id))};
function wizard(level:number){return loadCharacterRecord(db,createCharacterRecord(db,{name:'Wizard talents rules',class_id:'wizard',level,max_hp:80,current_hp:80,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":8,"wis":14,"cha":16}',_classes:[{class_id:'wizard',level}],_features:['spell-mastery','signature-spell'].map(feature_id=>({feature_id,name:feature_id})),_spells:['magic-missile','shield','scorching-ray','web','fireball','fly','cure-wounds'].map(spell_id=>({spell_id,spellcasting_source:'wizard',is_prepared:0}))}),false)!;}
const selection=(mode:'mastery'|'signature',spells:[string,string],study?:true)=>({ability:'configure-wizard-spells' as const,mode,spells,inSpellbook:true as const,studiedEightHours:study});
for(const level of [17,18,19,20]){const c=wizard(level),s=emptyCombatState();for(const mode of ['mastery','signature'] as const){const cmd=selection(mode,mode==='mastery'?['magic-missile','web']:['fireball','fly']);if(level<(mode==='mastery'?18:20)){const before=JSON.stringify(s);assert.throws(()=>configureWizardSpells(c,s,cmd,crypto.randomUUID(),rules));assert.equal(JSON.stringify(s),before);}else{configureWizardSpells(c,s,cmd,crypto.randomUUID(),rules);assert.equal(s.classState.wizardSpells[mode]!.spells.length,2);}}}
const c=wizard(20),s=emptyCombatState();configureWizardSpells(c,s,selection('mastery',['magic-missile','web']),crypto.randomUUID(),rules);assert.throws(()=>planWizardCast(c,s,'magic-missile','mastery','wizard',1,rules),/Prepare/);
const prep=prepareWizardSpells(c,s,{ability:'prepare-wizard-spells',spells:['magic-missile','web'],expectedRest:0,studied:true},rules);assert.equal(prep.minutes,3);assert.equal(prep.count,2);assert.ok(isWizardPrepared(c,'magic-missile','wizard',s,rules));assert.equal(planWizardCast(c,s,'magic-missile','mastery','wizard',1,rules).mode,'mastery');
assert.throws(()=>planWizardCast(c,s,'magic-missile','mastery','sorcerer',1,rules),/selected wizard/);assert.throws(()=>planWizardCast(c,s,'magic-missile','mastery','wizard',2,rules),/upcasting/);
for(let i=0;i<5;i++)assert.equal(planWizardCast(c,s,'magic-missile','mastery','wizard',1,rules).mode,'mastery');
configureWizardSpells(c,s,selection('signature',['fireball','fly']),crypto.randomUUID(),rules);assert.ok(isSignatureSpell(c,'fireball','wizard',s,rules));assert.ok(isWizardPrepared(c,'fireball','wizard',s,rules));assert.equal(isSignatureSpell(c,'fireball','sorcerer',s,rules),false);
s.classState.wizardSpells.signatureUsed=['fireball'];assert.throws(()=>planWizardCast(c,s,'fireball','signature','wizard',3,rules),/expended/);assert.equal(planWizardCast(c,s,'fly','signature','wizard',3,rules).mode,'signature');
s.classState.wizardSpells.rests++;const counts=prepareWizardSpells(c,s,{ability:'prepare-wizard-spells',spells:['fireball','fly','shield'],expectedRest:1,studied:true},rules);assert.equal(counts.count,1);assert.equal(counts.minutes,1);
const lowered={...c,classes:c.classes.map(cls=>({...cls,level:1}))};assert.equal(isWizardPrepared(lowered,'shield','wizard',s,rules),false);assert.equal(isWizardPrepared(lowered,'fireball','wizard',s,rules),false);
assert.deepEqual(wizardPreparationReview(lowered,s,rules),{count:3,limit:1,overLimit:true,unavailable:['fireball','fly']});
// Once a dedicated list exists, stale legacy preparation flags cannot restore an omitted spell.
c.spells.find(spell=>spell.spell_id==='magic-missile')!.is_prepared=1;
assert.equal(isWizardPrepared(c,'magic-missile','wizard',s,rules),false);
const removed={...lowered,spells:lowered.spells.filter(spell=>spell.spell_id!=='shield')};
assert.deepEqual(wizardPreparationReview(removed,s,rules).unavailable,['fireball','fly','shield']);
const restored=structuredClone(s);restored.classState.wizardSpells.rests++;
prepareWizardSpells(lowered,restored,{ability:'prepare-wizard-spells',spells:['shield'],expectedRest:2,studied:true},rules);
assert.equal(isWizardPrepared(lowered,'shield','wizard',restored,rules),true);
assert.deepEqual(wizardPreparationReview(lowered,restored,rules),{count:1,limit:1,overLimit:false,unavailable:[]});

const before=JSON.stringify(s);for(const cmd of [selection('mastery',['cure-wounds','web'],true),selection('mastery',['magic-missile','shield'],true),selection('signature',['fireball','fireball']),selection('signature',['fireball','fly'])]){assert.throws(()=>configureWizardSpells(c,s,cmd,crypto.randomUUID(),rules));assert.equal(JSON.stringify(s),before);}
assert.throws(()=>configureWizardSpells(c,s,selection('mastery',['shield','web']),crypto.randomUUID(),rules),/eight hours/);assert.equal(configureWizardSpells(c,s,selection('mastery',['shield','web'],true),crypto.randomUUID(),rules).studiedHours,8);
const first=wizard(1),firstState=emptyCombatState();assert.throws(()=>prepareWizardSpells(first,firstState,{ability:'prepare-wizard-spells',spells:['magic-missile','shield'],expectedRest:0,studied:true},rules),/exceeds/);assert.throws(()=>prepareWizardSpells(first,firstState,{ability:'prepare-wizard-spells',spells:['web'],expectedRest:0,studied:true},rules),/available/);
first.current_hp=0;assert.throws(()=>prepareWizardSpells(first,firstState,{ability:'prepare-wizard-spells',spells:[],expectedRest:0,studied:true},rules),/conscious/);
console.log('PASS Wizard spell talents rules: 17/18/19/20 thresholds, actual wizard spellbook source, preparation limit/time, signature exemption and independent uses, lowest-level at-will casting, study-only replacement, immutable failures');db.close();ruleDb.close();
