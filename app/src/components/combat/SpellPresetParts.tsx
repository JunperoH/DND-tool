import {PresetHealingEmpower} from './PresetHealingEmpower';
import type { useSpellPresetRoll } from './useSpellPresetRoll';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { SpellRollSession } from '../../../shared/spell-roll-state';
import { presetDiceCount } from '../../../shared/spell-preset-rolls';
import { damageLabels } from '../../../shared/combat-rolls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput } from './styles';
export function SpellPresetParts({ draft, zh }: { draft: ReturnType<typeof useSpellPresetRoll>; zh: boolean }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  if (!draft.cast.preset?.parts.length) return null;
  return <div className="min-w-0 space-y-2 rounded border border-[#c2d2c9] p-3" data-testid="spell-preset-parts">
    <p className="font-semibold">{l('本次预设', 'Preset for this cast')} · {draft.cast.preset.name}</p>
    <p>{l('以下骰组使用施法时保存的公式。自定义条件与独立资源由玩家确认；治疗单独记录。', 'These groups use the formula saved when casting. Confirm custom conditions and separate resources; healing is recorded separately.')}</p>
    {draft.cast.preset.parts.map(part => { const included = draft.parts.some(value => value.id === part.id), name = zh ? part.name : part.nameEn || part.name;
      return <div key={part.id} className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!part.optional} checked={included} onChange={e => draft.toggle(part.id, e.target.checked)} />{name} · {presetDiceCount(part, draft.critical)}d{part.die} {part.resolvedBonus >= 0 ? '+' : ''}{part.resolvedBonus} · {damageLabels[part.damageType][zh ? 0 : 1]}</label>
        {(part.condition || part.conditionEn) && <p>{zh ? part.condition : part.conditionEn || part.condition}</p>}
        {draft.physical && !draft.maximized(part) && included && presetDiceCount(part, draft.critical) > 0 && <label className="block">{l('预设原始骰点', 'Raw preset dice')} · {name}<input className={combatInput} value={draft.raw[part.id] ?? ''} onChange={e => draft.setRaw({ ...draft.raw, [part.id]: e.target.value })} /></label>}
      </div>;
    })}
    {draft.needsConfirmation && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.confirmed} onChange={e => draft.setConfirmed(e.target.checked)} />{l('本次所选条件成立，独立资源已按规则处理', 'Selected conditions apply and separate resources have been handled')}</label>}
  </div>;
}
export function SpellPresetHealing({ session, index, character, zh, busy, onAction }: { session: SpellRollSession; index: number; character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> }) {
  const resolution = useCombatResolution(character, busy, onAction), [target, setTarget] = useState('');
  const damage = session.instances[index].damage, l = (cn: string, en: string) => zh ? cn : en;
  if (!damage?.healing?.length) return null;
  return <div data-testid="spell-preset-healing" className="space-y-2 border-t pt-2">
    <p>{l('预设治疗（不计入伤害）', 'Preset healing (separate from damage)')} · {damage.healing.reduce((sum, part) => sum + part.total, 0)}</p>
    {damage.healing.map(part => <p key={part.id}>{zh ? part.name : part.nameEn || part.name} · [{part.dice.map(die => die.value).join(', ')}] {part.bonus >= 0 ? '+' : ''}{part.bonus} = {part.total}</p>)}
    <PresetHealingEmpower character={character} session={session} index={index} zh={zh} busy={busy} onAction={onAction}/>
    {!damage.healingApplied ? <><label className="block">{l('治疗目标', 'Healing target')}<input maxLength={100} className={combatInput} value={target} onChange={e => setTarget(e.target.value)} /></label>
      <button className={combatButton} disabled={busy || !target.trim()} onClick={e => { if (e.detail < 2) void resolution.run({ ability: 'spell-preset-healing-applied', castId: session.cast.id, index, damageId: damage.id, expectedHealingRevision:damage.healingRevision, target, appliedOnTarget: true }); }}>{l('治疗已在目标卡处理', 'Healing applied on target sheet')}</button></> : <p>{l('目标治疗已确认', 'Target healing confirmed')} · {damage.healingTarget}</p>}
    {resolution.error && <p role="alert">{l('治疗确认未保存，请检查后重试。', 'Healing confirmation was not saved; check and retry.')}</p>}
  </div>;
}
