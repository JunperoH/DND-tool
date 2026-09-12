import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {SpellData} from '../src/engine/types.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {isPsionicSpell} from './psionic-spells.js';
import {inventoryItemKey,inventoryItemLabel} from './inventory-identity.js';
import {formEquipmentMode} from './druid-equipment-state.js';
import {readCombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
export const psionicMaterials=z.object({requirementsConfirmed:z.literal(true),items:z.array(z.object({itemKey:z.string().min(1).max(160),quantity:z.number().int().positive().max(1000000)})).min(1).max(8)});
export const hasPsionicSorcery=(c:CharacterRecord,id:string)=>ownsSorcererOriginFeature(c,'aberrant-mind',6,'aberrant-mind--psionic-sorcery--lvl6')&&isPsionicSpell(c,id);
export function psionicMaterialRequirement(spell:{id?:string|number;spell_id?:string|number;material?:string|null}){
 if((spell.spell_id??spell.id)==='legend-lore')return 'incense worth at least 250 gp, which the spell consumes';
 return /\bconsum(?:e|es|ed)\b/i.test(spell.material??'')?spell.material!:null;
}
export function psionicEffectiveSpell<T extends {id?:string|number;spell_id?:string;components?:string|null;material?:string|null}>(spell:T):T{
 const material=psionicMaterialRequirement(spell);
 return {...spell,components:JSON.stringify(material?['M']:[]),material};
}
export function resolvePsionicMaterials(c:CharacterRecord,spell:SpellData,input?:z.infer<typeof psionicMaterials>){
 const requirement=psionicMaterialRequirement(spell);
 if(!requirement){if(input)throw new CharacterRuntimeError('No consumed materials are required');return [];}
 if(!input)throw new CharacterRuntimeError('Psionic Sorcery still consumes required material components');
 const choice=psionicMaterials.parse(input),combat=readCombatState(c.combat_state_json);
 if(new Set(choice.items.map(i=>i.itemKey)).size!==choice.items.length)throw new CharacterRuntimeError('Select each material stack once');
 return choice.items.map(selected=>{const item=c.inventory.find((i,n)=>inventoryItemKey(i,n)===selected.itemKey);if(!item||item.quantity<selected.quantity||formEquipmentMode(combat.classState.druid,selected.itemKey)!=='retained')throw new CharacterRuntimeError('Consumed materials unavailable');return {...selected,name:inventoryItemLabel(c.inventory,selected.itemKey,true),nameEn:inventoryItemLabel(c.inventory,selected.itemKey,false)};});
}
