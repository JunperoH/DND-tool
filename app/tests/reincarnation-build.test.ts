import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import initSqlJs from 'sql.js';
import {SqlRuleDataProvider} from '../server/character-derivation.js';
import {reincarnationTable} from '../shared/reincarnation.js';
import {deriveReincarnationBuild,reincarnationRaceChoices,type ReincarnationBuildBasis} from '../shared/reincarnation-build.js';
import type {ReincarnationBody} from '../shared/reincarnation-state.js';
import type {SelectedRuleOptionData} from '../src/engine/rule-interpreter.js';
const SQL=await initSqlJs(),db=new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db',import.meta.url))),provider=new SqlRuleDataProvider(db);
const basis:ReincarnationBuildBasis={input:{name:'Reincarnated sorcerer',raceId:'elf',subraceId:'high-elf',backgroundId:'acolyte',classes:[{classId:'sorcerer',subclassId:'wild-magic',level:4,hitDieRolls:[4,4,4]}],baseAbilityScores:{str:10,dex:10,con:10,int:10,wis:10,cha:10},abilityScoresAreFinal:false,levelChoices:[{classId:'sorcerer',level:4,type:'asi',abilityIncreases:{cha:2}}],skillProficiencies:['arcana','perception'],languages:['elvish'],toolProficiencies:[],spells:[{spellId:'fire-bolt',isPrepared:false}],ruleChoices:[{choiceId:'old-high-elf-cantrip',ownerType:'race_trait',ownerId:'cantrip',optionType:'spell',optionId:'fire-bolt'}]},retained:{skills:['arcana'],tools:[],languages:['draconic'],spells:[{spellId:'magic-missile',isPrepared:false}]}};
async function picks(body:ReincarnationBody){
 const {groups}=await reincarnationRaceChoices(body,provider);
 return groups.flatMap(group=>(group.options??[]).slice(0,group.choose_count).map(option=>({choiceId:group.id,ownerType:group.owner_type,ownerId:group.owner_id,optionType:option.option_type,optionId:option.option_id,metadataJson:option.metadata_json,level:group.level})));
}
const frozen=structuredClone(basis);
for(const row of reincarnationTable){
 const body={raceId:row.raceId,subraceId:row.subraceId},selected=await picks(body),result=await deriveReincarnationBuild(basis,body,selected,provider);
 assert.equal(result.missing.length,0,`${row.raceId}/${row.subraceId}: ${result.missing.map(g=>g.id).join(',')}`);
 assert.deepEqual(result.input.classes,basis.input.classes);assert.deepEqual(result.input.levelChoices,basis.input.levelChoices);assert.deepEqual(result.input.baseAbilityScores,basis.input.baseAbilityScores);
 assert.equal(result.input.ruleChoices!.some(choice=>choice.choiceId==='old-high-elf-cantrip'),false);assert(result.computed.skillProfs.has('arcana'));
 assert.deepEqual(result.input.spells,basis.retained.spells);assert(!result.input.languages!.includes('elvish'));assert.equal(result.input.raceId,row.raceId);
}
assert.deepEqual(basis,frozen,'preview never mutates source choices or abilities');
const human={raceId:'human',subraceId:null},humanChoices=await picks(human),normal=await deriveReincarnationBuild(basis,human,humanChoices,provider);
assert.deepEqual(normal.computed.abilityScores,{str:11,dex:11,con:11,int:11,wis:11,cha:13});assert.equal(normal.computed.speed,30);assert(!normal.computed.skillProfs.has('perception'),'old elf Perception is removed');
assert(!normal.computed.features.some(feature=>feature.id==='fey-ancestry'));assert(!normal.computed.grantedSpells.some(spell=>spell.id==='fire-bolt'),'old high-elf spell grant is removed');
const untrusted=humanChoices.map(choice=>({...choice,metadataJson:'{"bonus":99}',classId:'wizard',level:20})),cleaned=await deriveReincarnationBuild(basis,human,untrusted,provider);
assert.equal(cleaned.input.ruleChoices!.find(choice=>choice.choiceId===humanChoices[0].choiceId)!.metadataJson,humanChoices[0].metadataJson);assert.equal(cleaned.input.ruleChoices!.find(choice=>choice.choiceId===humanChoices[0].choiceId)!.classId,undefined);assert.equal(untrusted[0].metadataJson,'{"bonus":99}','validation does not mutate caller input');
const hill={raceId:'dwarf',subraceId:'hill-dwarf'},dwarf=await deriveReincarnationBuild(basis,hill,await picks(hill),provider);
assert.equal(dwarf.computed.abilityScores.con,12);assert.equal(dwarf.computed.abilityScores.wis,11);assert.equal(dwarf.computed.speed,25);assert.equal(dwarf.computed.maxHp-normal.computed.maxHp,8,'new Constitution and Dwarven Toughness both update each level');
const shared=structuredClone(basis);shared.retained.skills.push('perception');assert((await deriveReincarnationBuild(shared,human,humanChoices,provider)).computed.skillProfs.has('perception'),'independent class proficiency survives the same racial proficiency being removed');
const incomplete=await deriveReincarnationBuild(basis,human,[],provider);assert.equal(incomplete.missing.length,1);
await assert.rejects(()=>deriveReincarnationBuild(basis,human,[...humanChoices,...humanChoices],provider),/once/);
await assert.rejects(()=>deriveReincarnationBuild(basis,human,[{...humanChoices[0],ownerId:'half-elf'}],provider),/owned/);
await assert.rejects(()=>deriveReincarnationBuild(basis,human,[{...humanChoices[0],optionId:'invalid-language'}],provider),/owned/);
await assert.rejects(()=>deriveReincarnationBuild(basis,{raceId:'human',subraceId:'hill-dwarf'},[],provider),/does not belong/);
await assert.rejects(()=>deriveReincarnationBuild(basis,{raceId:'elf',subraceId:null},[],provider),/required subrace/);
await assert.rejects(()=>deriveReincarnationBuild({...basis,input:{...basis.input,abilityScoresAreFinal:true}},human,humanChoices,provider),/legacy/);
const variant=structuredClone(basis);variant.input.raceId='human';variant.input.subraceId='variant-human';variant.input.selectedFeatIds=['resilient'];
const featChoice:SelectedRuleOptionData={choiceId:'choice--subrace--variant-human--0--3',ownerType:'subrace',ownerId:'variant-human',optionType:'feat',optionId:'resilient'};
variant.input.ruleChoices=[featChoice,{choiceId:'resilient-choice',ownerType:'feat',ownerId:'resilient',optionType:'ability_score',optionId:'con'}];
const removed=await deriveReincarnationBuild(variant,human,humanChoices,provider);assert.deepEqual(removed.removedFeatIds,['resilient']);assert(!removed.input.selectedFeatIds!.includes('resilient'));assert(!removed.input.ruleChoices!.some(choice=>choice.ownerId==='resilient'));
variant.input.levelChoices=[{classId:'sorcerer',level:4,type:'feat',featId:'resilient'}];const retained=await deriveReincarnationBuild(variant,human,humanChoices,provider);assert.deepEqual(retained.removedFeatIds,[]);assert(retained.input.ruleChoices!.some(choice=>choice.ownerId==='resilient'));
db.close();console.log('PASS Reincarnate build: all 14 bodies, racial choices and provenance, skills, ASI, Constitution/HP, variant feat ownership, invalid choices and immutable previews');
