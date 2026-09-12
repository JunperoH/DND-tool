import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { arcaneArmor, arcaneArmorTools, ownsArmorerFeature } from '../../../shared/arcane-armor';
import { ARMOR_MODEL } from '../../../shared/arcane-armor-state';
import { cannotAct } from '../../../shared/conditions';
import { inventoryItemKey, inventoryItemLabel } from '../../../shared/inventory-identity';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
export function ArmorModelControls(props: Props) {
  const state = readCombatState(props.character.combat_state_json).classState.artificer.arcaneArmor;
  return <ModelForm key={JSON.stringify([props.character.id, state.current, state.restId])} {...props}/>;
}
function ModelForm({character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), state = combat.classState.artificer.arcaneArmor;
  const armor = arcaneArmor(character, combat, false)?.armor, worn = arcaneArmor(character, combat);
  const tools = arcaneArmorTools(character, combat);
  const [model, setModel] = useState<'guardian' | 'infiltrator'>(armor?.model ?? 'guardian');
  const [launcher, setLauncher] = useState<'chest' | 'fist'>(armor?.launcher ?? 'chest');
  const [toolKey, setToolKey] = useState(''), [held, setHeld] = useState(false);
  const resolution = useCombatResolution(character, busy, onAction);
  const blocked = busy || !armor || !ownsArmorerFeature(character, ARMOR_MODEL) || !combat.classState.ownTurn || cannotAct(character, combat) || (!!armor.model && !state.restId);
  return <section data-testid="armor-model-controls" className="min-w-0 space-y-3 rounded border border-border p-3 text-sm">
    <p data-testid="armor-model-current">{!armor ? l('先将一套护甲转化为奥术护甲。', 'First transform a suit into Arcane Armor.') : `${l('当前型号', 'Current model')}: ${armor.model === 'guardian' ? l('守护者', 'Guardian') : armor.model === 'infiltrator' ? l('渗透者', 'Infiltrator') : l('待选择', 'Choose a model')} · ${worn ? l('已穿着', 'Worn') : l('穿戴收益未生效', 'Worn benefits inactive')}`}</p>
    <p>{l('首次定制可选择型号；以后需在完成短休或长休时手持铁匠工具换型。进行其他活动后，需再次休息。', 'Choose a model on initial customization. Later changes need smith’s tools when finishing a short or long rest; other activities close that opportunity.')}</p>
    <label className="block">{l('型号', 'Model')}<select data-testid="armor-model-choice" className={combatInput} value={model} disabled={blocked} onChange={e => setModel(e.target.value as typeof model)}><option value="guardian">{l('守护者', 'Guardian')}</option><option value="infiltrator">{l('渗透者', 'Infiltrator')}</option></select></label>
    {model === 'infiltrator' && <label className="block">{l('发射器位置', 'Launcher location')}<select data-testid="armor-launcher-location" className={combatInput} value={launcher} disabled={blocked} onChange={e => setLauncher(e.target.value as typeof launcher)}><option value="chest">{l('胸甲', 'Chest')}</option><option value="fist">{l('拳甲', 'Armored fist')}</option></select></label>}
    <label className="block">{l('铁匠工具', 'Smith’s tools')}<select data-testid="armor-model-tools" className={combatInput} value={toolKey} disabled={blocked} onChange={e => {setToolKey(e.target.value); setHeld(false);}}><option value="">{l('选择工具', 'Choose tools')}</option>{tools.map(i => <option key={inventoryItemKey(i)} value={inventoryItemKey(i)}>{inventoryItemLabel(character.inventory, inventoryItemKey(i), zh)}</option>)}</select></label>
    <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="armor-model-held" type="checkbox" checked={held} disabled={blocked} onChange={e => setHeld(e.target.checked)}/><span>{l('我手持所选铁匠工具，完成本次护甲定制。', 'I hold the selected smith’s tools to customize this armor.')}</span></label>
    <button data-testid="armor-model-save" className={combatPrimary} disabled={blocked || !held || !tools.some(i => inventoryItemKey(i) === toolKey) || (armor?.model === model && (model === 'guardian' || armor.launcher === launcher))} onClick={e => {if (e.detail < 2 && armor) void resolution.run({ability: 'armor-model', armorId: armor.id, model, launcher, toolKey, toolsHeld: true, restId: state.restId ?? undefined});}}>{l('确认护甲型号', 'Confirm armor model')}</button>
    {armor?.model === 'guardian' && <p>{l('雷霆战拳：战斗面板直接命中／伤害，1d8雷鸣；出拳的手必须为空。命中生物后，记录其攻击其他目标的劣势，持续至本人下回合开始。', 'Thunder Gauntlets: attack and damage on the board, 1d8 thunder; the attacking hand must hold nothing. A creature hit has disadvantage attacking others until your next turn starts.')}</p>}
    {armor?.model === 'infiltrator' && <p>{l('闪电发射器：90／300尺，1d6闪电；本人每回合命中生物时可追加一次1d6。动力步伐：步行速度+5尺。抑声场：敏捷（隐匿）优势，与护甲劣势抵消。', 'Lightning Launcher: 90/300 ft, 1d6 lightning; add 1d6 to a creature hit once on each of your turns. Powered Steps: +5 ft walking speed. Dampening Field: advantage on Dexterity (Stealth), cancelled by armor disadvantage.')}</p>}
    {state.thunder.filter(e => e.active).map(effect => <div key={effect.id} data-testid="armor-thunder-effect" className="rounded border border-border p-2">
      <p>{effect.target} · {l('攻击除你以外的目标时劣势；到本人下回合开始结束。', 'Disadvantage attacking targets other than you; ends at the start of your next turn.')}</p>
      <button data-testid="armor-thunder-apply" className={combatButton} disabled={busy || effect.applied} onClick={() => void resolution.run({ability: 'armor-thunder-applied', effectId: effect.id, appliedInScene: true})}>{effect.applied ? l('已在场景落实', 'Applied in scene') : l('确认已在场景落实', 'Confirm applied in scene')}</button>
    </div>)}
    {resolution.error && <p role="alert">{l('操作未保存，请核对护甲、工具和休息时机。', 'Action not saved; check armor, tools and rest timing.')}</p>}
  </section>;
}
