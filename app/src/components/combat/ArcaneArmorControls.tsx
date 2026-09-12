import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { arcaneArmor, arcaneArmorOptions, arcaneArmorTools, ownsArmorerFeature } from '../../../shared/arcane-armor';
import { ARCANE_ARMOR } from '../../../shared/arcane-armor-state';
import { cannotAct } from '../../../shared/conditions';
import { inventoryItemKey, inventoryItemLabel } from '../../../shared/inventory-identity';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
export function ArcaneArmorControls(props: Props) {
  const armor = readCombatState(props.character.combat_state_json).classState.artificer.arcaneArmor;
  return <ArmorForm key={JSON.stringify([props.character.id, armor, props.character.inventory.map(i => [i.instance_id, i.is_equipped, i.quantity])])} {...props}/>;
}
function ArmorForm({character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), state = combat.classState.artificer.arcaneArmor;
  const armor = arcaneArmor(character, combat, false), worn = arcaneArmor(character, combat), suits = arcaneArmorOptions(character, combat), tools = arcaneArmorTools(character, combat);
  const [itemKey, setItemKey] = useState(''), [toolKey, setToolKey] = useState(''), [confirmed, setConfirmed] = useState(false), [voluntary, setVoluntary] = useState(false);
  const resolution = useCombatResolution(character, busy, onAction);
  const blocked = busy || !ownsArmorerFeature(character, ARCANE_ARMOR) || !combat.classState.ownTurn || cannotAct(character, combat);
  return <section data-testid="arcane-armor-controls" className="min-w-0 space-y-3 rounded border border-border p-3 text-sm">
    <p>{l('动作：手持铁匠工具，将正穿着的一套护甲转化。轻甲、中甲、重甲均可，盾牌不行；背包条目必须为单件。', 'Action: hold smith’s tools to transform a worn suit of light, medium or heavy armor. Shields do not qualify; the inventory entry must contain one suit.')}</p>
    <label className="block">{l('正穿着的护甲', 'Worn suit of armor')}<select data-testid="arcane-armor-item" className={combatInput} value={itemKey} disabled={blocked} onChange={e => {setItemKey(e.target.value); setConfirmed(false);}}><option value="">{l('选择护甲', 'Choose armor')}</option>{suits.map(item => <option key={inventoryItemKey(item)} value={inventoryItemKey(item)}>{inventoryItemLabel(character.inventory, inventoryItemKey(item), zh)}</option>)}</select></label>
    <label className="block">{l('铁匠工具', 'Smith’s tools')}<select data-testid="arcane-armor-tools" className={combatInput} value={toolKey} disabled={blocked} onChange={e => {setToolKey(e.target.value); setConfirmed(false);}}><option value="">{l('选择工具', 'Choose tools')}</option>{tools.map(item => <option key={inventoryItemKey(item)} value={inventoryItemKey(item)}>{inventoryItemLabel(character.inventory, inventoryItemKey(item), zh)}</option>)}</select></label>
    <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="arcane-armor-confirm" type="checkbox" disabled={blocked} checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/><span>{l('我正穿着此护甲，并手持这套铁匠工具，可以执行本次转化动作。', 'I wear this suit and hold these smith’s tools, and can take this action to transform it.')}</span></label>
    <button data-testid="arcane-armor-create" className={combatPrimary} disabled={blocked || !confirmed || !suits.some(i => inventoryItemKey(i) === itemKey) || !tools.some(i => inventoryItemKey(i) === toolKey) || state.current?.itemKey === itemKey} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'arcane-armor', itemKey, toolKey, toolsHeld: true, wearingArmor: true});}}>{l('动作 · 转化奥术护甲', 'Action · Create Arcane Armor')}</button>
    {state.current && <div data-testid="arcane-armor-current" className="space-y-2 rounded border border-border p-2">
      <p>{zh ? state.current.name : state.current.nameEn} · {worn ? l('已穿着，法器与免力量要求生效', 'Worn; focus and no Strength requirement active') : l('保留护甲身份，当前穿着效果未生效', 'Armor identity retained; worn benefits inactive')}</p>
      <p>{l('脱下不会解除转化；穿上另一套护甲或死亡才结束。不能被违背意愿移除，并可替代缺失肢体。身体与场景条件仍由玩家／DM核对。', 'Doffing preserves the transformation; donning another suit or dying ends it. It cannot be removed against your will and replaces missing limbs. Check physical and scene conditions with the DM.')}</p>
      <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="arcane-armor-voluntary" type="checkbox" checked={voluntary} disabled={blocked || !armor} onChange={e => setVoluntary(e.target.checked)}/><span>{l('自愿穿脱，现场条件允许我执行该动作。', 'I voluntarily don or doff the armor and the situation permits this action.')}</span></label>
      <div className="flex flex-wrap gap-2"><button data-testid="arcane-armor-wear" className={combatButton} disabled={blocked || !armor || !voluntary} onClick={e => {if (e.detail < 2 && armor) void resolution.run({ability: 'wear-arcane-armor', armorId: armor.armor.id, wear: !worn, voluntarily: true});}}>{worn ? l('动作 · 脱下', 'Action · Doff') : l('动作 · 穿上', 'Action · Don')}</button>
        <button data-testid="arcane-armor-helmet" className={combatButton} disabled={blocked || !worn || (combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus)} onClick={e => {if (e.detail < 2 && worn) void resolution.run({ability: 'arcane-armor-helmet', armorId: worn.armor.id, deployed: !worn.armor.helmet});}}>{state.current.helmet ? l('附赠动作 · 收回头盔', 'Bonus action · Retract helmet') : l('附赠动作 · 展开头盔', 'Bonus action · Deploy helmet')}</button></div>
    </div>}
    {state.history.length > 0 && <p data-testid="arcane-armor-history">{l('最近结束的护甲', 'Last ended armor')}：{zh ? state.history[0].name : state.history[0].nameEn} · {state.history[0].reason === 'death' ? l('死亡', 'Death') : state.history[0].reason === 'another-suit-donned' ? l('穿上另一套护甲', 'Another suit donned') : l('被替换或原物品不可用', 'Replaced or original item unavailable')}</p>}
    {resolution.error && <p role="alert">{l('操作未保存，请核对装备、动作与工具条件。', 'Action not saved; check equipment, actions and tools.')}</p>}
  </section>;
}
