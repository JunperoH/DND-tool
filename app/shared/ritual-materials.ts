import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { inventoryItemKey } from './inventory-identity.js';
import { druidEquipmentMode } from './druid-equipment.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { ritualMaterialChoiceSchema,type RitualMaterialChoice } from './ritual-material-state.js';

export const RITUAL_MATERIALS:Record<string,{minimumGp:number;requirement:string;requirementEn:string}>={
 'find-familiar':{minimumGp:10,requirement:'总价值 10 gp 的木炭、焚香和草药；需在黄铜火盆中焚烧（火盆不消耗）',requirementEn:'10 gp of charcoal, incense and herbs, burned in a brass brazier (the brazier is not consumed)'},
 'illusory-script':{minimumGp:10,requirement:'至少价值 10 gp 的含铅墨水',requirementEn:'Lead-based ink worth at least 10 gp'},
 'magic-mouth':{minimumGp:10,requirement:'少量蜂巢和至少价值 10 gp 的翡翠粉末',requirementEn:'A small bit of honeycomb and jade dust worth at least 10 gp'},
 'divination':{minimumGp:25,requirement:'适合信仰的焚香与祭品，总价值至少 25 gp',requirementEn:'Incense and a sacrificial offering appropriate to your religion, together worth at least 25 gp'},
};
type Item=CharacterRecord['inventory'][number];
export type InventoryConsumption={itemKey:string;quantity:number};
const fingerprint=(item:Item)=>JSON.stringify([item.equipment_id??null,item.custom_name??null,item.notes??null,item.custom_weight??null]);
const fail=(message:string):never=>{throw new CharacterRuntimeError(message);};
function availableItem(character:CharacterRecord,combat:CombatState,key:string,quantity:number){
 const item=character.inventory.find((entry,index)=>inventoryItemKey(entry,index)===key);
 if(!item||item.quantity<quantity||druidEquipmentMode(character,key,combat)!=='retained')return fail('The selected ritual materials are missing, insufficient or unavailable');
 return item;
}
export function bindRitualMaterials(character:CharacterRecord,combat:CombatState,spellId:string,input?:RitualMaterialChoice){
 const requirement=RITUAL_MATERIALS[spellId];
 if(!requirement){if(input)fail('This ritual has no automatic consumed-material requirement');return undefined;}
 if(!input)fail('Select inventory materials and confirm they satisfy this ritual’s component and value requirements');
 const choice=ritualMaterialChoiceSchema.parse(input);
 if(new Set(choice.items.map(item=>item.itemKey)).size!==choice.items.length)fail('Choose each material stack only once');
 return {spellId,...requirement,items:choice.items.map(selected=>{const item=availableItem(character,combat,selected.itemKey,selected.quantity);return {...selected,
  name:item.custom_name||item.name_zh||item.name_en||item.equipment_id||'材料',nameEn:item.custom_name||item.name_en||item.equipment_id||'Material',fingerprint:fingerprint(item)};}),consumedBy:null,consumedAt:null};
}
/** Consuming components and committing the ritual share the caller's database transaction. */
export function consumeRitualMaterials(character:CharacterRecord,combat:CombatState,ritual:CombatState['classState']['wizardRituals'][number],requestId:string,legacyChoice?:RitualMaterialChoice):InventoryConsumption[]{
 if(!RITUAL_MATERIALS[ritual.spellId]){if(legacyChoice)fail('This ritual has no automatic consumed-material requirement');return [];}
 const material=ritual.materials??bindRitualMaterials(character,combat,ritual.spellId,legacyChoice)!;
 if(material.consumedBy)return [];
 for(const selected of material.items){const item=availableItem(character,combat,selected.itemKey,selected.quantity);if(fingerprint(item)!==selected.fingerprint)fail('The bound material stack changed; do not substitute components for an existing ritual');}
 material.consumedBy=requestId;material.consumedAt=new Date().toISOString();ritual.materials=material;
 return material.items.map(item=>({itemKey:item.itemKey,quantity:item.quantity}));
}
