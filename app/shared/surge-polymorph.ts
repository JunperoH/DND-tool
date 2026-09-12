import type {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellData,EquipmentData} from '../src/engine/types.js';
import type {WildShapeForm} from './wild-shape-forms.js';
import {CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
import {polymorphChoice,surgePolymorphRecord} from './surge-polymorph-state.js';
import {spellCastRecordSchema} from './spell-cast-state.js';
import {spellCastingSaveDC} from './spell-save-rules.js';
import {ownSaveRoll} from './saving-throws.js';
import {cannotAct} from './conditions.js';
import {isRaging} from './combat-character.js';
import {armorEffects} from './armor-rules.js';
import {wildShapeSpellIssue} from './druid-spells.js';
import {endSurgeInvisibility,surgeBlocksVerbal} from './wild-surge-state.js';
export function castSurgePolymorph(c:CharacterRecord,combat:CombatState,input:z.input<typeof polymorphChoice>,sourceId:string,id:string,runtime:CharacterRuntimeState,die:(n:number)=>number,rules?:{spell:(id:string)=>SpellData|null;form?:(id:string)=>WildShapeForm|null;equipment?:(id:string)=>EquipmentData|null}){
 const s=polymorphChoice.parse(input),spell=rules?.spell('polymorph'),goat=rules?.form?.('goat');
 if(!spell||spell.level!==4||!goat)throw new CharacterRuntimeError('The 2014 Polymorph and sheep base rules are unavailable');
 if(runtime.polymorph||combat.classState.polymorph)throw new CharacterRuntimeError('Polymorph prevents spellcasting in the current sheep form');
 if(cannotAct(c,combat)||isRaging(c,combat)||armorEffects(c,rules?.equipment).untrained.length||surgeBlocksVerbal(combat,spell))throw new CharacterRuntimeError('Current conditions or untrained armor prevent this spellcasting');
 const shapeIssue=wildShapeSpellIssue(c,spell,'sorcerer');if(shapeIssue)throw new CharacterRuntimeError(shapeIssue);
 const dc=spellCastingSaveDC(c,'sorcerer')?.dc;if(dc===undefined)throw new CharacterRuntimeError('The sorcerer spell save DC is unavailable');
 const state=combat.classState.sorcerer.surge??={records:[]};
 const nextSave=state.nextSave,surgeSaveId=nextSave&&nextSave.seconds>0?nextSave.sourceId:undefined;
 const properties={castingTime:spell.casting_time??'',range:spell.range??'',duration:spell.duration??'',components:spell.components??null,material:spell.material??null,concentration:!!spell.concentration};
 const cast=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:combat.classState.turn,spellId:'polymorph',name:spell.name_zh||spell.name_en,nameEn:spell.name_en,surgeSaveId,surgeCasting:{sourceId,center:'self'},castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:4,castLevel:4,pool:null,metamagic:null,sorceryPoints:0,original:properties,effective:{...properties,castingTime:'Wild Magic Surge',range:'Self',duration:'1 hour',concentration:false}});
 const immune=s.shapechanger?'shapechanger':runtime.currentHp<=0?'zero-hp':null;
 if(immune&&s.rolls)throw new CharacterRuntimeError('An immune target does not roll a Polymorph save');
 const roll=immune?null:ownSaveRoll(c,combat,'wis',{saveMode:s.saveMode,rolls:s.rolls,additionalDisadvantage:!!surgeSaveId},id,die,'浪涌变形术感知豁免','Surge Polymorph Wisdom save');
 const outcome=immune??'pending-save';
 if(roll){roll.geniusSaveWindow={save:'wis',dc,open:true};roll.polymorphSaveId=id;}
 state.polymorphs=[surgePolymorphRecord.parse({cast,componentsAvailable:s.componentsAvailable,dc,outcome,save:roll?{id:roll.id,mode:roll.mode,dice:roll.rows[0].dice,bonus:roll.rows[0].bonus,total:roll.total}:null}),...(state.polymorphs??[])].slice(0,40);
 if(roll)combat.history=[roll,...combat.history].slice(0,20);
 if(surgeSaveId&&nextSave)nextSave.seconds=0;
 combat.classState.spellCasts=[cast,...combat.classState.spellCasts].slice(0,20);endSurgeInvisibility(combat,'spell');
 return {runtime,summary:`浪涌变形术：感知豁免DC ${dc}${roll?`，结果${roll.total}`:''}；${outcome==='pending-save'?'等待豁免调整与确认，尚未变形':'目标免疫，未变形'}`,summaryEn:`Surge Polymorph: Wisdom DC ${dc}${roll?`, total ${roll.total}`:''}; ${outcome==='pending-save'?'awaiting save adjustments and confirmation; no transformation yet':'immune target; no transformation'}`};
}
