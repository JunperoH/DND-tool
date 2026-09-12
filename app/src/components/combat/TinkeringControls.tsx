import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { cannotAct } from '../../../shared/conditions';
import { inventoryItemKey, inventoryItemLabel } from '../../../shared/inventory-identity';
import { formEquipmentMode } from '../../../shared/druid-equipment-state';
import { ownsTinkering, tinkeringObjectAccessible, tinkeringCapacity, tinkeringTools, tinkeringDescription, tinkeringReplacementIds } from '../../../shared/magical-tinkering';
import { tinkerSelectionSchema, type TinkeringProperty } from '../../../shared/tinkering-state';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatButton } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};

export function TinkeringControls({character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), objects = combat.classState.artificer.tinkering.objects;
  const {run, error} = useCombatResolution(character, busy, onAction);
  const [target, setTarget] = useState(''), [external, setExternal] = useState(''), [tool, setTool] = useState('');
  const [borrowed, setBorrowed] = useState(''), [toolType, setToolType] = useState<'thieves' | 'artisan'>('artisan');
  const [kind, setKind] = useState<TinkeringProperty['kind']>('light'), [content, setContent] = useState('');
  const [seconds, setSeconds] = useState('6'), [words, setWords] = useState('0'), [phenomenon, setPhenomenon] = useState<'odor' | 'sound'>('odor');
  const [confirmed, setConfirmed] = useState(false);
  const accessible = character.inventory.filter(item => item.quantity > 0 && tinkeringObjectAccessible(combat, inventoryItemKey(item)));
  const targets = accessible.filter(item => !objects.some(o => o.itemKey === inventoryItemKey(item)) && !combat.classState.artificer.infusions.items.some(o => o.itemKey === inventoryItemKey(item)));
  const tools = accessible.filter(item => tinkeringTools(item) && formEquipmentMode(combat.classState.druid, inventoryItemKey(item)) === 'retained'), endedIds = tinkeringReplacementIds(character, combat);
  const property = kind === 'light' ? {kind} : kind === 'message' ? {kind, content, seconds: seconds.trim() ? Number(seconds) : NaN, spoken: true} : kind === 'visual'
    ? {kind, content, textWords: words.trim() ? Number(words) : NaN, wordCountConfirmed: true} : {kind, phenomenon, content, nonverbal: true};
  const parsed = tinkerSelectionSchema.safeParse({ability: 'magical-tinkering',
    target: target === 'external' ? {kind: 'external', name: external, distinctObject: true} : {kind: 'inventory', itemKey: target},
    tools: tool === 'external' ? {kind: 'external', name: borrowed, toolType} : {kind: 'inventory', itemKey: tool},
    property, toolsInHand: true, touched: true, tiny: true, nonmagical: true, endedIds});
  const disabled = busy || !confirmed || !parsed.success || !ownsTinkering(character) || cannotAct(character, combat) || (character.current_hp ?? 0) <= 0;
  return <div data-testid="tinkering-controls" className="min-w-0 space-y-2 text-sm">
    <p>{l('以一个动作赋予微型非魔法物件一种效果；无需掷骰或消耗次数。', 'Use an action to give a Tiny nonmagical object one property; no dice or expendable uses.')}</p>
    <p data-testid="tinkering-capacity">{l('生效物件', 'Active objects')} {objects.length}/{tinkeringCapacity(character)} · {l('智力调整值，至少 1', 'Intelligence modifier, minimum 1')}</p>
    <label className="block">{l('目标物件', 'Target object')}<select data-testid="tinkering-target" className={combatInput} value={target} onChange={e => {setTarget(e.target.value); setConfirmed(false);}}><option value="">{l('选择物件', 'Choose an object')}</option>{targets.map(item => <option key={inventoryItemKey(item)} value={inventoryItemKey(item)}>{inventoryItemLabel(character.inventory, inventoryItemKey(item), zh)} ×{item.quantity}</option>)}<option value="external">{l('场景中的其他物件', 'Other object in the scene')}</option></select></label>
    {target === 'external' && <label className="block">{l('物件的唯一名称', 'Distinct object name')}<input data-testid="tinkering-external" className={combatInput} maxLength={100} value={external} onChange={e => setExternal(e.target.value)}/></label>}
    <p>{l('背包堆叠会拆出一件；场景物件请使用可辨认的不同名称。', 'Inventory stacks split off one item; give scene objects distinct, identifiable names.')}</p>
    <label className="block">{l('手持工具', 'Tools in hand')}<select data-testid="tinkering-tools" className={combatInput} value={tool} onChange={e => {setTool(e.target.value); setConfirmed(false);}}><option value="">{l('选择工具', 'Choose tools')}</option>{tools.map(item => <option key={inventoryItemKey(item)} value={inventoryItemKey(item)}>{inventoryItemLabel(character.inventory, inventoryItemKey(item), zh)}</option>)}<option value="external">{l('借用或场景工具', 'Borrowed or scene tools')}</option></select></label>
    {tool === 'external' && <div className="space-y-2"><label className="block">{l('工具类型', 'Tool type')}<select className={combatInput} value={toolType} onChange={e => setToolType(e.target.value as typeof toolType)}><option value="artisan">{l('工匠工具', 'Artisan tools')}</option><option value="thieves">{l('盗贼工具', 'Thieves tools')}</option></select></label><label className="block">{l('工具名称及来源', 'Tool name and source')}<input data-testid="tinkering-borrowed" className={combatInput} value={borrowed} maxLength={100} onChange={e => setBorrowed(e.target.value)}/></label></div>}
    <label className="block">{l('魔法效果', 'Magical property')}<select data-testid="tinkering-kind" className={combatInput} value={kind} onChange={e => {setKind(e.target.value as typeof kind); setConfirmed(false);}}><option value="light">{l('光照', 'Light')}</option><option value="message">{l('录制短消息', 'Recorded message')}</option><option value="sensory">{l('气味或非语言声音', 'Odor or nonverbal sound')}</option><option value="visual">{l('静态图像或文字', 'Static visual or text')}</option></select></label>
    {kind !== 'light' && <label className="block">{l('消息原文或效果描述', 'Message transcript or effect description')}<textarea data-testid="tinkering-content" className={combatInput} maxLength={300} value={content} onChange={e => setContent(e.target.value)}/></label>}
    {kind === 'message' && <label className="block">{l('实际说出的时长（最多 6 秒）', 'Spoken duration (up to 6 seconds)')}<input data-testid="tinkering-seconds" className={combatInput} type="number" min="0.1" max="6" step="0.1" value={seconds} onChange={e => setSeconds(e.target.value)}/></label>}
    {kind === 'sensory' && <select aria-label={l('感官效果类型', 'Sensory property type')} className={combatInput} value={phenomenon} onChange={e => setPhenomenon(e.target.value as typeof phenomenon)}><option value="odor">{l('气味', 'Odor')}</option><option value="sound">{l('非语言声音', 'Nonverbal sound')}</option></select>}
    {kind === 'visual' && <label className="block">{l('效果中文字的词数（最多 25，由玩家确认；纯图像填 0）', 'Words in the actual visual (up to 25, player-confirmed; 0 for images only)')}<input data-testid="tinkering-words" className={combatInput} type="number" min="0" max="25" value={words} onChange={e => setWords(e.target.value)}/></label>}
    {parsed.success && <p className="break-words">{tinkeringDescription(parsed.data.property, zh)}</p>}
    {endedIds.length > 0 && <p data-testid="tinkering-replacements" className="break-words">{l('将自动结束最早的效果：', 'Oldest properties that will end: ')}{objects.filter(o => endedIds.includes(o.id)).map(o => zh ? o.name : o.nameEn).join(' · ')}</p>}
    <label className="flex items-start gap-2 py-2"><input data-testid="tinkering-confirm" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/><span>{l('确认手持上述工具、触摸微型非魔法物件；消息由我实际说出，声音不含语言，视觉文字未超过 25 词，并接受上方替换。', 'I hold these tools and touch a Tiny nonmagical object. I spoke any message, sounds are nonverbal, visual text is within 25 words, and I accept the replacements above.')}</span></label>
    <button data-testid="tinkering-submit" className={`${combatButton} min-h-11`} disabled={disabled} onClick={async () => {if (parsed.success && await run(parsed.data)) {setConfirmed(false); setTarget(''); setExternal('');}}}>{l('动作：赋予魔法效果', 'Action: bestow magic')}</button>
    {error && <p role="alert">{l('未能保存；请核对物件、工具和替换预览，刷新后重试。', 'Could not save; check the object, tools and replacements, then refresh and retry.')}</p>}
  </div>;
}

