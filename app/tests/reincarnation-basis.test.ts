import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import initSqlJs from 'sql.js';
import {SqlRuleDataProvider} from '../server/character-derivation.js';
import {createCharacterRecord,loadCharacterRecord} from '../server/character-store.js';
import {prepareReincarnationBasis} from '../server/reincarnation-basis.js';
import {deriveReincarnationBuild,reincarnationRaceChoices} from '../shared/reincarnation-build.js';
const SQL=await initSqlJs(),db=new SQL.Database(),rules=new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db',import.meta.url))),provider=new SqlRuleDataProvider(rules);
db.run(readFileSync(new URL('../schema/characters_schema.sql',import.meta.url),'utf8'));
const record=(snapshot?:unknown)=>{
 const id=createCharacterRecord(db,{name:'Legacy ancestry sources',race_id:'elf',subrace_id:'high-elf',background_id:'acolyte',class_id:'wizard',level:3,max_hp:21,current_hp:0,life_status:'dead',death_save_failures:3,ability_scores_json:'{"str":10,"dex":12,"con":10,"int":11,"wis":10,"cha":10}',skill_prof_json:'["arcana","perception","insight","religion"]',tool_prof_json:'["alchemists-supplies"]',language_json:'["common","elvish","draconic"]',input_json:snapshot?JSON.stringify(snapshot):null,_classes:[{class_id:'wizard',level:3}],_spells:[
  {spell_id:'fire-bolt',casting_origin:'feature',spellcasting_source:'wizard',grant_owner_type:'race_trait',grant_owner_id:'cantrip'},
  {spell_id:'magic-missile',casting_origin:'class',spellcasting_source:'wizard'},
  {spell_id:'shield'},
 ]});return loadCharacterRecord(db,id,false)!;
};
const legacy=record(),before=JSON.stringify(legacy),preview=await prepareReincarnationBasis(legacy,provider);
assert(!preview.ready);assert(preview.known.skills.includes('insight'));assert(preview.known.skills.includes('religion'));
assert(preview.uncertain.skills.includes('arcana'));assert(preview.uncertain.skills.includes('perception'));
assert(preview.uncertain.languages.includes('elvish'));assert(preview.uncertain.tools.includes('alchemists-supplies'));
assert.deepEqual(preview.known.spells,['magic-missile']);assert.deepEqual(preview.removedSpells,['fire-bolt'],'a racial spell cast with wizard ability is not automatically a learned wizard spell');assert.deepEqual(preview.uncertain.spells,['shield']);
const review={confirmed:true as const,skills:['arcana'],tools:['alchemists-supplies'],languages:['draconic'],spells:['shield']};
const accepted=await prepareReincarnationBasis(legacy,provider,review);assert(accepted.ready);assert(!accepted.basis.retained.skills.includes('perception'));assert(!accepted.basis.retained.languages.includes('elvish'));assert.deepEqual(accepted.basis.retained.spells.map(spell=>spell.spellId).sort(),['magic-missile','shield']);
assert.equal(JSON.stringify(legacy),before);assert.equal(JSON.stringify(loadCharacterRecord(db,legacy.id,false)),before,'review never writes or revives the character');
await assert.rejects(()=>prepareReincarnationBasis(legacy,provider,{...review,skills:['new-skill']}),/unresolved stored skills/);
await assert.rejects(()=>prepareReincarnationBasis(legacy,provider,{...review,skills:['arcana','arcana']}),/unresolved stored skills/);
await assert.rejects(()=>prepareReincarnationBasis(legacy,provider,{...review,spells:['fire-bolt']}),/unresolved stored spells/);
const snapshot={raceId:'elf',subraceId:'high-elf',classes:[{classId:'wizard',level:3}],skillProficiencies:['arcana','perception'],abilityScoresAreFinal:false,baseAbilityScores:{str:10,dex:10,con:10,int:10,wis:10,cha:10}};
const canonical=await prepareReincarnationBasis(record(snapshot),provider);assert(canonical.known.skills.includes('perception'),'saved direct class choice proves the shared skill has a nonracial source');assert(!canonical.uncertain.skills.includes('perception'));assert.deepEqual(canonical.basis.legacyBaseScores,snapshot.baseAbilityScores);
const stale=await prepareReincarnationBasis(record({...snapshot,classes:[{classId:'sorcerer',level:3}]}),provider);assert(stale.uncertain.skills.includes('perception'));assert.equal(stale.basis.legacyBaseScores,undefined,'a stale creation snapshot is not source evidence');
const shared=record();shared.spells[0].casting_origin='class';assert((await prepareReincarnationBasis(shared,provider)).known.spells.includes('fire-bolt'),'a spell also learned by the class survives its racial grant');
const human={raceId:'human',subraceId:null},humanGroups=(await reincarnationRaceChoices(human,provider)).groups,choices=humanGroups.flatMap(group=>(group.options??[]).slice(0,group.choose_count).map(option=>({choiceId:group.id,ownerType:group.owner_type,ownerId:group.owner_id,optionType:option.option_type,optionId:option.option_id})));
const rebuilt=await deriveReincarnationBuild(accepted.basis,human,choices,provider);assert.equal(rebuilt.missing.length,0);assert.deepEqual(rebuilt.computed.abilityScores,{str:11,dex:11,con:11,int:11,wis:11,cha:11});assert(!rebuilt.computed.skillProfs.has('perception'));assert(rebuilt.computed.skillProfs.has('arcana'));assert(!rebuilt.computed.languages.includes('elvish'));
db.close();rules.close();console.log('PASS Reincarnate stored-source review: class/background proofs, ambiguous legacy selections, racial/shared spell origins, stale snapshots, input validation and no writes');
