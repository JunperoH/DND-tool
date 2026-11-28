import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import { readCombatState } from '../../../shared/combat';
import { tempHpCastChoiceSchema, type SpellTempHp } from '../../../shared/temp-hp-state';
import { useCombatResolution } from './useCombatResolution';
import type { useSpellTempHpCast } from './useSpellTempHpCast';
import { combatButton, combatInput, combatPrimary } from './styles';

const enhancements = {
  bear: ['熊之坚韧', 'Bear’s Endurance'], bull: ['牛之力量', 'Bull’s Strength'], cat: ['猫之轻灵', 'Cat’s Grace'],
  eagle: ['鹰之威仪', 'Eagle’s Splendor'], fox: ['狐之狡黠', 'Fox’s Cunning'], owl: ['枭之睿智', 'Owl’s Wisdom'],
} as const;

export function SpellTempHpCastFields({ draft: state, zh, busy }: { draft: ReturnType<typeof useSpellTempHpCast>; zh: boolean; busy: boolean }) {
  const { draft, setDraft, kind, needsTarget } = state;
  const l = (cn: string, en: string) => zh ? cn : en;
  function update(change: unknown) { setDraft(tempHpCastChoiceSchema.parse(change)); }
  if (!kind || kind === 'automatic') return null;
  return <div className="space-y-2">
    {kind === 'form' && <label className="block space-y-1">{l('自然守卫形态', 'Guardian of Nature form')}
      <select data-testid="spell-temp-hp-form" className={combatInput} disabled={busy} value={draft.form ?? ''} onChange={event => update({ form: event.target.value || undefined })}>
        <option value="">{l('选择形态', 'Choose form')}</option><option value="beast">{l('原始野兽', 'Primal Beast')}</option><option value="tree">{l('巨树 · 10 临时生命', 'Great Tree · 10 temporary HP')}</option>
      </select>
    </label>}
    {kind === 'enhancement' && <label className="block space-y-1">{l('强化属性效果', 'Enhance Ability effect')}
      <select data-testid="spell-temp-hp-enhancement" className={combatInput} disabled={busy} value={draft.enhancement ?? ''} onChange={event => update({ ...draft, enhancement: event.target.value || undefined })}>
        <option value="">{l('选择强化效果', 'Choose an effect')}</option>
        {Object.entries(enhancements).map(([value, label]) => <option key={value} value={value}>{label[zh ? 0 : 1]}{value === 'bear' && ` · ${l('2d6 临时生命', '2d6 temporary HP')}`}</option>)}
      </select>
    </label>}
    {needsTarget && <label className="block space-y-1">{l('临时生命目标', 'Temporary HP recipient')}
      <select data-testid="spell-temp-hp-target" className={combatInput} disabled={busy} value={draft.target ?? ''} onChange={event => update({ ...draft, target: event.target.value || undefined })}>
        <option value="">{l('选择目标', 'Choose recipient')}</option><option value="self">{l('包括本人', 'Includes me')}</option><option value="other">{l('其他生物', 'Other creatures')}</option>
      </select>
    </label>}
  </div>;
}

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };

export function SpellTempHpResults({ castId, ...props }: Props & { castId?: string }) {
  const combat = readCombatState(props.character.combat_state_json);
  const records = (combat.spellTempHp ?? []).filter(record => castId ? record.castId === castId : record.self && record.status !== 'ended' &&
    (record.status === 'choose' || record.recurring || combat.tempHpSource?.id === record.castId));
  return records.length ? <div className="space-y-2">{records.map(record => <TempHpResult {...props} key={record.castId} record={record} />)}</div> : null;
}

