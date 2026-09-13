import {recordLocalTeleport} from './planar-teleport.js';
import {isAstralPlane} from './surge-astral.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { cannotAct } from './conditions.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { arcaneArmor } from './arcane-armor.js';
import { defensiveFieldBonusUsed, CLASS_BONUS_SPENT } from './defensive-field.js';
import { presentInfusion, WINDING_BOOTS } from './infusion-attunement.js';
import { recordBootsPositionSelectionSchema, windingPathSelectionSchema } from './infusion-attunement-state.js';
import type { z } from 'zod';
export const sameBootsPlane=(a?:string,b?:string)=>a===b||!!a&&!!b&&(isAstralPlane(a)&&isAstralPlane(b)||a.trim().toLowerCase()===b.trim().toLowerCase());
export const WINDING_PATH = 'item:winding-path';
export function wornWindingBoots(c: CharacterRecord, combat: CombatState) {
  const state = combat.classState.artificer.infusions;
  return state.items.filter(i => {
    const present = presentInfusion(c, combat, i.id);
    return i.kind === WINDING_BOOTS && present?.item.is_equipped && state.attunement.bonds.some(b => b.infusionId === i.id)
      && (!i.component || (i.component === 'boots' && arcaneArmor(c, combat)?.armor.itemKey === i.itemKey));
  });
}
export function recordBootsPosition(c: CharacterRecord, combat: CombatState, input: z.input<typeof recordBootsPositionSelectionSchema>, id: string) {
  const choice = recordBootsPositionSelectionSchema.parse(input), state = combat.classState.artificer.infusions.windingPath;
  if (!combat.classState.ownTurn || cannotAct(c, combat) || !wornWindingBoots(c, combat).length) throw new CharacterRuntimeError('Record a space you occupy on your turn while wearing attuned boots');
  const plane=combat.classState.sorcerer.surge?.planarPosition?.plane;
  state.visited = [...state.visited.filter(p => p.turn === combat.classState.turn && (p.label !== choice.label || !sameBootsPlane(p.plane,plane))), {plane,id, label: choice.label, turn: combat.classState.turn}].slice(-40);
  state.currentPlane=plane;
  state.current = choice.label;
  return choice.label;
}
export function teleportWindingPath(c: CharacterRecord, combat: CombatState, input: z.input<typeof windingPathSelectionSchema>, id: string) {
  const choice = windingPathSelectionSchema.parse(input), state = combat.classState.artificer.infusions.windingPath;
  if (!combat.classState.ownTurn || cannotAct(c, combat) || !wornWindingBoots(c, combat).some(i => i.id === choice.infusionId)) throw new CharacterRuntimeError('Wear and attune to these boots to teleport on your turn');
  if (defensiveFieldBonusUsed(combat)) throw new CharacterRuntimeError('Your bonus action is already spent');
  const destination = state.visited.find(p => p.id === choice.positionId && p.turn === combat.classState.turn);
  if (!destination || !state.current || destination.label === state.current) throw new CharacterRuntimeError('Choose a different unoccupied space you occupied earlier this turn');
  const plane=combat.classState.sorcerer.surge?.planarPosition?.plane;
  if(!sameBootsPlane(plane,state.currentPlane)||!sameBootsPlane(plane,destination.plane))throw new CharacterRuntimeError('Record positions on the current plane before teleporting');
  recordLocalTeleport(combat,destination.label,id,destination.plane);
  const move = {plane,id, infusionId: choice.infusionId, from: state.current, to: destination.label, distance: choice.distance, turn: combat.classState.turn, at: new Date().toISOString()};
  state.moves = [move, ...state.moves].slice(0, 40); state.current = move.to;
  combat.classState.attacks.bonusUsed = true;
  combat.classState.usedThisTurn.push(WINDING_PATH);
  if (!combat.classState.usedThisTurn.includes(CLASS_BONUS_SPENT)) combat.classState.usedThisTurn.push(CLASS_BONUS_SPENT);
  return move;
}
