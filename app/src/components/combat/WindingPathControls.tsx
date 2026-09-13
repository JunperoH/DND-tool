import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { InfusionAttunementControls } from './InfusionAttunementControls';
import { wornWindingBoots, sameBootsPlane } from '../../../shared/winding-path';
import { cannotAct } from '../../../shared/conditions';
import { defensiveFieldBonusUsed } from '../../../shared/defensive-field';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatButton, combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
export function WindingPathControls(props: Props) {
  const combat = readCombatState(props.character.combat_state_json);
  return <BootsForm key={`${props.character.id}:${combat.classState.turn}`} {...props}/>;
}
function BootsForm({character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), state = combat.classState.artificer.infusions;
  const worn = wornWindingBoots(character, combat), resolution = useCombatResolution(character, busy, onAction);
  const [label, setLabel] = useState(''), [destination, setDestination] = useState(''), [distance, setDistance] = useState('15'), [confirmed, setConfirmed] = useState(false);
  const plane=combat.classState.sorcerer.surge?.planarPosition?.plane;
  const currentPlaneMatches=sameBootsPlane(plane,state.windingPath.currentPlane);
  const positions = state.windingPath.visited.filter(p => p.turn === combat.classState.turn&&sameBootsPlane(plane,p.plane));
  const available = !busy && !!worn.length && combat.classState.ownTurn && !cannotAct(character, combat);
  const valid = available && currentPlaneMatches && !defensiveFieldBonusUsed(combat) && confirmed && Number(distance) > 0 && Number(distance) <= 15 && positions.some(p => p.id === destination && p.label !== state.windingPath.current);
  return <section data-testid="winding-path-controls" className="min-w-0 space-y-3 text-sm">
    <p>{l('附赠动作传送最多15尺，目的地必须可见、未被占据，且你在当前回合到过。先登记实际占据的位置，移动后登记新位置，再选择折返目的地。', 'Teleport up to 15 ft as a bonus action to a visible, unoccupied space you occupied this turn. Record your actual position, record your new position after moving, then choose where to return.')}</p>
    {!worn.length && <p>{l('需要穿戴并调谐折返之靴；融入形态或脱下时不能使用。', 'Wear and attune to the boots to use them. Merged or unequipped boots are unavailable.')}</p>}
    {plane&&<p data-testid="boots-plane">{l('本次传送限于位面：','This teleport stays on plane: ')}{plane}</p>}
    {!currentPlaneMatches&&<p>{l('位面已变化，请重新登记当前实际占据的位置。','Your plane changed. Record the space you currently occupy.')}</p>}
    <p data-testid="boots-current">{l('当前位置', 'Current position')}: {currentPlaneMatches?state.windingPath.current || '—':'—'}</p>
    <label className="block">{l('当前实际占据的位置', 'Space currently occupied')}<input data-testid="boots-position-label" className={combatInput} maxLength={100} value={label} disabled={!available} onChange={e => setLabel(e.target.value)}/></label>
    <button data-testid="boots-record-position" className={combatButton} disabled={!available || !label.trim()} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'record-boots-position', label, occupiedNow: true});}}>{l('确认我现在占据此位置', 'Confirm I currently occupy this space')}</button>
    <label className="block">{l('本回合到过的目的地', 'Destination visited this turn')}<select data-testid="boots-destination" className={combatInput} value={destination} disabled={!available} onChange={e => {setDestination(e.target.value); setConfirmed(false);}}><option value="">{l('选择目的地', 'Choose a destination')}</option>{positions.filter(p => p.label !== state.windingPath.current).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
    <label className="block">{l('当前距离（尺）', 'Current distance (ft)')}<input data-testid="boots-distance" type="number" min={1} max={15} className={combatInput} value={distance} disabled={!available} onChange={e => {setDistance(e.target.value); setConfirmed(false);}}/></label>
    <label className="flex min-h-11 items-center gap-2"><input data-testid="boots-visible-empty" type="checkbox" checked={confirmed} disabled={!available} onChange={e => setConfirmed(e.target.checked)}/>{l('目的地现在可见且未被占据，距离已核对', 'The destination is visible and unoccupied; its distance has been checked')}</label>
    <button data-testid="boots-teleport" className={combatPrimary} disabled={!valid} onClick={e => {if (e.detail < 2 && worn[0]) void resolution.run({ability: 'winding-path', infusionId: worn[0].id, positionId: destination, distance: Number(distance), visible: true, unoccupied: true});}}>{l('附赠动作 · 折返传送', 'Bonus action · Teleport back')}</button>
    {state.windingPath.moves.slice(0, 3).map(m => <p key={m.id} data-testid="boots-move-receipt">{m.from} → {m.to} · {m.distance} {l('尺', 'ft')} · {l('回合', 'Turn')} {m.turn}</p>)}
    {resolution.error && <p role="alert">{l('未保存，请核对调谐、穿戴、回合、目的地与附赠动作。', 'Not saved; check attunement, equipment, turn, destination and bonus action.')}</p>}
    <InfusionAttunementControls key={`${character.id}:${JSON.stringify(state.attunement.otherItems)}`} character={character} zh={zh} busy={busy} onAction={onAction}/>
  </section>;
}
