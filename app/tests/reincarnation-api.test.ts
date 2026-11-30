import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(path, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const state=(c:{combat_state_json:string})=>readCombatState(c.combat_state_json).classState.sorcerer.surge!.reincarnation!;
async function post(id:number,path:string,body:unknown,status=200){const r=await req(`/characters/${id}${path}`,'POST',body);await assertHttpStatus(r, status);return r.json();}
async function act(id:number,selection:unknown){const c=await read(id);return post(id,'/actions',{type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:c.revision,selection});}
async function fixture(repeat='once',roll=91,extra={}){
 const r=await req('/characters','POST',{name:'Reincarnate transaction',race_id:'elf',subrace_id:'high-elf',background_id:'acolyte',class_id:'sorcerer',subclass_id:'wild-magic',level:3,max_hp:25,current_hp:20,ability_scores_json:JSON.stringify({str:10,dex:12,con:10,int:11,wis:10,cha:16}),skill_prof_json:'["arcana","perception","insight","religion"]',language_json:'["common","elvish"]',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3}],_features:[{feature_id:'fey-ancestry',name:'Fey Ancestry',source_type:'race'},...['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id,source_type:'class'}))],_spells:[{spell_id:'misty-step',casting_origin:'class',spellcasting_source:'sorcerer'},{spell_id:'fire-bolt',casting_origin:'feature',spellcasting_source:'wizard',grant_owner_type:'race_trait',grant_owner_id:'cantrip'}],_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],...extra});
 await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});
 let c=await read(id);await act(id,{ability:'wild-magic-surge',castId:readCombatState(c.combat_state_json).classState.sorcerer.surge!.window!.castId,reason:'check',dmRequires:true,roll:1});
 c=await read(id);const source=readCombatState(c.combat_state_json).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});await act(id,{ability:'wild-surge-effect',id:source,reincarnation:{repeat}});
 assert.equal(state(await read(id)).windows[0].seconds,60);return id;
}
async function soul(id:number,choice:unknown,status=200){const c=await read(id);return post(id,'/reincarnation',{type:'soul',requestId:crypto.randomUUID(),expectedRevision:c.revision,eventId:state(c).events[0].id,choice},status);}
try{
 const id=await fixture('within-minute',91,{computed_snapshot_json:'{"pactSlots":2,"pactLevel":3}',pact_slots_used:1});const before=await read(id);
 await post(id,'/actions',{type:'takeDamage',amount:20});assert.equal(state(await read(id)).events.length,0,'zero HP is not death');
 await post(id,'/actions',{type:'recordDeathSave',outcome:'failure'});await post(id,'/actions',{type:'recordDeathSave',outcome:'failure'});await post(id,'/actions',{type:'recordDeathSave',outcome:'failure'});
 let dead=await read(id);assert.equal(dead.life_status,'dead');assert.equal(state(dead).events[0].status,'pending-soul');assert.equal(state(dead).windows[0].triggered,1);
 await post(id,'/actions',{type:'heal',amount:10},400);await post(id,'/actions',{type:'longRest'},400);
 await post(id,'/classes',{class_id:'fighter',level:1},400);await post(id,'/spells',{spell_id:'shield'},400);
 assert.equal((await req(`/characters/${id}`,'PUT',{current_hp:10})).status,400);assert.equal((await read(id)).current_hp,0);
 await soul(id,{returns:true,soulFree:true,willing:true,body:{kind:'roll',roll:80}},400);
 await soul(id,{returns:true,humanoid:true,soulFree:true,willing:true,body:{kind:'dm',body:{raceId:'missing-body',subraceId:null},ruling:'DM choice'}},400);
 await soul(id,{returns:true,humanoid:true,soulFree:true,willing:true,body:{kind:'dm',body:{raceId:'dwarf',subraceId:'high-elf'},ruling:'DM choice'}},400);
 await soul(id,{returns:true,humanoid:true,soulFree:true,willing:true,body:{kind:'roll',roll:80}});
 await soul(id,{returns:true,humanoid:true,soulFree:true,willing:true,body:{kind:'roll',roll:1}},400);
 dead=await read(id);const eventId=state(dead).events[0].id;
 const sources=await(await req(`/characters/${id}/reincarnation/sources`)).json();assert(sources.uncertain.skills.includes('arcana'));assert(sources.removedSpells.includes('fire-bolt'));
 const review={confirmed:true,skills:['arcana'],tools:[],languages:[],spells:[]};
 let preview=await post(id,'/reincarnation/preview',{eventId,review});assert(!preview.ready);assert.equal((await read(id)).revision,dead.revision,'preview is read-only');
 const choices=preview.missing.flatMap((g:{id:string;owner_type:string;owner_id:string;choose_count:number;options:Array<{option_type:string;option_id:string}>})=>g.options.filter(o=>o.option_id!=='common').slice(0,g.choose_count).map(o=>({choiceId:g.id,ownerType:g.owner_type,ownerId:g.owner_id,optionType:o.option_type,optionId:o.option_id})));
 preview=await post(id,'/reincarnation/preview',{eventId,review,choices});assert(preview.ready);assert.equal(preview.maxHp,25,'saved nonracial HP adjustment survives');
 const command={type:'finish',requestId:crypto.randomUUID(),expectedRevision:dead.revision,eventId,review,choices,hitPoints:7,hpRuling:'DM: return with 7 HP'};
 await post(id,'/reincarnation',{...command,requestId:crypto.randomUUID(),choices:[]},400);
 await post(id,'/reincarnation',{...command,requestId:crypto.randomUUID(),review:undefined},400);
 await post(id,'/reincarnation',{...command,requestId:crypto.randomUUID(),hitPoints:99},400);assert.equal((await read(id)).race_id,'elf');assert.equal((await read(id)).revision,dead.revision);
 await post(id,'/reincarnation',{...command,expectedRevision:dead.revision-1},409);
 const alive=await post(id,'/reincarnation',command);assert.equal(alive.race_id,'human');assert.equal(alive.subrace_id,null);assert.equal(alive.current_hp,7);assert.equal(alive.max_hp,25);assert.equal(alive.life_status,'alive');assert(!alive.features.some((f:{feature_id:string})=>f.feature_id==='fey-ancestry'));assert.equal(alive.death_save_failures,0);assert.equal(alive.death_save_successes,0);
 assert.equal(alive.spell_slots_used_json,before.spell_slots_used_json);assert.equal(alive.feature_resources_json,before.feature_resources_json);assert.equal(alive.pact_slots_used,1);assert.equal(JSON.parse(alive.computed_snapshot_json).pactSlots,2);assert.equal(JSON.parse(alive.computed_snapshot_json).pactLevel,3);assert.equal(alive.inventory[0].id,before.inventory[0].id);assert(!alive.spells.some((s:{spell_id:string})=>s.spell_id==='fire-bolt'));assert(alive.spells.some((s:{spell_id:string})=>s.spell_id==='misty-step'));
 assert.deepEqual(JSON.parse(alive.ability_scores_json),{str:11,dex:11,con:11,int:11,wis:11,cha:17});assert(!JSON.parse(alive.skill_prof_json).includes('perception'));assert.equal(state(alive).events[0].status,'revived');
 const replay=await post(id,'/reincarnation',command);assert.equal(replay.revision,alive.revision);assert.equal(replay.current_hp,7);
 await post(id,'/actions',{type:'takeDamage',amount:100});assert.equal(state(await read(id)).events.length,2);await soul(id,{returns:false,reason:'unwilling'});assert.equal((await read(id)).life_status,'dead');
 for(const seconds of [59,60]){const exp=await fixture('once',92);await act(exp,{ability:'wild-surge-time',seconds,elapsedInGame:true});await post(exp,'/actions',{type:'takeDamage',amount:100});assert.equal(state(await read(exp)).events.length,seconds===59?1:0);if(seconds===59){await soul(exp,{returns:false,reason:'not-humanoid'});assert.equal(state(await read(exp)).events[0].status,'failed');}}
 const edited=await fixture();assert.equal((await req(`/characters/${edited}`,'PUT',{current_hp:0,life_status:'dead',death_save_failures:3})).status,200);assert.equal(state(await read(edited)).events[0].status,'pending-soul');
 const sheep=await fixture();await act(sheep,{ability:'next-turn'});await act(sheep,{ability:'start-own-turn'});await act(sheep,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});
 let c=await read(sheep);await act(sheep,{ability:'wild-magic-surge',castId:readCombatState(c.combat_state_json).classState.sorcerer.surge!.window!.castId,reason:'check',dmRequires:true,roll:1});c=await read(sheep);
 const surgeId=readCombatState(c.combat_state_json).classState.sorcerer.surge!.records[0].id;
 await act(sheep,{ability:'wild-surge-roll',id:surgeId,rolls:[77]});await act(sheep,{ability:'wild-surge-effect',id:surgeId,polymorph:{componentsAvailable:true,shapechanger:false,rolls:[1]}});
 const poly=readCombatState((await read(sheep)).combat_state_json).classState.sorcerer.surge!.polymorphs![0];await act(sheep,{ability:'wild-surge-polymorph-resolve',castId:poly.cast.id,rollId:poly.save!.id});
 c=await read(sheep);const lethal={type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:c.revision,selection:{ability:'receive-damage',amount:100}};
 await post(sheep,'/actions',lethal);c=await read(sheep);assert.equal(c.life_status,'dead');assert.equal(readCombatState(c.combat_state_json).classState.polymorph,undefined);assert.equal(state(c).events[0].status,'pending-soul');assert.equal(state(c).events[0].originalBody.raceId,'elf');
 await post(sheep,'/actions',lethal);assert.equal((await read(sheep)).revision,c.revision,'lethal command replay preserves pending immediate return');
 const exported=await(await req(`/characters/${edited}/export`)).json(),imported=await(await req('/characters/import','POST',exported)).json();ids.push(imported.id);assert.equal(state(imported).events[0].status,'pending-soul');await soul(imported.id,{returns:false,reason:'soul-not-free'});assert.equal(state(await read(edited)).events[0].status,'pending-soul','imported outcome does not mutate original');
 const featId=await fixture();await post(featId,'/actions',{type:'takeDamage',amount:100});await soul(featId,{returns:true,humanoid:true,soulFree:true,willing:true,body:{kind:'dm',body:{raceId:'human',subraceId:'variant-human'},ruling:'DM variant human'}});
 const featDead=await read(featId),featEvent=state(featDead).events[0].id,featPreview=await post(featId,'/reincarnation/preview',{eventId:featEvent,review});
 const featChoices=featPreview.groups.flatMap((g:{id:string;owner_type:string;owner_id:string;choose_count:number;options:Array<{option_type:string;option_id:string}>})=>g.options.filter(o=>o.option_type!=='feat'||o.option_id==='heavy-armor-master').slice(0,g.choose_count).map(o=>({choiceId:g.id,ownerType:g.owner_type,ownerId:g.owner_id,optionType:o.option_type,optionId:o.option_id})));
 const failedFeat=await post(featId,'/reincarnation/preview',{eventId:featEvent,review,choices:featChoices});assert.equal(failedFeat.missing.length,0);assert.equal(failedFeat.ready,false);assert.equal(failedFeat.featIssues[0].featId,'heavy-armor-master');
 await post(featId,'/reincarnation',{type:'finish',eventId:featEvent,review,choices:featChoices,hitPoints:7,hpRuling:'DM 7 HP',expectedRevision:featDead.revision,requestId:crypto.randomUUID(),ready:true},400);assert.equal((await read(featId)).revision,featDead.revision);assert.equal((await read(featId)).race_id,'elf');
 const validFeatChoices=featChoices.map((choice:{optionType:string;optionId:string})=>choice.optionType==='feat'?{...choice,optionId:'alert'}:choice);
 assert((await post(featId,'/reincarnation/preview',{eventId:featEvent,review,choices:validFeatChoices})).ready);
 const withFeat=await post(featId,'/reincarnation',{type:'finish',eventId:featEvent,review,choices:validFeatChoices,hitPoints:7,hpRuling:'DM 7 HP',expectedRevision:featDead.revision,requestId:crypto.randomUUID()});assert(withFeat.features.some((feature:{feature_id:string})=>feature.feature_id==='alert'));
 const sharedId=await fixture('once',91,{_spells:[{spell_id:'misty-step',casting_origin:'class',spellcasting_source:'sorcerer'},{spell_id:'fire-bolt',casting_origin:'class',spellcasting_source:'wizard',grant_owner_type:'race_trait',grant_owner_id:'cantrip',is_prepared:1,is_always_prepared:1}]});
 await post(sharedId,'/actions',{type:'takeDamage',amount:100});await soul(sharedId,{returns:true,humanoid:true,soulFree:true,willing:true,body:{kind:'roll',roll:80}});
 const sharedDead=await read(sharedId),sharedEvent=state(sharedDead).events[0].id;
 const sharedSources=await(await req(`/characters/${sharedId}/reincarnation/sources`)).json();assert.deepEqual(sharedSources.sharedSpells,[{spellId:'fire-bolt',classIds:['sorcerer'],level:0}]);
 assert(!(await post(sharedId,'/reincarnation/preview',{eventId:sharedEvent,review,choices})).ready);
 const sharedCommand={type:'finish',requestId:crypto.randomUUID(),expectedRevision:sharedDead.revision,eventId:sharedEvent,review,choices,hitPoints:7,hpRuling:'DM 7 HP'};
 await post(sharedId,'/reincarnation',sharedCommand,400);assert.equal((await read(sharedId)).revision,sharedDead.revision);
 await post(sharedId,'/reincarnation/preview',{eventId:sharedEvent,review:{...review,sharedSpells:[{spellId:'fire-bolt',classId:'wizard',prepared:false}]},choices},400);
 const sharedReview={...review,sharedSpells:[{spellId:'fire-bolt',classId:'sorcerer',prepared:false}]};
 assert((await post(sharedId,'/reincarnation/preview',{eventId:sharedEvent,review:sharedReview,choices})).ready);
 const sharedAlive=await post(sharedId,'/reincarnation',{...sharedCommand,review:sharedReview});const sharedSpell=sharedAlive.spells.find((spell:{spell_id:string})=>spell.spell_id==='fire-bolt');
 assert.equal(sharedSpell.casting_origin,'class');assert.equal(sharedSpell.spellcasting_source,'sorcerer');assert.equal(sharedSpell.grant_owner_type,null);assert.equal(sharedSpell.grant_owner_id,null);assert.equal(sharedSpell.is_always_prepared,0);assert.equal(sharedSpell.is_prepared,0);
 assert.deepEqual(JSON.parse(sharedAlive.input_json).reincarnation.sourceReview.sharedSpells,sharedReview.sharedSpells);
 const sharedReplay=await post(sharedId,'/reincarnation',{...sharedCommand,review:sharedReview});assert.equal(sharedReplay.revision,sharedAlive.revision);
 await act(sharedId,{ability:'next-turn'});await act(sharedId,{ability:'start-own-turn'});await act(sharedId,{ability:'cast-spell',spellId:'fire-bolt'});
 console.log('PASS Reincarnate API: actual surge/death, frozen soul/body, source review, atomic ancestry/HP, resources, rollback, replay, expiry, edits and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
