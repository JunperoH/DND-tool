import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { formHasTrait, relentlessThreshold } from '../../../shared/druid-battle-state';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { druidMovement } from '../../../shared/druid-view';
import { sorceryBonusUsed } from '../../../shared/sorcerer-combat';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';
type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function DruidBattleTraits({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape!;
  const [hitId, setHitId] = useState(''), [confirmed, setConfirmed] = useState(false), [movement, setMovement] = useState('0');
  const resolution = useCombatResolution(character, busy, onAction), threshold = relentlessThreshold(shape.form.id);
  const hits = combat.classState.druid.rampageHits.filter(h => !h.used && h.shapeId === shape.id && h.turn === combat.classState.turn);
  const selected = hits.find(h => h.id === hitId) ?? hits.at(-1), rampage = combat.classState.druid.rampage;
  const conditions = activeConditions(character, combat), speed = conditions.has('grappled') || conditions.has('restrained') ? 0 : druidMovement(character)?.walk ?? shape.form.speeds.walk;
  const limit = Math.floor(speed / 2), distance = Number(movement);
  return <div className="space-y-3" data-testid="druid-battle-traits">
    {!!threshold && <p data-testid="druid-relentless"><strong>{l('坚韧', 'Relentless')}</strong> · {shape.relentlessUsed ? l('已用；短休或长休恢复', 'Spent; recharges after a short or long rest') : l('可用', 'Ready')}<br />{l(`单次实际受到不超过 ${threshold} 点伤害而将归零时，自动保留 1 点形态生命。临时生命不降低此伤害阈值。`, `If one damage event of ${threshold} or less would drop the form to 0, it automatically stays at 1 HP. Temporary HP does not lower the damage used for this threshold.`)}</p>}
    {formHasTrait(shape.form, 'Siege Monster') && <p>{l('攻城：对物件／建筑的伤害翻倍，包括固定加值；保留原始伤害骰。法术仍须符合其物件目标条件。', 'Siege Monster: damage against objects and structures doubles, including flat bonuses; the original dice are preserved. Spells must still allow the object as a target.')}</p>}
    {formHasTrait(shape.form, 'Rampage') && <div className="space-y-2 rounded border border-[#c9c2b8] p-3" data-testid="druid-rampage">
      <strong>{l('狂暴冲杀 · 附赠', 'Rampage · bonus')}</strong>
      <p>{l('本回合近战攻击将生物降至 0 后，可移动最多半速并啮咬一次。', 'After your melee attack reduces a creature to 0 on your turn, move up to half your speed and make one Bite.')}</p>
      {rampage && <p data-testid="rampage-status">{l('附赠动作已支付', 'Bonus action already spent')} · {rampage.movement}/{rampage.limit} ft · {rampage.used ? l('啮咬已开始或结束，可继续已记录命中的伤害。', 'Bite started or completed; finish any recorded hit damage.') : l('在下方选择目标并直接啮咬。', 'Choose a target below and use the available Bite.')}</p>}
      {hits.length > 0 && <><select className={combatInput} aria-label={l('狂暴冲杀触发伤害', 'Rampage triggering damage')} value={selected?.id ?? ''} onChange={e => { setHitId(e.target.value); setConfirmed(false); }}>{hits.map(h => <option key={h.id} value={h.id}>{h.target}</option>)}</select>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{l('已落实此伤害，并由此次近战攻击将该生物降至 0', 'Damage applied; this melee attack reduced that creature to 0')}</label>
        <label className="block">{l('本次实际移动（尺）', 'Movement taken (ft.)')} <input className={combatInput} aria-label={l('狂暴冲杀移动距离', 'Rampage movement distance')} type="number" min="0" max={limit} value={movement} onChange={e => setMovement(e.target.value)} /> · {l('上限', 'Maximum')} {limit} ft</label>
        <button className={combatPrimary} disabled={busy || !combat.classState.ownTurn || cannotAct(character, combat) || sorceryBonusUsed(combat) || !selected || !confirmed || !movement.trim() || !Number.isInteger(distance) || distance < 0 || distance > limit} onClick={() => selected && void resolution.run({ ability: 'wild-shape-rampage', hitId: selected.id, reducedToZero: true, movement: distance })}>{l('发动狂暴冲杀', 'Use Rampage')}</button></>}
      {!hits.length && !rampage && <p>{l('先记录本回合近战命中的伤害。', 'First record damage from a melee hit on this turn.')}</p>}
      {resolution.error && <p role="alert">{l('未保存；请核对触发伤害、移动距离和附赠动作。', 'Not saved; check the damage trigger, movement and bonus action.')}</p>}
    </div>}
  </div>;
}
