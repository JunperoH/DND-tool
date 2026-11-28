import { useEffect, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel } from '../../../shared/combat-character';
import { artificerAlwaysPrepared, artificerPreparedList, artificerPreparationLimit, artificerPreparationReview, artificerSpellLevel } from '../../../shared/artificer-preparation';
import { artificerFocusOptions } from '../../../shared/artificer-focus';
import { api, type SpellSummary } from '../../lib/api';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';
import { usePreparationShortcut, type PreparationShortcut } from './usePreparationShortcut';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>; shortcut?: PreparationShortcut};
export function ArtificerPreparationControls(props: Props) {
  const [catalog, setCatalog] = useState<SpellSummary[] | null>(null), [failed, setFailed] = useState(false);
  const level = classLevel(props.character, 'artificer');
  useEffect(() => {
    if (!level) return;
    let active = true;
    api.getSpells({class: 'artificer'}).then(spells => {if (active) {setCatalog(spells); setFailed(false);}}).catch(() => {if (active) setFailed(true);});
    return () => {active = false;};
  }, [level]);
  if (!level) return null;
  const state = readCombatState(props.character.combat_state_json).classState.artificer.preparation;
  const key = JSON.stringify([props.character.id, state, level, artificerPreparationLimit(props.character), artificerAlwaysPrepared(props.character), artificerFocusOptions(props.character)]);
  return <ArtificerPreparationForm key={key} {...props} catalog={catalog} failed={failed}/>;
}
function ArtificerPreparationForm({character, zh, busy, onAction, catalog, failed, shortcut}: Props & {catalog: SpellSummary[] | null; failed: boolean}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const state = readCombatState(character.combat_state_json).classState.artificer.preparation;
  const always = artificerAlwaysPrepared(character), maxLevel = artificerSpellLevel(character), limit = artificerPreparationLimit(character);
  const [picks, setPicks] = useState(() => artificerPreparedList(character).filter(id => !always.includes(id)));
  const [focus, setFocus] = useState(''), [tinkered, setTinkered] = useState(false), [search, setSearch] = useState('');
  const options = artificerFocusOptions(character).filter(o => o.kind !== 'arcane-armor'), resolution = useCombatResolution(character, busy, onAction);
  const candidates = (catalog ?? []).filter(spell => spell.level > 0 && spell.level <= maxLevel && !always.includes(spell.id));
  const invalid = picks.filter(id => !candidates.some(spell => spell.id === id));
  const minutes = candidates.filter(spell => picks.includes(spell.id)).reduce((sum, spell) => sum + spell.level, 0);
  const review = artificerPreparationReview(character), locked = busy || !state.open;
  const details = usePreparationShortcut(shortcut, !locked && candidates.some(spell => spell.id === shortcut?.spellId), setPicks, setTinkered);
  const name = (id: string) => {const spell = character.spells.find(s => s.spell_id === id) ?? catalog?.find(s => s.id === id); return (zh ? spell?.name_zh : spell?.name_en) || spell?.name_en || id;};
  return <details ref={details} data-testid="artificer-preparation" className="v3-preparation my-4 min-w-0 rounded border border-border p-3 text-sm">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold">{l('奇械师准备法术', 'Prepare artificer spells')}</summary>
    <p>{l(`选择 ${picks.length}/${limit} 个；最高 ${maxLevel} 环。上限为智力调整值＋奇械师等级的一半（向下取整，至少 1）。`, `Selected ${picks.length}/${limit}; maximum spell level ${maxLevel}. Limit: Intelligence modifier + half your artificer level, rounded down (minimum 1).`)}</p>
    <p>{state.open ? l('在初次配置或长休结束时准备法术；开始其他活动后需再次长休。可与物品注法按任意顺序完成。', 'Prepare your initial list or prepare at the end of a long rest, before other activities. Item infusion and preparation can be completed in either order.') : l('准备窗口已关闭。完成长休后可更换清单。', 'Preparation is closed. Complete a long rest to change the list.')}</p>
    {always.length > 0 && <p data-testid="artificer-always-prepared" className="my-2 break-words">{l('子职业始终准备（不占名额）：', 'Subclass spells, always prepared without counting against the limit: ')}{always.map(name).join(zh ? '、' : ', ')}</p>}
    {(review.overLimit || review.unavailable.length > 0) && <p role="status" data-testid="artificer-preparation-warning" className="my-2 rounded border border-warning-edge p-2">{l('已保存清单不符合当前等级、智力或法术来源。超出数量上限时普通准备法术暂不可施放；失去资格的法术也不可施放。请长休后调整清单。', 'The saved list no longer meets your level, Intelligence or spell-source requirements. Over-limit ordinary lists and ineligible spells cannot be cast. Revise the list after a long rest.')}</p>}
    {failed && <p role="alert">{l('法术表加载失败，请刷新后重试。', 'The spell list failed to load. Reload to retry.')}</p>}
    {!catalog && !failed && <p>{l('正在加载职业法术表…', 'Loading the class spell list…')}</p>}
    <fieldset disabled={locked || !catalog} className="min-w-0 space-y-2">
      <label className="block">{l('搜索职业法术表', 'Search class spells')}<input data-testid="artificer-prepare-search" className={combatInput} value={search} onChange={e => setSearch(e.target.value)}/></label>
      {invalid.map(id => <label key={id} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked onChange={() => {setPicks(picks.filter(p => p !== id)); setTinkered(false);}}/>{name(id)} {l('（不再可选，请取消）', '(no longer eligible; remove)')}</label>)}
      <div className="grid max-h-80 min-w-0 gap-1 overflow-y-auto sm:grid-cols-2">{candidates.filter(spell => `${spell.name_zh} ${spell.name_en}`.toLowerCase().includes(search.toLowerCase())).map(spell => <label key={spell.id} className="flex min-h-11 min-w-0 items-center gap-2"><input data-testid={`artificer-prepare-${spell.id}`} type="checkbox" checked={picks.includes(spell.id)} onChange={e => {setPicks(e.target.checked ? [...picks, spell.id] : picks.filter(id => id !== spell.id)); setTinkered(false);}}/><span className="break-words">{(zh ? spell.name_zh : spell.name_en) || spell.name_en} · {l(`${spell.level} 环`, `Level ${spell.level}`)}</span></label>)}</div>
      <label className="block">{l('用于准备的法器', 'Focus used for preparation')}<select data-testid="artificer-prepare-focus" className={combatInput} value={focus} onChange={e => {setFocus(e.target.value); setTinkered(false);}}><option value="">{l('选择熟练工具或本人注法物品', 'Choose proficient tools or your infused item')}</option>{options.map(item => <option key={item.itemKey} value={item.itemKey}>{zh ? item.name : item.nameEn}</option>)}</select></label>
      <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="artificer-prepare-confirm" type="checkbox" checked={tinkered} onChange={e => setTinkered(e.target.checked)}/><span>{l(`已手持并调整此法器至少 ${minutes} 分钟（按完整新清单累计，不额外结算休息）。`, `I held and tinkered with this focus for at least ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} for the entire new list (no additional rest).`)}</span></label>
      <button data-testid="artificer-prepare-save" className={combatPrimary} disabled={!tinkered || !options.some(o => o.itemKey === focus) || picks.length > limit || invalid.length > 0} onClick={async e => {if (e.detail > 1) return; await resolution.run({ability: 'prepare-artificer-spells', spells: picks, expectedRest: state.rests, tinkered: true, focus: {itemKey: focus, held: true}});}}>{l('保存准备清单', 'Save prepared spells')}</button>
    </fieldset>
    {state.last && <p data-testid="artificer-prepare-receipt" className="my-2 break-words">{l(`上次准备：${state.last.minutes} 分钟；法器：${state.last.focus.name}；清单：`, `Last preparation: ${state.last.minutes} ${state.last.minutes === 1 ? 'minute' : 'minutes'}; focus: ${state.last.focus.nameEn}; spells: `)}{state.last.spells.map(name).join(zh ? '、' : ', ') || l('无', 'None')}</p>}
    {resolution.error && <p role="alert">{l('未保存，请核对准备时机、法器与当前角色状态。', 'Not saved. Check preparation timing, focus and current character state.')}</p>}
  </details>;
}
