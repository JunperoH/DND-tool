import {advanceHasteTime} from './haste-state.js';
import {advanceLongstriderTime} from './longstrider-state.js';
import {advanceSurgeTime} from './wild-surge-state.js';
import {advanceTranceTime} from './trance-order-state.js';
import {advanceFleshTime} from './revelation-flesh-state.js';
import {advanceSpeechTime} from './telepathic-speech-state.js';
import {advanceUmbralTime} from './shadow-transform-state.js';
import {advanceHoundTime} from './hound-state.js';
import {advanceWindSoulTime} from './wind-soul.js';
import {advanceAffinityTime} from './elemental-affinity.js';
import { advanceTargetMarkTime, setConcentration } from './concentration.js';
import type { CombatState } from './combat.js';
import { advanceCreationTime } from './creation-state.js';
import { advanceGlamourTime } from './glamour-state.js';
import { advanceBardSocialTime } from './bard-social-state.js';
import { advanceClericTime } from './cleric-state.js';
import { advanceDruidTraitTime } from './druid-trait-state.js';
import { advanceInfusionTime } from './artificer-infusions.js';
import { advanceSpellTempHp } from './spell-temp-hp.js';
import { advanceSpellSummonTime } from './spell-summon-state.js';
import { advanceSpellWardTime } from './spell-ward-state.js';
import { advanceSpellWeaponTime } from './spell-weapon-state.js';
import { advanceSpellFaithfulHoundTime } from './spell-faithful-hound-state.js';

/** Advance declared game time, not wall-clock time. Rest-specific resets stay in the store. */
export function advanceCombatTime(combat: CombatState, seconds: number) {
  if(seconds>0)combat.classState.sorcerer.tempestuousWindow=undefined;
  advanceHasteTime(combat,seconds);
  advanceLongstriderTime(combat,seconds);
  advanceSurgeTime(combat,seconds);
  advanceTranceTime(combat,seconds);
  advanceSpeechTime(combat,seconds);
  advanceFleshTime(combat,seconds);
  advanceUmbralTime(combat,seconds);
  advanceHoundTime(combat,seconds);
  advanceWindSoulTime(combat,seconds);
  advanceAffinityTime(combat,seconds);
  advanceInfusionTime(combat, seconds);
  if (advanceSpellSummonTime(combat, seconds)) setConcentration(combat, '');
  advanceTargetMarkTime(combat, seconds);
  advanceSpellTempHp(combat, seconds);
  advanceSpellWardTime(combat, seconds);
  advanceSpellFaithfulHoundTime(combat, seconds);
  if (advanceSpellWeaponTime(combat, seconds)) setConcentration(combat, '');
  advanceSpellGlyphTime(combat, seconds);
  for (const session of combat.classState.spellSaves) {
    if (session.symbolArea?.phase !== 'active') continue;
    const remaining = session.symbolArea.seconds - seconds;
    session.symbolArea = remaining > 0 ? {phase: 'active', seconds: remaining} : {phase: 'ended', reason: 'elapsed'};
  }
  const concentration= combat.classState.spellCasts.find(cast=>cast.id===combat.concentrationCastId);
  const duration=concentration?.effective.duration.match(/^(?:Concentration,\s*)?(?:up to\s+)?(\d+) (round|minute|hour|day)s?$/i);
  if(duration){const units:Record<string,number>={round:6,minute:60,hour:3600,day:86400};if(combat.concentrationElapsedSeconds>=Number(duration[1])*units[duration[2].toLowerCase()])setConcentration(combat,'');}
  if (combat.spellTempHp?.some(entry => entry.castId === combat.concentrationCastId && entry.seconds === 0)) setConcentration(combat, '');
  if(seconds>0)for(const window of combat.classState.foeSlayerWindows)window.closed=true;
  advanceDruidTraitTime(combat, seconds);
  advanceGlamourTime(combat, seconds);
  advanceCreationTime(combat, seconds);
  advanceBardSocialTime(combat.classState.bard.social, seconds);
  advanceClericTime(combat, seconds);
  combat.classState.bard.grants = combat.classState.bard.grants.filter((grant) => (grant.roundsLeft -= Math.ceil(seconds / 6)) > 0);
}

export function advanceSpellGlyphTime(combat: CombatState, seconds: number) {
  for (const glyph of combat.classState.spellGlyphs) {
    if (glyph.state.phase !== 'triggered' || !glyph.state.remainingSeconds) continue;
    glyph.state.remainingSeconds = Math.max(0, glyph.state.remainingSeconds - seconds);
    if (!glyph.state.remainingSeconds && glyph.state.released) {
      const releasedId = glyph.state.released.id;
      const saves = combat.classState.spellSaves.find(session => session.cast.id === releasedId);
      if (saves) saves.glyphEffectEnded = true;
      if (glyph.state.released.glyphRelease?.placement) {
        const rolls = combat.classState.spellRolls.find(session => session.cast.id === releasedId);
        if (rolls) rolls.glyphEffectEnded = true;
      }
    }
  }
}
