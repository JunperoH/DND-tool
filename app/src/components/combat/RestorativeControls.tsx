import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { cannotAct, restorativeEffects } from '../../../shared/conditions';
import { parseCombatJson } from '../../../shared/combat-character';
import type { RestorativeAbility } from '../../../shared/condition-combat';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';

export function RestorativeControls({ ability, character, zh, busy, onAction }: {
  ability: RestorativeAbility; character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const effects = restorativeEffects(character, combat, ability);
  const [target, setTarget] = useState<'self' | 'other'>('self');
  const [effectId, setEffectId] = useState('');
  const [targetName, setTargetName] = useState('');
  const [spellName, setSpellName] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const resolution = useCombatResolution(character, busy, onAction);
  const effect = effects.find((entry) => entry.id === (effectId || (effects.length === 1 ? effects[0].id : '')));
  const resource = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})['rule:paladin:cleansing-touch'];
  const stillness = ability === 'stillness-of-mind';
  const self = stillness || target === 'self';
  const disabled = busy || !combat.classState.ownTurn || cannotAct(character, combat) || (!stillness && (!resource || resource.used >= resource.max))
    || (self ? !effect : !confirmed || !targetName.trim() || !spellName.trim());
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  return <div className="space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    <p>{stillness ? l('以动作结束一个造成魅惑或恐惧的自身效果，不消耗气。', 'Use an action to end one effect charming or frightening you; no ki cost.') : l(`净化之触 ${(resource?.max ?? 0) - (resource?.used ?? 0)}/${resource?.max ?? 0} · 每次结束一个法术 · 长休恢复`, `Cleansing Touch ${(resource?.max ?? 0) - (resource?.used ?? 0)}/${resource?.max ?? 0} · end one spell per use · long rest recovery`)}</p>
    {!stillness && <select className={combatInput} aria-label={l('净化之触目标', 'Cleansing Touch target')} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}><option value="self">{l('自身', 'Self')}</option><option value="other">{l('自愿且接触到的生物', 'Willing creature you touch')}</option></select>}
    {self ? <><select className={combatInput} aria-label={l('要解除的自身效果', 'Self effect to end')} value={effect?.id ?? ''} onChange={(e) => setEffectId(e.target.value)}><option value="">{l('选择一个效果', 'Choose one effect')}</option>{effects.map((entry) => <option key={entry.id} value={entry.id}>{zh ? entry.name : entry.nameEn || entry.name}</option>)}</select>{!effects.length && <p>{l('没有符合条件的效果。', 'No eligible effects.')} <a className="underline" href="#combat-self-effects">{l('记录自身效果', 'Record a self effect')}</a></p>}</>
      : <><label className="block space-y-1"><span>{l('目标名称', 'Target name')}</span><input className={combatInput} maxLength={100} value={targetName} onChange={(e) => setTargetName(e.target.value)} /></label><label className="block space-y-1"><span>{l('要结束的法术', 'Spell to end')}</span><input className={combatInput} maxLength={100} value={spellName} onChange={(e) => setSpellName(e.target.value)} /></label><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{l('目标自愿，且我已接触到它', 'Target is willing and I am touching it')}</span></label></>}
    {cannotAct(character, combat) && <p>{l('当前失能，没有可用动作；不能用此能力自行解除失能。', 'Incapacitated: no action available; this ability cannot remove that incapacitation from yourself.')}</p>}
    {!combat.classState.ownTurn && <p>{l('需在自己的回合使用。', 'Use on your own turn.')}</p>}
    <button data-testid="resolve-class-action" className={combatPrimary} disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolution.run(stillness ? { ability, effectId: effect?.id ?? '', actionAvailable: true } : { ability, target, effectId: self ? effect?.id : undefined, targetName, spellName, willingAndTouched: true }); }}>{l('使用并结束效果', 'Use & end effect')}</button>
    {event && <p role="status" className="text-[#355a50]">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('未结算，请检查效果、动作和剩余次数。', 'Not resolved; check the effect, action and remaining uses.')}</p>}
  </div>;
}
