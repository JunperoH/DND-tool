import {readCombatState} from '../../../shared/combat';
import {formEquipmentMode} from '../../../shared/druid-equipment-state';
import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import {psionicMaterialRequirement} from '../../../shared/psionic-sorcery';
import {inventoryItemKey,inventoryItemLabel} from '../../../shared/inventory-identity';
import {combatInput} from './styles';
export function usePsionicMaterials(character:CharacterRecord,spell:{spell_id:string;material?:string|null}|undefined,active:boolean,zh:boolean){
 const [draft,setDraft]=useState<{key:string;items:Record<string,number>;confirmed:boolean}>({key:'',items:{},confirmed:false}),key=`${spell?.spell_id??''}:${character.revision}`,requirement=active&&spell?psionicMaterialRequirement(spell):null;
 const combat=readCombatState(character.combat_state_json),available=character.inventory.filter((item,index)=>item.quantity>0&&formEquipmentMode(combat.classState.druid,inventoryItemKey(item,index))==='retained');
 const current=draft.key===key?draft:{key,items:{},confirmed:false},items=Object.entries(current.items).filter(([,quantity])=>quantity>0).map(([itemKey,quantity])=>({itemKey,quantity})),l=(a:string,b:string)=>zh?a:b;
 const blocked=!!requirement&&(!current.confirmed||!items.length||items.some(i=>!Number.isInteger(i.quantity)||!character.inventory.some((v,n)=>inventoryItemKey(v,n)===i.itemKey&&v.quantity>=i.quantity)));
 return {blocked,choice:requirement&&!blocked?{requirementsConfirmed:true as const,items}:undefined,control:active?<div className="space-y-2" data-testid="psionic-components"><p>{l('灵能术法免除言语、姿势和非消耗材料；专注与施法时间照常。','Psionic Sorcery removes verbal, somatic and non-consumed material components; concentration and casting time still apply.')}</p>{requirement&&<><p>{zh&&spell?.spell_id==='legend-lore'?'至少价值250金币的熏香，施法时消耗。':zh&&spell?.spell_id==='divination'?'符合信仰的熏香与祭品，合计至少价值25金币，施法时消耗。':requirement}</p>{available.map(item=>{const itemKey=inventoryItemKey(item,character.inventory.indexOf(item));return <label key={itemKey} className="block">{inventoryItemLabel(character.inventory,itemKey,zh)}<input data-testid="psionic-material-quantity" className={combatInput} type="number" min={0} max={item.quantity} value={current.items[itemKey]??0} onChange={e=>setDraft({...current,items:{...current.items,[itemKey]:Number(e.target.value)},confirmed:false})}/></label>;})}<label className="flex min-h-11 gap-2"><input data-testid="psionic-material-confirm" type="checkbox" checked={current.confirmed} onChange={e=>setDraft({...current,confirmed:e.target.checked})}/>{l('确认所选数量满足消耗材料及价值要求，并立即消耗。','Confirm the selected quantities satisfy the consumed material and value requirements, and consume them now.')}</label></>}</div>:null};
}
