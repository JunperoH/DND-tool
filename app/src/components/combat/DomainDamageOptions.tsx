import {FavoredWeaponControls} from './FavoredWeaponControls';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { clericDamageChoiceSchema, type ClericDamageChoice } from '../../../shared/cleric-domain-state';
import { channelLeft, currentAttack, DOMAIN_FEATURES, thunderOrLightning } from '../../../shared/cleric-domain-effects';
import { hasCombatFeature } from '../../../shared/combat-character';
import { cannotAct } from '../../../shared/conditions';
import { damageLabels } from '../../lib/combat-presets';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput } from './styles';

export function DomainDamageOptions({ character, zh, disabled, parts, value, onChange, attack = true, actionId, rawDice = false, target, allowMaximize = true }: {
  allowMaximize?: boolean; rawDice?: boolean; target?: string; actionId?: string; attack?: boolean; character: CharacterRecord; zh: boolean; disabled: boolean; parts: Array<{ damageType: string; count: number }>;
  value: ClericDamageChoice; onChange: (value: ClericDamageChoice) => void;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const choice = clericDamageChoiceSchema.parse(value), combat = readCombatState(character.combat_state_json);
  const maximize = allowMaximize && hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['destructive-wrath']) && parts.some((part) => thunderOrLightning(part) && part.count > 0);
  const graves = attack ? combat.classState.cleric.domains.graves.filter((grave) => (target === undefined || grave.target === target) && (grave.status === 'active' || (grave.status === 'hit' && grave.self && (!actionId || !grave.attackSourceId || grave.attackSourceId === actionId)))) : [];
  if (!maximize && !graves.length && !choice.graveId && !choice.maximize) return null;
  const grave = graves.find((entry) => entry.id === choice.graveId);
  const types = [...new Set(parts.map((part) => part.damageType))];
  return <div className="min-w-0 space-y-2 rounded-md border border-[#c8d5d0] bg-[#f3f6f3] p-3 text-sm" data-testid="domain-damage-options">
    {(maximize || choice.maximize) && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={choice.maximize} disabled={disabled || (!maximize && !choice.maximize)} onChange={(e) => onChange({ ...choice, maximize: e.target.checked })} />{l('毁灭狂怒：雷鸣／闪电取最大值', 'Destructive Wrath: maximize thunder / lightning')} · {channelLeft(character)} {l('次', 'left')}</label>}
    {choice.maximize && <p>{rawDice ? l('本次伤害消耗 1 次引导神力；雷鸣／闪电自动取最大值，仅录入其他类型的原始骰，按下列骰组顺序填写。', 'Spends 1 Channel Divinity. Thunder / lightning dice are filled at their maximum automatically; enter only the other raw dice in the displayed group order.') : l('本次伤害消耗 1 次引导神力；其他类型照常掷骰。实体骰录入时，最大化分项须填写公式的最大总值。', 'This damage roll spends 1 Channel Divinity; other types roll normally. For physical dice, enter the exact maximized subtotal for maximized groups.')}</p>}
    {(graves.length > 0 || choice.graveId) && <label className="block space-y-1"><span>{l('往墓之途目标', 'Path to the Grave target')}</span><select aria-label={l('往墓之途目标', 'Path to the Grave target')} className={combatInput} disabled={disabled} value={choice.graveId ?? ''} onChange={(e) => onChange({ ...choice, graveId: e.target.value || undefined, firstHit: false, modifiers: [] })}><option value="">{l('本击不使用诅咒', 'No curse for this attack')}</option>{choice.graveId && !grave && <option value={choice.graveId} disabled>{l('该诅咒已失效或不适用于此目标', 'Curse expired, consumed, or for another target')}</option>}{graves.map((entry) => <option key={entry.id} value={entry.id}>{entry.target} · {entry.status === 'hit' ? l('已绑定命中', 'hit recorded') : l('等待首次命中', 'awaiting first hit')}</option>)}</select></label>}
    {choice.graveId && <>
      {!grave && <p role="alert">{l('该诅咒已使用、到期或不适用于此目标；请选择“本击不使用诅咒”或另一条有效诅咒。', 'This curse was consumed, expired, or belongs to another target. Choose “No curse for this attack” or another valid curse.')}</p>}
      {grave?.status === 'active' && <label className="flex min-h-11 items-start gap-2"><input className="mt-1" type="checkbox" checked={choice.firstHit} disabled={disabled} onChange={(e) => onChange({ ...choice, firstHit: e.target.checked })} />{l('本击是诅咒后你或盟友对该目标的首次命中', 'This is the next hit on this target by you or an ally after the curse')}</label>}
      <p>{l('按目标当前抗性／免疫选择；易伤只计算一次。', 'Select current target resistance / immunity; vulnerability applies once.')}</p>
      {types.map((type) => { const modifier = choice.modifiers.find((entry) => entry.type === type); return <label key={type} className="flex min-w-0 flex-wrap items-center gap-2"><span>{damageLabels[type]?.[zh ? 0 : 1] ?? type}</span><select className={`${combatInput} w-auto max-w-full`} aria-label={`${l('目标', 'Target')} ${type}`} value={modifier?.immune ? 'immune' : modifier?.resistant ? 'resistant' : 'normal'} disabled={disabled} onChange={(e) => onChange({ ...choice, modifiers: [...choice.modifiers.filter((entry) => entry.type !== type), { type, resistant: e.target.value === 'resistant', immune: e.target.value === 'immune' }] })}><option value="normal">{l('无抗性／已有易伤', 'No resistance / already vulnerable')}</option><option value="resistant">{l('抗性', 'Resistance')}</option><option value="immune">{l('免疫', 'Immunity')}</option></select></label>; })}
    </>}
  </div>;
}

export function GuidedStrikeControl({ character, zh, busy, onAction, attackId }: {
  character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>; attackId?: string;
}) {
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const favored=<FavoredWeaponControls key={attackId} character={character} zh={zh} busy={busy} onAction={onAction} attackId={attackId}/>;
  if (!hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['guided-strike']) || !attackId) return favored;
  const attack = currentAttack(combat), prior = combat.classState.cleric.domains.war.find((entry) => entry.sourceId === attackId && entry.ability === 'guided-strike');
  return <>{favored}<div className="space-y-1 text-sm" data-testid="guided-inline">
    {prior ? <p>{zh ? `导引打击：${prior.original} + 10 = ${prior.total}` : `Guided Strike: ${prior.original} + 10 = ${prior.total}`}{prior.natural === 1 ? zh ? '；自然 1 仍未命中' : '; natural 1 still misses' : prior.natural === 20 ? zh ? '；自然 20 仍是暴击' : '; natural 20 remains critical' : ''}</p> : attack?.id === attackId && <button className={combatButton} disabled={busy || cannotAct(character) || channelLeft(character) < 1} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'guided-strike', self: true, sourceId: attackId, beforeOutcome: true }); }}>{zh ? 'DM 判定前：导引打击 +10' : 'Before DM ruling: Guided Strike +10'}</button>}
    {resolution.error && <p role="alert">{zh ? '该命中窗口已结束或次数不足，请检查当前状态。' : 'This attack window ended or no uses remain; check the current state.'}</p>}
  </div></>;
}
