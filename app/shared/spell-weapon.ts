import { z } from 'zod';
import type { CombatState } from './combat.js';
import type { CharacterRecord } from './character-document.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { cannotAct } from './conditions.js';
import { selfConfusionTurnIssue } from './self-confusion.js';
import type { SpellRollSession } from './spell-roll-state.js';
import { endSpellWeapon, spellWeaponControls, spellWeaponPosition, spellWeaponTargets } from './spell-weapon-state.js';

const reference = {castId:z.string().uuid()};
const movement = spellWeaponPosition.extend({feet:z.number().int().min(1).max(30)});
export const spellWeaponSelections = [
  z.object({ability:z.literal('spell-weapon-place'), ...reference, position:spellWeaponPosition}),
  z.object({ability:z.literal('spell-weapon-initial'), ...reference, targets:spellWeaponTargets}),
  z.object({ability:z.literal('spell-weapon-bonus'), ...reference, move:movement.optional(), targets:spellWeaponTargets}),
  z.object({ability:z.literal('spell-weapon-end'), ...reference, confirmed:z.literal(true)}),
  z.object({ability:z.literal('spell-weapon-time'), ...reference, seconds:z.number().int().min(1).max(120)}),
] as const;
type WeaponSelection = z.output<(typeof spellWeaponSelections)[number]>;
const fail = (reason: string): never => { throw new CharacterRuntimeError(reason); };

export function resolveSpellWeapon(character: CharacterRecord, combat: CombatState, session: SpellRollSession,
  selection: Exclude<WeaponSelection, {ability:'spell-weapon-time'}>, tabletop = false) {
  const {weapon, cast} = session, options = spellWeaponControls(session, combat, tabletop);
  if (!weapon?.seconds || !options) return fail('The floating weapon is no longer active');
  if (selection.ability === 'spell-weapon-end') {
    endSpellWeapon(combat, session, 'ended');
    return {summary:'浮空武器已消失', summaryEn:'The floating weapon has disappeared'};
  }
  if (selection.ability === 'spell-weapon-place') {
    if (!options.canPlace) return fail('The weapon already has a confirmed position');
    weapon.position = selection.position;
    return {summary:`出现位置 · ${selection.position.location}`, summaryEn:`Appeared at ${selection.position.location}`};
  }

  const initial = selection.ability === 'spell-weapon-initial';
  if (!(initial ? options.canInitial : options.canRepeat))
    return fail('This weapon activation is unavailable on the current turn');
  if ((!initial || !cast.glyphRelease) && cannotAct(character, combat)) return fail('A conscious character is required');
  const moved = initial ? undefined : selection.move;
  if (!initial) {
    const issue = selfConfusionTurnIssue(combat, 'bonus');
    if (issue) return fail(issue);
    if (!moved && !selection.targets.length) return fail('Move the weapon or choose an eligible attack target');
  }
  if (moved && moved.feet > options.move) return fail(`The weapon can move at most ${options.move} feet`);
  if (selection.targets.length > options.attacks || options.creaturesOnly && selection.targets.some(row => row.kind !== 'creature'))
    return fail('Choose the permitted number and type of targets for the weapon');
  if (options.boundTarget && selection.targets.some(row => row.name !== options.boundTarget || row.kind !== 'creature'))
    return fail('Use the creature that triggered this glyph for the stored weapon');
  let start = weapon.batch ? session.instances.length : 0;
  // Unrolled attacks from an ended turn can never be made later.
  if (weapon.batch && weapon.batch.turn !== combat.classState.turn) {
    while (start > weapon.batch.start && !session.instances[start - 1].attack) start--;
  }
  if (start + selection.targets.length > 40) return fail('This weapon has reached its recorded attack limit');
  if (initial) weapon.initialUsed = true;
  else {
    weapon.lastBonusTurn = combat.classState.turn;
    combat.classState.attacks.bonusUsed = true;
  }
  if (moved) weapon.position = {location:moved.location, eligible:true};
  if (selection.targets.length) {
    weapon.batch = {kind:initial ? 'initial' : 'bonus', turn:combat.classState.turn, start, targets:selection.targets};
    session.instances.splice(start, session.instances.length - start, ...selection.targets.map(row => ({
      target:row.name, attack:null, damage:null, outcome:'pending' as const,
    })));
  }
  const location = weapon.position!.location;
  return initial
    ? {summary:`施法时攻击 · ${selection.targets.length} 次`, summaryEn:`Attacks on casting: ${selection.targets.length}`}
    : {summary:`附赠动作 · ${location} · ${selection.targets.length} 次攻击`, summaryEn:`Bonus action · ${location} · ${selection.targets.length} attacks`};
}
