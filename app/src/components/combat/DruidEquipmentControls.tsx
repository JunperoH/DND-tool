import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { inventoryItemKey, inventoryItemLabel } from '../../../shared/inventory-identity';
import { druidEquipmentMode } from '../../../shared/druid-equipment';
import { originalDruidCharacter, projectDruidCharacter } from '../../../shared/druid-view';
import { cannotAct } from '../../../shared/conditions';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatFocusSpacing } from './styles';

export type EquipmentChoices = Record<string, { mode: 'merged' | 'retained' | 'dropped'; fitConfirmed: boolean }>;
type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function DruidEquipmentPicker({ character, zh, choices, onChange }: { character: CharacterRecord; zh: boolean; choices: EquipmentChoices; onChange: (choices: EquipmentChoices) => void }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json);
  const inventory = character.inventory.map((item, index) => ({ item, key: inventoryItemKey(item, index) })).filter(({ item, key }) => item.quantity > 0 && !combat.classState.druid.droppedEquipment.includes(key));
  if (!inventory.length) return null;
  return <fieldset className={`space-y-2 ${combatFocusSpacing}`} data-testid="form-equipment-picker">
    <legend className="font-semibold">{l('变形时的装备', 'Equipment when transforming')}</legend>
    <p className="text-muted-foreground">{l('装备不会随形态变大或变小。保留穿戴／使用须符合体型和身体结构，由 DM 裁定；每行数量统一处理。', 'Equipment keeps its size and shape. The DM decides whether this form can wear or use it. Each inventory stack is handled together.')}</p>
    {inventory.map(({ item, key }) => {
      const choice = choices[key] ?? { mode: 'merged' as const, fitConfirmed: false };
      return <div key={key} className="min-w-0 space-y-1 rounded border border-border p-2" data-testid={`form-equipment-choice-${key}`}>
        <label className="grid gap-1 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-center"><span className="break-words">{inventoryItemLabel(character.inventory, key, zh)} × {item.quantity}{item.is_equipped ? ` · ${l('已穿戴／持用', 'Equipped')}` : ''}</span>
          <select className={combatInput} aria-label={l('装备处理', 'Equipment handling')} value={choice.mode} onChange={e => onChange({ ...choices, [key]: { mode: e.target.value as typeof choice.mode, fitConfirmed: false } })}>
            <option value="merged">{l('融入形态', 'Merge into form')}</option><option value="retained">{l('保留穿戴／携带', 'Keep worn / carried')}</option><option value="dropped">{l('掉在原地', 'Drop to ground')}</option>
          </select></label>
        {choice.mode === 'retained' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={choice.fitConfirmed} onChange={e => onChange({ ...choices, [key]: { ...choice, fitConfirmed: e.target.checked } })} />{l('DM 已确认此形态能够穿戴或使用这件装备', 'The DM confirmed this form can wear or use this item')}</label>}
      </div>;
    })}
  </fieldset>;
}
export function DruidEquipmentRecords(props: Props) {
  const character = originalDruidCharacter(props.character), combat = readCombatState(character.combat_state_json);
  const items = character.inventory.map((item, index) => ({ item, key: inventoryItemKey(item, index) })).filter(({ item, key }) => item.quantity > 0 && (combat.classState.druid.shape || combat.classState.druid.droppedEquipment.includes(key)) && druidEquipmentMode(character, key, combat) !== 'merged');
  if (!items.length) return null;
  return <section className={`space-y-2 rounded-md border border-border bg-recess p-3 text-sm ${combatFocusSpacing}`} data-testid="form-equipment-records">
    <h3 className="font-semibold">{props.zh ? '形态装备与地面物品' : 'Form equipment and dropped items'}</h3>
    {items.map(({ item, key }) => <EquipmentRecord key={`${character.id}:${combat.classState.druid.shape?.id ?? 'body'}:${key}`} {...props} character={character} item={item} itemKey={key} />)}
  </section>;
}
function EquipmentRecord({ character, zh, busy, onAction, item, itemKey }: Props & { item: CharacterRecord['inventory'][number]; itemKey: string }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape;
  const mode = druidEquipmentMode(character, itemKey, combat), resolution = useCombatResolution(character, busy, onAction);
  const [interaction, setInteraction] = useState(false), [fit, setFit] = useState(false);
  const disabled = busy || !interaction || !combat.classState.ownTurn || cannotAct(projectDruidCharacter(character), combat) || combat.classState.druid.weaponHits.some(hit => !hit.completed);
  const recover = mode === 'dropped' || mode === 'unconfirmed';
  return <div className="space-y-1 border-t border-border pt-2" data-testid={`form-equipment-record-${itemKey}`}>
    <p className="break-words"><strong>{inventoryItemLabel(character.inventory, itemKey, zh)} × {item.quantity}</strong> · {mode === 'dropped' ? l('在地上', 'On the ground') : mode === 'unconfirmed' ? l('新获得，尚未确认形态可用', 'New item; form use not confirmed') : item.is_equipped ? l('形态已穿戴／持用', 'Equipped in this form') : l('形态可携带／使用', 'Carried / usable in this form')}</p>
    {mode === 'dropped' && <p className="text-muted-foreground">{l('恢复原形和休息不会自动拾回。取回后为未穿戴状态；护甲和盾牌需按规则穿戴。', 'Reverting or resting does not retrieve this item. Retrieved gear is unequipped; don armor and shields normally.')}</p>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={interaction} onChange={e => setInteraction(e.target.checked)} />{l('已按规则完成本次物品交互或所需动作', 'I completed the required object interaction or action')}</label>
    {recover && shape && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fit} onChange={e => setFit(e.target.checked)} />{l('DM 已确认此形态能够携带或使用它', 'The DM confirmed this form can carry or use it')}</label>}
    <button className={combatButton} disabled={disabled || (recover && !!shape && !fit)} data-testid={recover ? 'recover-form-equipment' : 'drop-form-equipment'} onClick={async () => {
      const common = { itemKey, shapeId: shape?.id ?? null, interactionConfirmed: true as const };
      const saved = await resolution.run(recover ? { ability: 'recover-form-equipment', ...common, fitConfirmed: fit } : { ability: 'drop-form-equipment', ...common });
      if (saved) { setInteraction(false); setFit(false); }
    }}>{recover ? mode === 'dropped' ? l('取回物品', 'Retrieve item') : l('确认形态可用', 'Confirm form use') : l('放在地上', 'Drop item')}</button>
    {resolution.error && <p role="alert">{l('未保存，请检查形态、装备和未结算攻击后重试。', 'Not saved. Check the form, equipment and pending attack before retrying.')}</p>}
  </div>;
}
