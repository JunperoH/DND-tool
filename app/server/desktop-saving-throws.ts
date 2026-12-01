import { CHECK_ABILITIES } from '../shared/ability-check-state.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { combatSaveBreakdown } from '../shared/combat-character.js';
import type { CombatState } from '../shared/combat.js';
import { savePassed } from '../shared/d20-outcome.js';
import { automaticallyFailsSave } from '../shared/conditions.js';
import { hasPsychicDefenses } from '../shared/psychic-defenses.js';
import { saveModifierLimit, savingThrowMode } from '../shared/saving-throws.js';
import { tidesReady } from '../shared/tides-chaos.js';
import { tranceMinimum } from '../shared/trance-order-state.js';
import { desktopCheckContext } from './desktop-tool-checks.js';

export function desktopSavingThrows(character: CharacterRecord, combat: CombatState) {
  const modes = ['normal', 'advantage', 'disadvantage'] as const;
  const psychicDefenses = hasPsychicDefenses(character);
  const options = Object.fromEntries(CHECK_ABILITIES.map(save => {
    const contextModes = (visibleEffect = false, mentalEffect?: 'charmed') => Object.fromEntries(modes.map(mode =>
      [mode, savingThrowMode(character, combat, save, mode, visibleEffect, false, mentalEffect)]));
    return [save, {
      ...combatSaveBreakdown(character, save), autoFail: automaticallyFailsSave(character, save, combat),
      modes: {
        base: contextModes(),
        visible: save === 'dex' ? contextModes(true) : undefined,
        mental: psychicDefenses ? contextModes(false, 'charmed') : undefined,
        visibleMental: psychicDefenses && save === 'dex' ? contextModes(true, 'charmed') : undefined,
      },
    }];
  }));
  const rerolls = combat.history.flatMap(record => {
    const window = record.geniusSaveWindow;
    if (!window?.open || record.purpose !== 'save' || record.target ||
        (window.dc !== null && savePassed(record, window.dc)) ||
        record.rows[0]?.dice.length !== (record.mode === 'normal' ? 1 : 2)) return [];
    return [{id: record.id, save: window.save, name: record.name, nameEn: record.nameEn, dice: record.rows[0].dice,
      total: record.total, mode: record.mode, bonus: record.rows[0].bonus,
      minimum: record.d20Minimum ?? 1, restoreBalance: !!record.restoreBalanceId}];
  });
  const latest = combat.history.find(record => record.purpose === 'save' && record.geniusSaveWindow && !record.target);
  return {
    blocked: character.life_status === 'dead', modifierLimit: saveModifierLimit,
    psychicDefenses, restoreBalance: desktopCheckContext(character, combat).restoreBalance,
    tidesArmed: tidesReady(character, combat, 'save'), minimum: tranceMinimum(character, combat),
    options, rerolls, latest: latest && { id: latest.id, name: latest.name, nameEn: latest.nameEn, total: latest.total },
  };
}
