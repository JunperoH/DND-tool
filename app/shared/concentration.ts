import {reconcileHasteConcentration} from './haste-state.js';
import { ritualRecords } from './ritual-progress.js';
import { FAVORED_FOE } from './ranger-feature-choice.js';
import type { CombatState } from './combat.js';
import { loseSummonConcentration } from './spell-summon-state.js';
import { endSpellWeapon } from './spell-weapon-state.js';

/** All new concentration has an identity. A manually entered name has none. */
export function setConcentration(combat: CombatState, name: string, castId: string | null = null) {
  if (combat.concentrationCastId && (castId !== combat.concentrationCastId || name !== combat.concentration)) {
    loseSummonConcentration(combat, combat.concentrationCastId);
    const weapon = combat.classState.spellRolls.find(row => row.cast.id === combat.concentrationCastId && row.weapon);
    if (weapon) endSpellWeapon(combat, weapon, 'concentration');
  }
  for (const check of combat.classState.concentrationChecks) if (['unrolled', 'decision'].includes(check.status) && (!name || check.focus !== name || check.castId !== castId)) {
    check.status = 'cancelled'; check.reason = 'concentration-ended-or-replaced';
  }
  for(const ritual of ritualRecords(combat))if(ritual.status==='casting'&&(castId!==ritual.id||name!==ritual.spellId)){ritual.status='interrupted';ritual.reason='concentration-ended';}
  const foe = combat.classState.favoredFoe;
  if (foe && foe.state !== 'ended' && (castId !== foe.id || name !== FAVORED_FOE)) { foe.state = 'ended'; foe.endedReason = 'concentration-ended'; }
  const mark = combat.classState.targetMark;
  if (mark && mark.state !== 'ended' && (castId !== mark.cast.id || name !== mark.cast.spellId)) {
    mark.state = 'ended'; mark.endedReason = 'concentration-ended';
  }
  const shadow=combat.classState.sorcerer.shadowDarkness;
  if(shadow&&(castId!==shadow.castId||name!=='darkness'))combat.classState.sorcerer.shadowDarkness=undefined;
  const aura=combat.classState.sorcerer.presence?.aura;
  if(aura&&!aura.ended&&(castId!==aura.id||name!=='draconic-presence')){aura.ended=true;for(const t of combat.classState.sorcerer.presence!.targets)t.affectedBy=null;}
  combat.concentration = name;
  combat.concentrationCastId = name ? castId : null;
  combat.concentrationElapsedSeconds = 0;
  reconcileHasteConcentration(combat);
}

export function advanceTargetMarkTime(combat: CombatState, seconds: number) {
  if (!Number.isInteger(seconds) || seconds < 0) throw new Error('Invalid elapsed combat time');

  const shadow=combat.classState.sorcerer.shadowDarkness;
  if(shadow){shadow.remainingSeconds=Math.max(0,shadow.remainingSeconds-seconds);if(!shadow.remainingSeconds&&combat.concentrationCastId===shadow.castId)setConcentration(combat,'');}
  const presence=combat.classState.sorcerer.presence;
  if(presence){
    for(const t of presence.targets)t.immuneSeconds=Math.max(0,t.immuneSeconds-seconds);
    if(presence.aura&&!presence.aura.ended){presence.aura.remaining=Math.max(0,presence.aura.remaining-seconds);if(!presence.aura.remaining)setConcentration(combat,'');}
  }
  for(const ritual of ritualRecords(combat))if(ritual.status==='casting')ritual.elapsed=Math.min(1000000000,ritual.elapsed+seconds);
  if (combat.concentrationCastId) combat.concentrationElapsedSeconds = Math.min(1000000000, combat.concentrationElapsedSeconds + seconds);
  const foe = combat.classState.favoredFoe;
  if (foe?.state === 'active') {
    foe.remainingSeconds = Math.max(0, foe.remainingSeconds - seconds);
    if (!foe.remainingSeconds) { foe.state = 'ended'; foe.endedReason = 'duration-expired'; if (combat.concentrationCastId === foe.id) setConcentration(combat, ''); }
  }
  const mark = combat.classState.targetMark;
  if (!mark || mark.state === 'ended') return;
  mark.remainingSeconds = Math.max(0, mark.remainingSeconds - seconds);
  if (!mark.remainingSeconds) {
    mark.state = 'ended'; mark.endedReason = 'duration-expired';
    if (combat.concentrationCastId === mark.cast.id) setConcentration(combat, '');
  }
}
