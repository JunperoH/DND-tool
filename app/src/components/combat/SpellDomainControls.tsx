import { damageLabels } from '../../../shared/combat-rolls';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { SpellRollSession } from '../../../shared/spell-roll-state';
import { readCombatState } from '../../../shared/combat';
import { clericDamageChoiceSchema } from '../../../shared/cleric-domain-state';
import { domainDamageReady } from '../../../shared/cleric-domain-effects';
import { DomainDamageOptions } from './DomainDamageOptions';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';

type Props = {character: CharacterRecord; session: SpellRollSession; index: number; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
export function SpellGraveControls(props: Props) {
  const instance = props.session.instances[props.index];
  return props.session.profile.kind === 'attack' && instance.attack && instance.outcome !== 'miss'
    ? <GraveForm key={`${instance.attack.id}:${instance.damage?.id ?? 'hit'}`} {...props}/> : null;
}
function GraveForm({character, session, index, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), instance = session.instances[index], damage = instance.damage;
  const graves = combat.classState.cleric.domains.graves.filter(g => g.target === instance.target && (g.status === 'active' || g.status === 'hit' && g.self && g.attackId === instance.attack!.id));
  const bound = graves.find(g => g.status === 'hit');
  const [choice, setChoice] = useState(() => clericDamageChoiceSchema.parse(bound ? {graveId: bound.id} : undefined));
  const [graveId, setGrave] = useState(''), [confirmed, setConfirmed] = useState(false);
  const resolution = useCombatResolution(character, busy, onAction);
  if (damage?.grave) return <div data-testid="spell-grave-final" className="space-y-2 rounded border border-border p-3 text-sm">
    <p>{damage.grave.target} · {l('往墓之途后的目标伤害', 'Target damage after Path to the Grave')}: <strong>{damage.grave.total}</strong></p>
    <p>{l('已合并同类型伤害、处理所选抗性／免疫和易伤；请勿重复应用这些减免。', 'Same-type damage, selected resistance / immunity and vulnerability are included; do not apply these reductions again.')}</p>
    {damage.grave.groups.map(g => <p key={g.type}>{damageLabels[g.type]?.[zh ? 0 : 1] ?? g.type} · {g.base} → {g.total}</p>)}
  </div>;
  if (instance.markAttack?.creature === false || !graves.length || damage?.applied || damage?.locked) return null;
  return <div data-testid="spell-grave-controls" className="space-y-2 text-sm">
    {!damage ? bound ? <p>{l('往墓之途已绑定本击；完成伤害和重掷后处理目标减免。', 'Path to the Grave is bound to this hit; finish damage and rerolls before target reductions.')}</p> : <>
      <label className="block">{l('往墓之途目标', 'Path to the Grave target')}<select data-testid="spell-grave-claim-target" className={combatInput} value={graveId} onChange={e => setGrave(e.target.value)}><option value="">{l('选择本击诅咒', 'Choose this hit’s curse')}</option>{graves.map(g => <option key={g.id} value={g.id}>{g.target}</option>)}</select></label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="spell-grave-first-hit" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>{l('DM已确认命中，这是诅咒后的首次命中', 'DM confirmed the hit; this is the first hit after the curse')}</label>
      <button data-testid="spell-grave-claim" className={combatPrimary} disabled={busy || !graveId || !confirmed} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'spell-grave-hit', castId: session.cast.id, index, attackId: instance.attack!.id, graveId, firstHit: true});}}>{l('确认命中并绑定诅咒', 'Confirm hit and bind curse')}</button>
    </> : <>
      <DomainDamageOptions character={character} zh={zh} disabled={busy} parts={damage.parts.map(p => ({damageType: p.type, count: p.count}))} target={instance.target} actionId={`spell:${session.cast.spellId}`} value={choice} onChange={v => setChoice(clericDamageChoiceSchema.parse(v))} allowMaximize={false}/>
      <p>{l('完成本击全部重掷后再结算，使用当前版本的伤害，不重复扣法术位或引导神力。', 'Finish all rerolls first. Uses the current damage version without spending another spell slot or Channel Divinity.')}</p>
      <button data-testid="spell-grave-resolve" className={combatPrimary} disabled={busy || !choice.graveId || !domainDamageReady(character, combat, choice, true, `spell:${session.cast.spellId}`)} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'spell-grave-damage', castId: session.cast.id, index, damageId: damage.id, expectedDamageRevision: damage.revision, choice});}}>{l('完成重掷，结算往墓之途', 'Finish rerolls and resolve Path to the Grave')}</button>
    </>}
    {resolution.error && <p role="alert">{l('未保存，请核对目标、首次命中和当前伤害版本。', 'Not saved; check the target, first hit and current damage version.')}</p>}
  </div>;
}
