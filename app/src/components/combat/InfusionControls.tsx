import { attunementCapacity, requiresInfusionAttunement, WINDING_BOOTS, HELM_AWARENESS } from '../../../shared/infusion-attunement';
import { classLevel } from '../../../shared/combat-character';
import { useRef, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { infusionKinds, type InfusionKind } from '../../../shared/infusion-state';
import { InfusionDawnControls } from './MindSharpenerControls';
import { infusionMinimumLevel, infusionBaseCapacity, infusionCapacity, infusionFeatureId, infusionTargets, infusionNames, infusionReplacementIds, knownInfusions, planInfusion } from '../../../shared/artificer-infusions';
import { inventoryItemKey } from '../../../shared/inventory-identity';
import { combatButton, combatInput, combatPrimary } from './styles';

export function InfusionControls({character, zh, busy, onAction}: {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), state = combat.classState.artificer.infusions, known = knownInfusions(character);
  const available = infusionKinds.filter(kind => known.has(infusionFeatureId(kind)) && classLevel(character, 'artificer') >= infusionMinimumLevel(kind));
  const [kind, setKind] = useState<InfusionKind>(available[0] ?? 'enhanced-defense');
  const [itemKey, setItemKey] = useState(''), [confirmed, setConfirmed] = useState(false), [error, setError] = useState(false);
  const [helmetConfirmed, setHelmetConfirmed] = useState(false);
  const [bootsConfirmed, setBootsConfirmed] = useState(false), [attuneNow, setAttuneNow] = useState(false), [otherItems, setOtherItems] = useState(state.attunement.otherItems.join('\n'));
  const lock = useRef(false), retry = useRef<{key: string; id: string} | null>(null);
  const items = infusionTargets(character, combat, kind), selected = items.find(item => item.key === itemKey);
  const endedIds = infusionReplacementIds(character, combat, kind, selected);
  const choice = {ability: 'infuse-item' as const, kind, helmetConfirmed: helmetConfirmed ? true as const : undefined, bootsConfirmed: bootsConfirmed ? true as const : undefined, attuneNow: requiresInfusionAttunement(kind) && attuneNow, otherAttunedItems: otherItems.split('\n').map(s => s.trim()).filter(Boolean), itemKey: selected?.itemKey ?? '', component: selected?.component, restId: state.restId ?? '', nonmagical: true as const, touched: true as const, endedIds};
  let valid = confirmed;
  try {planInfusion(character, combat, choice);} catch {valid = false;}
  return <div className="min-w-0 space-y-3 text-sm" data-testid="infusion-controls">
    <p>{l(`注法物品 ${state.items.length}/${infusionCapacity(character)}。长休不会清除已有注法。`, `Infused items ${state.items.length}/${infusionCapacity(character)}. Long rests preserve existing infusions.`)}</p>
    {infusionCapacity(character) > infusionBaseCapacity(character) && <p data-testid="armor-infusion-capacity">{l(`护甲改造：普通物品最多 ${infusionBaseCapacity(character)} 件，另有 2 个名额仅限当前奥术护甲组件。胸甲、靴子、头盔、专属武器各占一个位置；已接入注法可用于胸甲、靴子、头盔和专属武器。`, `Armor Modifications: at most ${infusionBaseCapacity(character)} ordinary items; 2 extra slots are restricted to current Arcane Armor components. Chest, boots, helmet and special weapon are separate; supported infusions currently fit the chest, boots, helmet and weapon.`)}</p>}
    {state.items.map(binding => <div key={binding.id} className="rounded border border-border p-2" data-testid={`infusion-${binding.kind}`}>
      <strong>{zh ? infusionNames[binding.kind][0] : infusionNames[binding.kind][1]}</strong> · {zh ? binding.name : binding.nameEn}{binding.kind === 'mind-sharpener' && ` · ${binding.charges ?? 0}/4 ${l('充能', 'charges')}`}
      <p>{character.inventory.some(item => inventoryItemKey(item) === binding.itemKey && item.quantity > 0) ? l('效果绑定这件物品；卸下装备不释放注法容量。', 'Bound to this item; unequipping does not free infusion capacity.') : l('物品不在当前背包，仍占用注法容量。', 'Item is outside this inventory and still occupies infusion capacity.')}</p>
    </div>)}
    {state.deathSeconds !== null && <div><p>{l(`下一次注法消退剩余：${state.deathSeconds} 秒。`, `Time until next infusion expiry: ${state.deathSeconds} seconds.`)}</p>{state.deathSeconds > 0 && <button className={combatButton} disabled={busy} onClick={() => void onAction({type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection: {ability: 'advance-infusion-time', seconds: 86400, elapsedInGame: true}})}>{l('确认游戏内已过去 1 天', 'Confirm 1 day has elapsed in game')}</button>}</div>}
    {!state.restId && <div><p>{l('完成长休后，为接触到的非魔法物品注法；开始其他战斗活动后，本次注法时机结束。', 'Infuse nonmagical objects you touch after completing a long rest. Other combat activity closes this opportunity.')}</p><button type="button" className={combatButton} onClick={() => {const node = document.getElementById('character-rest'); const details = node?.closest('details'); if (details) details.open = true; node?.scrollIntoView({block: 'center'});}}>{l('前往休息与生命骰', 'Open Rest & Hit Dice')}</button></div>}
    <p className="text-muted-foreground">{l('可结算增强防御、增强武器、回力武器、思维砥石、折返之靴和警觉头盔；其他注法及跨角色转移暂不支持。已知注法请在角色编辑中选择。', 'Automatic effects are available for Enhanced Defense, Enhanced Weapon, Returning Weapon, Mind Sharpener, Boots of the Winding Path and Helm of Awareness. Other infusions and transfers between characters are not yet supported. Choose known infusions in the character editor.')}</p>
    <InfusionDawnControls key={`${character.id}:${state.dawn}`} character={character} zh={zh} busy={busy} onAction={onAction}/>
    {available.length ? <>
      <label className="block">{l('已知注法', 'Known infusion')}<select aria-label={l('已知注法', 'Known infusion')} className={combatInput} value={kind} disabled={busy} onChange={e => {setKind(e.target.value as InfusionKind); setItemKey(''); setConfirmed(false); setBootsConfirmed(false); setHelmetConfirmed(false); setAttuneNow(false);}}>{available.map(kind => <option key={kind} value={kind}>{zh ? infusionNames[kind][0] : infusionNames[kind][1]}</option>)}</select></label>
      <label className="block">{l('目标物品', 'Target item')}<select aria-label={l('目标物品', 'Target item')} className={combatInput} value={itemKey} disabled={busy} onChange={e => {setItemKey(e.target.value); setConfirmed(false);}}><option value="">{l('选择背包中的具体物品', 'Choose a specific inventory item')}</option>{items.map(item => <option key={item.key} value={item.key}>{zh ? item.name : item.nameEn} · ×{item.item.quantity}</option>)}</select></label>
      {kind === WINDING_BOOTS && <label className="flex min-h-11 items-center gap-2"><input data-testid="infusion-boots-confirm" type="checkbox" checked={bootsConfirmed} disabled={busy} onChange={e => setBootsConfirmed(e.target.checked)}/>{l('所选物品是一双靴子；也可使用奥术护甲的靴子组件。', 'The selected object is a pair of boots, or the boots component of Arcane Armor.')}</label>}
      {kind === HELM_AWARENESS && <label className="flex min-h-11 items-center gap-2"><input data-testid="infusion-helmet-confirm" type="checkbox" checked={helmetConfirmed} disabled={busy} onChange={e => setHelmetConfirmed(e.target.checked)}/>{l('所选物品是头盔；也可使用奥术护甲的头盔组件。', 'The selected object is a helmet, or the helmet component of Arcane Armor.')}</label>}
      {requiresInfusionAttunement(kind) && <div className="space-y-2" data-testid="infusion-attune-now">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={attuneNow} disabled={busy} onChange={e => setAttuneNow(e.target.checked)}/>{l('注法完成时立即调谐给自己', 'Attune to this item immediately when infusing it')}</label>
        <p>{l(`调谐上限 ${attunementCapacity(character)} 件；未立即调谐的物品需在之后完成一次专注于该物品的短休，才能使用其效果。`, `Attunement limit: ${attunementCapacity(character)} items. Without immediate attunement, complete a later short rest focused on the item before using its effects.`)}</p>
        {attuneNow && <label className="block">{l('其他已经调谐的物品（不含本页注法，每行一件）', 'Other already-attuned items (excluding tracked infusions, one per line)')}<textarea data-testid="infusion-other-attuned" className={combatInput} value={otherItems} disabled={busy} onChange={e => setOtherItems(e.target.value)}/></label>}
      </div>}
      {selected && selected.item.quantity > 1 && <p>{l('本次从堆叠中拆出 1 件物品进行注法；其余物品保持普通物品。', 'One item will be split from this stack and infused; the remaining items stay mundane.')}</p>}
      {selected && state.restId && endedIds.length > 0 && <p data-testid="infusion-replacement">{l('本次将结束：', 'This will end: ')}{state.items.filter(item => endedIds.includes(item.id)).map(item => zh ? item.name : item.nameEn).join('、')}</p>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/><span>{l('我在本次长休结束时触摸此非魔法物品，并确认上述替换。', 'I touch this nonmagical object at the end of this long rest and confirm the replacements above.')}</span></label>
      <button className={combatPrimary} disabled={busy || !valid} onClick={async event => {
        if (lock.current || event.detail > 1 || !valid) return;
        lock.current = true; setError(false);
        const key = JSON.stringify([character.id, character.revision, choice]);
        if (retry.current?.key !== key) retry.current = {key, id: crypto.randomUUID()};
        try {if (await onAction({type: 'resolveClassAction', requestId: retry.current.id, expectedRevision: character.revision!, selection: choice})) {retry.current = null; setItemKey(''); setConfirmed(false);} else setError(true);} finally {lock.current = false;}
      }}>{l('为此物品注法', 'Infuse this item')}</button>
    </> : <p>{l('尚未选择本批已接入的注法。', 'No supported infusion has been learned yet.')}</p>}
    {error && <p role="alert">{l('未收到成功确认；可重试原操作。', 'No success confirmation received; retry the same operation.')}</p>}
  </div>;
}
