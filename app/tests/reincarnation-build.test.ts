import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import initSqlJs from 'sql.js';
import {SqlRuleDataProvider} from '../server/character-derivation.js';
import {buildCharacter} from '../src/engine/character-builder.js';
import {restoreReincarnationAbilities} from '../shared/reincarnation-abilities.js';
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
const variantBody={raceId:'human',subraceId:'variant-human'};
async function withRacialFeat(featId:string){
 let abilityIndex=0;const selected=(await picks(variantBody)).map(choice=>choice.optionType==='feat'?{...choice,optionId:featId}:choice.optionType==='ability_score'&&choice.ownerType==='subrace'?{...choice,optionId:['str','dex'][abilityIndex++]}:choice);
 const feat=await provider.getFeat(featId);
 for(const group of feat.choices??[]){const options=group.options?.length?group.options:await provider.resolveRuleChoiceOptions(group.id);selected.push(...options.slice(0,group.choose_count).map(option=>({choiceId:group.id,ownerType:group.owner_type,ownerId:group.owner_id,optionType:option.option_type,optionId:option.option_id,metadataJson:option.metadata_json,level:group.level})));}
 return selected;
}
const heavy=await deriveReincarnationBuild(basis,variantBody,await withRacialFeat('heavy-armor-master'),provider);assert.equal(heavy.featIssues[0].featId,'heavy-armor-master');
const fighterBasis={...basis,input:{...basis.input,classes:[{classId:'fighter',level:4}],levelChoices:[]},retained:{...basis.retained,spells:[]}};
assert.equal((await deriveReincarnationBuild(fighterBasis,variantBody,await withRacialFeat('heavy-armor-master'),provider)).featIssues.length,0,'new-body class armor proficiency qualifies');
assert.equal((await deriveReincarnationBuild(fighterBasis,variantBody,await withRacialFeat('spell-sniper'),provider)).featIssues[0].featId,'spell-sniper','a feat cannot qualify itself through its new cantrip');
assert.equal((await deriveReincarnationBuild(basis,variantBody,await withRacialFeat('spell-sniper'),provider)).featIssues.length,0,'existing sorcerer spellcasting qualifies');
assert.equal((await deriveReincarnationBuild({...fighterBasis,retained:{...fighterBasis.retained,spells:[{spellId:'magic-missile',isPrepared:false}]}},variantBody,await withRacialFeat('spell-sniper'),provider)).featIssues[0].featId,'spell-sniper','stored spell knowledge without an active casting source does not establish ability to cast');
const duelistBasis={...basis,input:{...basis.input,baseAbilityScores:{...basis.input.baseAbilityScores,dex:11}}},duelistChoices=await withRacialFeat('defensive-duelist');
assert.equal((await deriveReincarnationBuild(duelistBasis,variantBody,duelistChoices,provider)).featIssues[0].featId,'defensive-duelist');
assert.equal((await deriveReincarnationBuild({...duelistBasis,input:{...duelistBasis.input,baseAbilityScores:{...duelistBasis.input.baseAbilityScores,dex:12}}},variantBody,duelistChoices,provider)).featIssues.length,0,'the new racial bonus may meet the real Dexterity 13 requirement');
// Synthetic extra bonus tests the engine invariant; the printed Defensive Duelist feat grants no ability bonus.
const selfBoostProvider=new Proxy(provider,{get(target,key){if(key==='getFeat')return async(id:string)=>{const feat=await target.getFeat(id);return id==='defensive-duelist'?{...feat,ability_increase_json:'{"dex":1}'}:feat;};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
const selfBoost=await deriveReincarnationBuild(duelistBasis,variantBody,duelistChoices,selfBoostProvider);assert.equal(selfBoost.computed.abilityScores.dex,13);assert.equal(selfBoost.featIssues[0].featId,'defensive-duelist','candidate bonuses must not satisfy their own prerequisite');
const currentCaster={...fighterBasis,input:{...fighterBasis.input,classes:[{classId:'fighter',level:2},{classId:'wizard',level:2}]}};
assert.equal((await deriveReincarnationBuild(currentCaster,variantBody,await withRacialFeat('metamagic-adept'),provider)).featIssues.length,0,'a newly acquired racial feat uses current Reincarnate capabilities, not first-level character creation');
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
const oldComputed=await buildCharacter(basis.input,provider),legacy={...basis,input:{...basis.input,abilityScoresAreFinal:true,baseAbilityScores:oldComputed.abilityScores}};
const migrated=await deriveReincarnationBuild(legacy,human,humanChoices,provider);assert.deepEqual(migrated.computed.abilityScores,normal.computed.abilityScores);assert.equal(migrated.abilityRestoration!.method,'reconstructed');assert.deepEqual(migrated.abilityRestoration!.baseScores,basis.input.baseAbilityScores);
const variant=structuredClone(basis);variant.input.raceId='human';variant.input.subraceId='variant-human';variant.input.selectedFeatIds=['resilient'];
const featChoice:SelectedRuleOptionData={choiceId:'choice--subrace--variant-human--0--3',ownerType:'subrace',ownerId:'variant-human',optionType:'feat',optionId:'resilient'};
variant.input.ruleChoices=[featChoice,{choiceId:'resilient-choice',ownerType:'feat',ownerId:'resilient',optionType:'ability_score',optionId:'con'}];
const removed=await deriveReincarnationBuild(variant,human,humanChoices,provider);assert.deepEqual(removed.removedFeatIds,['resilient']);assert(!removed.input.selectedFeatIds!.includes('resilient'));assert(!removed.input.ruleChoices!.some(choice=>choice.ownerId==='resilient'));
variant.input.levelChoices=[{classId:'sorcerer',level:4,type:'feat',featId:'resilient'}];const retained=await deriveReincarnationBuild(variant,human,humanChoices,provider);assert.deepEqual(retained.removedFeatIds,[]);assert(retained.input.ruleChoices!.some(choice=>choice.ownerId==='resilient'));
for(const row of reincarnationTable){
 const oldBody={raceId:row.raceId,subraceId:row.subraceId},built=await deriveReincarnationBuild(basis,oldBody,await picks(oldBody),provider);
 const oldBasis={...basis,input:built.input},oldFinal={...oldBasis,input:{...built.input,baseAbilityScores:built.computed.abilityScores,abilityScoresAreFinal:true}};
 const original=await deriveReincarnationBuild(oldBasis,human,humanChoices,provider),recovered=await deriveReincarnationBuild(oldFinal,human,humanChoices,provider);
 assert.deepEqual(recovered.computed.abilityScores,original.computed.abilityScores,`legacy ${row.raceId}/${row.subraceId}`);assert.deepEqual(recovered.computed.maxHp,original.computed.maxHp);
}
const customized={...basis.input,racialAbilityBonuses:[{ability:'str' as const,bonus:2},{ability:'con' as const,bonus:1}]};
const halfElfBody={raceId:'half-elf',subraceId:null},halfElf=await deriveReincarnationBuild(basis,halfElfBody,await picks(halfElfBody),provider),halfElfFinal={...halfElf.input,racialAbilityBonuses:undefined,baseAbilityScores:halfElf.computed.abilityScores,abilityScoresAreFinal:true};
assert.deepEqual((await restoreReincarnationAbilities(halfElfFinal,provider)).input.baseAbilityScores,basis.input.baseAbilityScores);
await assert.rejects(()=>restoreReincarnationAbilities({...halfElfFinal,ruleChoices:[]},provider),/original racial ability choices/);
const customizedComputed=await buildCharacter(customized,provider),customizedFinal={...customized,baseAbilityScores:customizedComputed.abilityScores,abilityScoresAreFinal:true};
assert.deepEqual((await restoreReincarnationAbilities(customizedFinal,provider)).input.baseAbilityScores,basis.input.baseAbilityScores,'explicit customized origins are subtracted, not default racial bonuses');
const capped={...basis.input,baseAbilityScores:{...basis.input.baseAbilityScores,cha:19}},cappedComputed=await buildCharacter(capped,provider),cappedFinal={...capped,baseAbilityScores:cappedComputed.abilityScores,abilityScoresAreFinal:true};
await assert.rejects(()=>restoreReincarnationAbilities(cappedFinal,provider),/capped ASI/);
const confirmed=await restoreReincarnationAbilities(cappedFinal,provider,capped.baseAbilityScores);assert.equal(confirmed.evidence!.method,'confirmed-base');assert.equal(confirmed.input.baseAbilityScores.cha,19);
await assert.rejects(()=>restoreReincarnationAbilities(cappedFinal,provider,{...capped.baseAbilityScores,cha:10}),/cannot be reconstructed/);
await assert.rejects(()=>restoreReincarnationAbilities({...legacy.input,selectedFeatIds:['missing-feat-rule']},provider),/Missing feat/);
await assert.rejects(()=>restoreReincarnationAbilities({...legacy.input,baseAbilityScores:{...legacy.input.baseAbilityScores,dex:1}},provider),/original dex/);
const oldVariant={...basis.input,raceId:'human',subraceId:'variant-human',racialAbilityBonuses:[{ability:'str' as const,bonus:1},{ability:'dex' as const,bonus:1}],selectedFeatIds:['resilient'],ruleChoices:[featChoice,{choiceId:'resilient-con',ownerType:'feat',ownerId:'resilient',optionType:'ability_score',optionId:'con'}]};
const oldVariantComputed=await buildCharacter(oldVariant,provider),oldVariantFinal={...oldVariant,abilityScoresAreFinal:true,baseAbilityScores:oldVariantComputed.abilityScores};
const variantMigration=await deriveReincarnationBuild({...basis,input:oldVariantFinal},human,humanChoices,provider);assert.deepEqual(variantMigration.computed.abilityScores,normal.computed.abilityScores);assert.deepEqual(variantMigration.removedFeatIds,['resilient']);
assert.deepEqual(basis,frozen);db.close();console.log('PASS Reincarnate build: all 14 bodies and legacy inputs, racial choices, customized origins, capped-score review, missing-rule rejection, source ownership and immutable previews');
