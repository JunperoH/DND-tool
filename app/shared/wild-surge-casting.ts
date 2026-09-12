import {surgeAreaDefinitions,surgeAreaRecord} from './surge-area-state.js';
import {startMirrorImage} from './surge-mirror-state.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellData} from '../src/engine/types.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {spellCastRecordSchema} from './spell-cast-state.js';
import {openSpellRolls} from './spell-rolls.js';
import {openSpellSaves} from './spell-saves.js';
import {endSurgeInvisibility} from './wild-surge-state.js';

/** Called only after the selected, unapplied surge result has been validated. */
export function castSurgeFireball(c:CharacterRecord,combat:CombatState,sourceId:string,id:string,spell:SpellData|null|undefined){
 if(!spell||spell.id!=='fireball'||spell.level!==3)throw new CharacterRuntimeError('The Fireball rule is unavailable');
 const properties={castingTime:spell.casting_time??'',range:spell.range??'',duration:spell.duration??'',components:spell.components??null,material:spell.material??null,concentration:!!spell.concentration};
 const nextDamage=combat.classState.sorcerer.surge?.nextDamage,nextSave=combat.classState.sorcerer.surge?.nextSave;
 const receipt=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:combat.classState.turn,spellId:spell.id,name:spell.name_zh||spell.name_en,nameEn:spell.name_en,
 surgeDamageId:nextDamage&&nextDamage.seconds>0?nextDamage.sourceId:undefined,surgeSaveId:nextSave&&nextSave.seconds>0?nextSave.sourceId:undefined,
 surgeCasting:{sourceId,center:'self'},castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:3,castLevel:3,pool:null,metamagic:null,sorceryPoints:0,
 original:properties,effective:{...properties,castingTime:'Wild Magic Surge',range:'Self (20-foot-radius sphere)',concentration:false}});
 openSpellRolls(c,combat,spell,receipt);
 if(!combat.classState.spellRolls.some(s=>s.cast.id===id))throw new CharacterRuntimeError('The surge needs an available sorcerer spell save DC');
 openSpellSaves(c,combat,spell,receipt,{targets:[{name:c.name,metamagic:false}],eligibleTargets:true,carefulSavesNow:false,targetNotCharmer:true});
 if(receipt.surgeDamageId&&nextDamage)nextDamage.seconds=0;
 if(receipt.surgeSaveId&&nextSave)nextSave.seconds=0;
 combat.classState.spellCasts=[receipt,...combat.classState.spellCasts].slice(0,20);
 endSurgeInvisibility(combat,'spell');
}

/** The selected 09–10 table result casts a fixed five-level Magic Missile. */
export function castSurgeMissiles(c:CharacterRecord,combat:CombatState,sourceId:string,id:string,spell:SpellData|null|undefined){
 if(!spell||spell.id!=='magic-missile'||spell.level!==1)throw new CharacterRuntimeError('The Magic Missile rule is unavailable');
 const properties={castingTime:spell.casting_time??'',range:spell.range??'',duration:spell.duration??'',components:spell.components??null,material:spell.material??null,concentration:!!spell.concentration};
 const nextDamage=combat.classState.sorcerer.surge?.nextDamage;
 const receipt=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:combat.classState.turn,spellId:spell.id,name:spell.name_zh||spell.name_en,nameEn:spell.name_en,
 surgeDamageId:nextDamage&&nextDamage.seconds>0?nextDamage.sourceId:undefined,surgeCasting:{sourceId,center:'chosen-targets'},castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:1,castLevel:5,pool:null,metamagic:null,sorceryPoints:0,
 original:properties,effective:{...properties,castingTime:'Wild Magic Surge',concentration:false}});
 openSpellRolls(c,combat,spell,receipt);
 if(!combat.classState.spellRolls.some(s=>s.cast.id===id))throw new CharacterRuntimeError('The surge needs a Magic Missile damage record');
 if(receipt.surgeDamageId&&nextDamage)nextDamage.seconds=0;
 combat.classState.spellCasts=[receipt,...combat.classState.spellCasts].slice(0,20);endSurgeInvisibility(combat,'spell');
}

