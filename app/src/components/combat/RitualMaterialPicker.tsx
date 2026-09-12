import type { CharacterRecord } from '../../../shared/character-document';
import { inventoryItemKey,inventoryItemLabel } from '../../../shared/inventory-identity';
import { RITUAL_MATERIALS } from '../../../shared/ritual-materials';
import type { MaterialDraft } from '../../lib/ritual-material-draft';
import { combatButton,combatInput } from './styles';

export function RitualMaterialPicker({character,spellId,draft,onChange,zh,busy}:{character:CharacterRecord;spellId:string;draft:MaterialDraft;onChange:(draft:MaterialDraft)=>void;zh:boolean;busy:boolean}){
 const requirement=RITUAL_MATERIALS[spellId],l=(cn:string,en:string)=>zh?cn:en;
 if(!requirement)return null;
 return <fieldset disabled={busy} data-testid="ritual-material-picker" className="min-w-0 space-y-2 rounded border border-border p-2">
  <p className="font-semibold">{l('消耗材料','Consumed components')}</p><p>{zh?requirement.requirement:requirement.requirementEn}</p>
  <p>{l('选择实际材料，可组合多个物品堆。完成时自动扣除数量，不从金币余额代付。','Select actual materials, combining stacks if needed. Completion deducts quantities from inventory, not your coin balance.')}</p>
  {draft.items.map((item,index)=><div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem_auto] gap-1">
   <select aria-label={l(`材料 ${index+1}`,`Material ${index+1}`)} data-testid={`ritual-material-item-${index}`} className={combatInput} value={item.itemKey} onChange={event=>onChange({confirmed:false,items:draft.items.map((value,i)=>i===index?{...value,itemKey:event.target.value}:value)})}><option value="">{l('选择材料','Choose material')}</option>{character.inventory.map((entry,i)=><option key={inventoryItemKey(entry,i)} value={inventoryItemKey(entry,i)}>{inventoryItemLabel(character.inventory,inventoryItemKey(entry,i),zh)} × {entry.quantity}</option>)}</select>
   <input aria-label={l(`材料数量 ${index+1}`,`Material quantity ${index+1}`)} data-testid={`ritual-material-quantity-${index}`} type="number" min="1" max="1000000" className={combatInput} value={item.quantity} onChange={event=>onChange({confirmed:false,items:draft.items.map((value,i)=>i===index?{...value,quantity:event.target.value}:value)})}/>
   <button type="button" className={combatButton} aria-label={l(`移除材料 ${index+1}`,`Remove material ${index+1}`)} disabled={draft.items.length===1} onClick={()=>onChange({confirmed:false,items:draft.items.filter((_,i)=>i!==index)})}>×</button>
  </div>)}
  <button type="button" data-testid="ritual-material-add" className={combatButton} disabled={draft.items.length>=8} onClick={()=>onChange({confirmed:false,items:[...draft.items,{itemKey:'',quantity:'1'}]})}>{l('添加材料堆','Add material stack')}</button>
  <label className="flex min-h-11 items-center gap-2"><input data-testid="ritual-material-confirm" type="checkbox" checked={draft.confirmed} onChange={event=>onChange({...draft,confirmed:event.target.checked})}/>{l('所选数量合计满足上述成分与价值要求；未选择可重复使用的器具','These quantities satisfy the component and value requirements above; reusable implements are not selected')}</label>
 </fieldset>;
}