function TempHpResult({ character, zh, busy, onAction, record }: Props & { record: SpellTempHp }) {
  const combat = readCombatState(character.combat_state_json);
  const resolution = useCombatResolution(character, busy, onAction);
  const [elapsed, setElapsed] = useState('');
  const seconds = Number(elapsed);
  const l = (cn: string, en: string) => zh ? cn : en;
  const name = l(record.name, record.nameEn);
  const source = combat.tempHpSource;
  const ownsCurrent = source?.kind === 'spell' && source.id === record.castId && character.temp_hp > 0;
  const active = record.status !== 'ended';
  const summary = record.status === 'ended' ? l('效果已结束', 'Effect ended') : record.status === 'choose' ? l(`当前 ${character.temp_hp} 点，可换成 ${record.amount} 点`, `Keep ${character.temp_hp} or gain ${record.amount}`)
    : record.status === 'waiting' ? l(`本人回合开始时获得 ${record.amount} 点`, `Gain ${record.amount} at the start of your turn`)
    : record.status === 'external' ? record.recurring ? l(`目标每回合开始获得 ${record.amount} 点，请在目标卡结算`, `Target gains ${record.amount} at the start of each turn. Resolve on its sheet.`)
      : l(`目标获得 ${record.amount} 点，请在目标卡结算`, `Target gains ${record.amount}. Resolve on its sheet.`)
    : record.status === 'kept' ? l(`保留当前 ${character.temp_hp} 点`, `Kept current ${character.temp_hp}`)
    : ownsCurrent ? l(`已获得 ${record.amount} 点，剩余 ${character.temp_hp} 点`, `Granted ${record.amount}; ${character.temp_hp} remaining`)
      : l(`曾获得 ${record.amount} 点，现已用尽或替换`, `Granted ${record.amount}; depleted or replaced`);
  return <section className="space-y-2 rounded-md border border-border p-2 text-sm" data-testid="spell-temp-hp-result">
    <p className="font-semibold">{name} · {l('临时生命', 'Temporary HP')}</p>
    <p>{summary}{record.dice.length > 0 && ` · ${record.formula} [${record.dice.join(', ')}]`}</p>
    {record.spellId === 'armor-of-agathys' && ownsCurrent && <p>{l('保留这组临时生命时，被近战命中可反伤。', 'Melee hits can trigger retaliation while you have these temporary hit points.')}</p>}
    {active && record.status === 'choose' && <div className="flex flex-wrap gap-2">
      <button type="button" className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'spell-temp-hp-choice', castId: record.castId, choice: 'keep' })}>{l('保留当前', 'Keep current')}</button>
      <button type="button" className={combatPrimary} disabled={busy} onClick={() => void resolution.run({ ability: 'spell-temp-hp-choice', castId: record.castId, choice: 'replace' })}>{l(`换成 ${record.amount} 点`, `Use ${record.amount}`)}</button>
    </div>}
    {active && record.recurring && record.self && combat.turnMode === 'manual' && record.status !== 'choose' && <button type="button" className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'spell-temp-hp-turn', castId: record.castId, turnStarted: true })}>{l('本人回合开始', 'My turn starts')}</button>}
    {active && record.self && record.seconds !== null && (ownsCurrent || record.recurring || record.status === 'choose') && <details>
      <summary>{l(`剩余 ${record.seconds} 游戏秒`, `${record.seconds} game seconds remain`)}</summary>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label>{l('经过的游戏秒数', 'Elapsed game seconds')}<input type="number" min={1} max={86400} className={combatInput} value={elapsed} onChange={event => setElapsed(event.target.value)} /></label>
        <button type="button" className={combatButton} disabled={busy || !Number.isInteger(seconds) || seconds < 1 || seconds > 86400}
          onClick={() => void resolution.run({ ability: 'spell-temp-hp-time', castId: record.castId, seconds }).then(ok => { if (ok) setElapsed(''); })}>{l('推进时间', 'Advance time')}</button>
      </div>
    </details>}
    {resolution.error && <p role="alert">{l('未能更新临时生命，请刷新后重试。', 'Temporary HP could not be updated. Refresh and try again.')}</p>}
  </section>;
}
