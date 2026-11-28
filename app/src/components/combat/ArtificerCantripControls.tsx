import { useEffect, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel } from '../../../shared/combat-character';
import { activeArtificerCantrips, artificerCantripCount, cantripLearningSummary, planArtificerCantrips, reconcileArtificerCantrips } from '../../../shared/artificer-cantrips';
import { api, type SpellSummary } from '../../lib/api';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
const catalogRules = (catalog: SpellSummary[]) => ({spell: (id: string) => catalog.find(spell => spell.id === id) ?? null,
  spellClasses: (id: string) => catalog.some(spell => spell.id === id) ? ['artificer'] : []});
export function ArtificerCantripControls(props: Props) {
  const [catalog, setCatalog] = useState<SpellSummary[] | null>(null), [failed, setFailed] = useState(false);
  const level = classLevel(props.character, 'artificer');
  useEffect(() => {
    if (!level) return;
    let active = true;
    api.getSpells({class: 'artificer', level: 0}).then(spells => {if (active) {setCatalog(spells); setFailed(false);}}).catch(() => {if (active) setFailed(true);});
    return () => {active = false;};
  }, [level]);
  if (!level) return null;
  const combat = readCombatState(props.character.combat_state_json);
  if (catalog) reconcileArtificerCantrips(props.character, combat, catalogRules(catalog));
  const state = combat.classState.artificer.cantrips;
  return <ArtificerCantripForm key={JSON.stringify([props.character.id, level, state])} {...props} character={{...props.character, combat_state_json: JSON.stringify(combat)}} catalog={catalog} failed={failed}/>;
}
function ArtificerCantripForm({character, zh, busy, onAction, catalog, failed}: Props & {catalog: SpellSummary[] | null; failed: boolean}) {
  const l = (cn: string, en: string) => zh ? cn : en, level = classLevel(character, 'artificer'), combat = readCombatState(character.combat_state_json), state = combat.classState.artificer.cantrips;
  const [picks, setPicks] = useState(() => Array.from({length: artificerCantripCount(level)}, (_, index) => state?.review?.[index] ?? state?.slots[index] ?? activeArtificerCantrips(character)[index] ?? ''));
  const [confirmed, setConfirmed] = useState(false), resolution = useCombatResolution(character, busy, onAction);
  const capacity = artificerCantripCount(level), summary = cantripLearningSummary(state, level);
  const selection = {ability: 'learn-artificer-cantrips' as const, spells: picks, expectedLevel: level, confirmed: true as const};
  let valid = false;
  if (catalog) {try {planArtificerCantrips(character, combat, selection, catalogRules(catalog)); valid = true;} catch { /* Show selection and opportunity limits in the user's language below. */ }}
  const name = (id: string) => {const spell = catalog?.find(s => s.id === id) ?? character.spells.find(s => s.spell_id === id); return (zh ? spell?.name_zh : spell?.name_en) || spell?.name_en || id;};
  const last = state?.changes[0];
  return <details data-testid="artificer-cantrips" className="my-4 min-w-0 scroll-mt-32 rounded border border-border p-3 text-sm">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold">{l('奇械师戏法学习与替换', 'Learn or replace artificer cantrips')}</summary>
    <p>{l(`选择 ${picks.filter(Boolean).length}/${capacity} 个；奇械师 1／10／14 级分别拥有 2／3／4 个。`, `Selected ${picks.filter(Boolean).length}/${capacity}; artificer levels 1/10/14 grant 2/3/4 cantrips.`)}</p>
    <p data-testid="artificer-cantrip-opportunities">{l(`未填名额 ${summary.empty}；本次可用升级替换 ${summary.replacements} 次。`, `Unfilled slots: ${summary.empty}; available level-up replacements: ${summary.replacements}.`)}</p>
    <p>{l('每个新奇械师等级可替换一个，需在继续游戏前完成。短休、长休、删除法术或重新升到旧等级不会返还机会。兼职的其他施法来源保留。', 'Each new artificer level allows one replacement before play resumes. Rest, deleting spells and regaining old levels do not refund opportunities. Other multiclass casting sources are retained.')}</p>
    {state?.review && <p role="status" data-testid="artificer-cantrip-review" className="my-2 rounded border border-warning-edge p-2">{l('旧戏法清单超额或包含非职业法术，奇械师戏法施法暂不可用。先保留符合规则的旧选择，再补齐空名额。', 'The legacy list is over capacity or contains non-class spells; artificer cantrip casting is unavailable. Retain eligible existing choices before filling empty slots.')}</p>}
    {failed && <p role="alert">{l('职业戏法表加载失败，请刷新重试。', 'Could not load class cantrips. Reload to retry.')}</p>}
    {!catalog && !failed && <p>{l('正在加载戏法表…', 'Loading cantrips…')}</p>}
    {state?.review && <p className="my-2 break-words">{l('原记录：', 'Original list: ')}{state.review.map(name).join(zh ? '、' : ', ')}</p>}
    <fieldset disabled={busy || !catalog} className="grid min-w-0 gap-2 sm:grid-cols-2">
      {picks.map((value, index) => <label key={index} className="block min-w-0">{l(`戏法名额 ${index + 1}（${index < 2 ? 1 : index === 2 ? 10 : 14} 级）`, `Cantrip slot ${index + 1} (level ${index < 2 ? 1 : index === 2 ? 10 : 14})`)}<select data-testid={`artificer-cantrip-slot-${index}`} className={combatInput} value={value} onChange={e => {setPicks(picks.map((id, i) => i === index ? e.target.value : id)); setConfirmed(false);}}><option value="">{l('选择职业戏法', 'Choose a class cantrip')}</option>{[...new Set([...(catalog ?? []).map(spell => spell.id), ...(value ? [value] : [])])].map(id => <option key={id} value={id} disabled={picks.some((picked, i) => i !== index && picked === id)}>{name(id)}{catalog && !catalog.some(spell => spell.id === id) ? l('（不属于职业表）', ' (not on class list)') : ''}</option>)}</select></label>)}
    </fieldset>
    <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="artificer-cantrip-confirm" type="checkbox" disabled={busy || !catalog} checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/><span>{l('确认完整的奇械师戏法清单，以及本次学习或升级替换。', 'Confirm the complete artificer cantrip list and this learning or level-up replacement.')}</span></label>
    <button data-testid="artificer-cantrip-save" className={combatPrimary} disabled={busy || !confirmed || !valid} onClick={async e => {if (e.detail > 1) return; await resolution.run(selection);}}>{l('保存戏法学习', 'Save cantrip learning')}</button>
    {last && <p data-testid="artificer-cantrip-receipt" className="my-2 break-words">{l(`上次 ${last.level} 级：学习 `, `Last change at level ${last.level}: learned `)}{last.learned.map(name).join(zh ? '、' : ', ') || l('无', 'none')}{l('；替换 ', '; replaced ')}{last.forgotten.map(name).join(zh ? '、' : ', ') || l('无', 'none')}{l(`；使用 ${last.usedLevels.length} 次升级替换。`, `; used ${last.usedLevels.length} level-up replacements.`)}</p>}
    {resolution.error && <p role="alert">{l('未保存，请核对等级、已知数量和剩余替换机会。', 'Not saved. Check your level, known count and remaining replacement opportunities.')}</p>}
  </details>;
}