/** 85–86 grants the ordinary three duplicates, without a slot or concentration. */
export function castSurgeMirror(combat:CombatState,sourceId:string,id:string,spell:SpellData|null|undefined){
 if(!spell||spell.id!=='mirror-image'||spell.level!==2)throw new CharacterRuntimeError('The Mirror Image rule is unavailable');
 const properties={castingTime:spell.casting_time??'',range:spell.range??'',duration:spell.duration??'',components:spell.components??null,material:spell.material??null,concentration:!!spell.concentration};
 const receipt=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:combat.classState.turn,spellId:spell.id,name:spell.name_zh||spell.name_en,nameEn:spell.name_en,surgeCasting:{sourceId,center:'self'},castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:2,castLevel:2,pool:null,metamagic:null,sorceryPoints:0,original:properties,effective:{...properties,castingTime:'Wild Magic Surge',concentration:false}});
 startMirrorImage(combat,receipt);
 combat.classState.spellCasts=[receipt,...combat.classState.spellCasts].slice(0,20);endSurgeInvisibility(combat,'spell');
}

/** Area remains at the caster's original location, not attached to later movement. */
export function castSurgeArea(c:CharacterRecord,combat:CombatState,sourceId:string,id:string,spell:SpellData|null|undefined,spellId:keyof typeof surgeAreaDefinitions,area:{location:string;casterStandingInGrease:boolean}){
 const definition=surgeAreaDefinitions[spellId];
 if(!spell||spell.id!==spellId||spell.level!==definition.level)throw new CharacterRuntimeError('The surge area spell rule is unavailable');
 // An ended area still governs repeat-save eligibility and pending Grease triggers until its target session is closed.
 const state=combat.classState.sorcerer.surge??={records:[]},records=state.areas??[],retained=records.filter(r=>(r.seconds>0&&!r.ending)||combat.classState.spellSaves.some(session=>session.cast.id===r.cast.id));
 if(retained.length>=40)throw new CharacterRuntimeError('Resolve or close existing surge areas and target records before creating another');
 const properties={castingTime:spell.casting_time??'',range:spell.range??'',duration:spell.duration??'',components:spell.components??null,material:spell.material??null,concentration:!!spell.concentration};
 const nextSave=state.nextSave,hasSave=spellId!=='fog-cloud';
 const receipt=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:combat.classState.turn,spellId,name:spell.name_zh||spell.name_en,nameEn:spell.name_en,
  surgeSaveId:hasSave&&nextSave&&nextSave.seconds>0?nextSave.sourceId:undefined,
  surgeCasting:{sourceId,center:'self'},castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:definition.level,castLevel:definition.level,pool:null,metamagic:null,sorceryPoints:0,
  original:properties,effective:{...properties,castingTime:'Wild Magic Surge',range:definition.range,duration:spellId==='fog-cloud'?'1 hour':'1 minute',concentration:false}});
 if(hasSave)openSpellSaves(c,combat,spell,receipt,{targets:spellId==='confusion'||area.casterStandingInGrease?[{name:c.name,metamagic:false}]:[],eligibleTargets:true,carefulSavesNow:false,targetNotCharmer:true},true);
 state.areas=[surgeAreaRecord.parse({greaseSelf:spellId==='grease'?{inside:area.casterStandingInGrease,events:area.casterStandingInGrease?[{id,kind:'appeared',turn:combat.classState.turn}]:[]}:undefined,cast:receipt,location:area.location,selfTargetIndex:spellId==='confusion'||(spellId==='grease'&&area.casterStandingInGrease)?0:null,seconds:definition.seconds,rules:spell.desc_zh||spell.desc_en||'',rulesEn:spell.desc_en||spell.desc_zh||''}),...retained,...records.filter(r=>!retained.includes(r))].slice(0,40);
 if(receipt.surgeSaveId&&nextSave)nextSave.seconds=0;
 combat.classState.spellCasts=[receipt,...combat.classState.spellCasts].slice(0,20);endSurgeInvisibility(combat,'spell');
}
