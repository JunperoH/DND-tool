import type { CharacterRecord } from '../shared/character-document.js';
import { classLevel } from '../shared/combat-character.js';
import { clockworkSpellRules, hasClockworkMagic } from '../shared/clockwork-spells.js';
import { psionicAssignments, psionicSpellRules, type BonusSpellRules } from '../shared/psionic-learning.js';
import type { PsionicLearning } from '../shared/psionic-learning-state.js';
import { hasPsionicSpells } from '../shared/psionic-spells.js';
import { SORCERER_SPELL_UNLOCKS } from '../shared/sorcerer-learning-state.js';
import type { CombatState } from '../shared/combat.js';
import { readSpellList } from './routes/spells.js';

function replacementCatalog() {
  const spells = new Map<string, { id: string; name: string; level: number; school: string; classes: string[] }>();
  for (const classId of ['sorcerer', 'warlock', 'wizard']) {
    for (const row of readSpellList({ classId })) {
      const id = String(row.id);
      const spell = spells.get(id) ?? {
        id, name: String(row.name_zh || row.name_en), level: Number(row.level), school: String(row.school_id ?? ''), classes: [],
      };
      spell.classes.push(classId);
      spells.set(id, spell);
    }
  }
  return [...spells.values()];
}

export function desktopSorcererLearning(character: CharacterRecord, sorcerer: CombatState['classState']['sorcerer']) {
  const level = classLevel(character, 'sorcerer');
  if (!level) return undefined;
  const names = new Map(character.spells.map(spell => [spell.spell_id, spell.name_zh || spell.name_en || spell.spell_id]));
  const name = (id: string) => names.get(id) ?? id;
  function grants(rules: BonusSpellRules, learning: PsionicLearning | undefined) {
    const pending = learning?.level === level ? learning.pending : [];
    const allRows = psionicAssignments(learning, rules.table);
    const currentSpells = new Set(allRows.map(row => row.current));
    const catalog = pending.length ? replacementCatalog() : [];
    return {
      pending,
      rows: allRows.filter(row => row.at <= level).map(row => {
        const levels = pending.filter(at => row.at <= at && !learning?.changes.some(change => change.slot === row.spell && change.at > at));
        const candidates = levels.length ? catalog.filter(spell => !currentSpells.has(spell.id) && rules.eligible(row.level, spell)) : [];
        return { ...row, name: name(row.current), levels, candidates: candidates.map(({ id, name, school }) => ({ id, name, school })) };
      }),
    };
  }
  const ordinary = sorcerer.learning;
  return {
    psionic: hasPsionicSpells(character) ? grants(psionicSpellRules, sorcerer.psionic) : undefined,
    clockwork: hasClockworkMagic(character) ? {
      ...grants(clockworkSpellRules, sorcerer.clockwork), manifestation: sorcerer.clockworkManifest,
    } : undefined,
    ordinary: ordinary ? {
      level, maxKnown: SORCERER_SPELL_UNLOCKS.filter(unlock => unlock <= level).length,
      pending: ordinary.pendingLevels, used: ordinary.replacedLevels, review: ordinary.review,
      changes: ordinary.changes.slice(0, 5).map(change => ({ ...change, learned: change.learned.map(name) })),
      reviewSpells: ordinary.review.length ? character.spells.flatMap(spell => spell.sorcerer_review_sources ? [{
        id: spell.spell_id, name: name(spell.spell_id), level: spell.level, source: spell.spellcasting_source?.trim().toLowerCase(),
        sources: spell.sorcerer_review_sources.map(id => {
          const row = character.classes.find(entry => entry.class_id === id);
          return { id, name: row?.class_name_zh || row?.class_name_en || id };
        }),
      }] : []) : [],
    } : undefined,
  };
}