export function TinkeringObjects({character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), objects = combat.classState.artificer.tinkering.objects;
  const {run, error} = useCombatResolution(character, busy, onAction);
  const [touched, setTouched] = useState<string[]>([]), [actor, setActor] = useState('');
  if (!objects.length) return null;
  const canEnd = ownsTinkering(character) && !cannotAct(character, combat) && (character.current_hp ?? 0) > 0;
  return <section data-testid="tinkering-objects" className="min-w-0 space-y-3 rounded border border-border p-3 text-sm">
    <h3 className="font-semibold">{l('魔法工艺物件', 'Magically tinkered objects')} · {objects.length}/{tinkeringCapacity(character)}</h3>
    <p>{l('效果持续至主动解除或被新物件替换；休息不清空。物理距离与效果由玩家在桌面落实。', 'Properties persist until ended or replaced; rests preserve them. Players apply physical ranges and effects at the table.')}</p>
    {objects.some(o => o.property.kind === 'message') && <label className="block">{l('轻触消息物件的生物', 'Creature tapping the message object')}<input data-testid="tinkering-actor" className={combatInput} maxLength={100} value={actor} onChange={e => setActor(e.target.value)}/></label>}
    {objects.map(o => <div data-testid="tinkering-object" key={o.id} className="min-w-0 space-y-2 border-t border-border pt-2">
      <strong className="break-words">{zh ? o.name : o.nameEn}</strong><p className="break-words">{tinkeringDescription(o.property, zh)}</p>
      {!tinkeringObjectAccessible(combat, o.itemKey) && <p>{l('物件已融合或形态装备未确认；暂不能触摸，融合期间不发挥效果。', 'Object merged or form equipment unconfirmed; it cannot be touched, and merged equipment has no effect.')}</p>}
      {(!o.itemKey || !character.inventory.some(i => inventoryItemKey(i) === o.itemKey && i.quantity > 0)) && <p>{l('物件不在当前背包，仍占用容量。', 'Outside this inventory; still occupies capacity.')}</p>}
      {o.property.kind === 'message' && <button data-testid="tinkering-tap" className={`${combatButton} min-h-11`} disabled={busy || !actor.trim() || !tinkeringObjectAccessible(combat, o.itemKey)} onClick={() => void run({ability: 'tap-tinkering', objectId: o.id, actor, tapped: true})}>{l('记录已轻触并播放消息', 'Record a tap and message playback')}</button>}
      <label className="flex items-start gap-2 py-2"><input data-testid="tinkering-touch" type="checkbox" checked={touched.includes(o.id)} onChange={e => setTouched(e.target.checked ? [...touched, o.id] : touched.filter(id => id !== o.id))}/><span>{l('我正触摸此物件，使用动作解除效果。', 'I am touching this object and using an action to end its property.')}</span></label>
      <button data-testid="tinkering-end" className={`${combatButton} min-h-11`} disabled={busy || !canEnd || !touched.includes(o.id) || !tinkeringObjectAccessible(combat, o.itemKey)} onClick={() => void run({ability: 'end-tinkering', objectId: o.id, touched: true})}>{l('动作：解除效果', 'Action: end property')}</button>
    </div>)}
    {error && <p role="alert">{l('操作未保存；请刷新后核对物件状态。', 'Action was not saved; refresh and check the object state.')}</p>}
  </section>;
}
