import type { CharacterRecord } from '../../shared/character-document'
import { readCombatState } from '../../shared/combat'
import { isRaging } from '../../shared/combat-character'
import { activeConditions, cannotAct } from '../../shared/conditions'
import { armorSpellIssue } from '../../shared/armor-rules'
import { isWizardPrepared } from '../../shared/wizard-spells'
import { requiresFogSpellTargets } from '../../shared/spell-visible-targets'
import { spellActionIssue } from '../../shared/spell-action'
import { isMarkSpell } from '../../shared/target-mark-state'
import { spellSavingThrow, spellTargetsError } from '../../shared/spell-save-rules'
import type { SpellTargetsChoice } from '../../shared/spell-save-state'
import { castingSources, isDivineMagicGrant, isMagicalSecret, isUnpreparedSpell } from '../../shared/spell-source'
import { isPsionicSpell } from '../../shared/psionic-spells'
import { isClockworkSpell } from '../../shared/clockwork-spells'
import { spellTimingError } from '../../shared/spell-timing'
import { combatSpellMethods } from './combat-costs'
import type { CombatAction } from './combat-presets'
import { isTrackedSummon } from '../../shared/spell-summon-state'
import { isTrackedWard } from '../../shared/spell-ward-state'

export function quickSpellOptions(character: CharacterRecord, action: CombatAction, state = readCombatState(character.combat_state_json)) {
  const { spell } = action
  if (!spell || action.preset || action.unavailable || isMarkSpell(spell.spell_id)) return
  const id = spell.spell_id
  if (spell.casting_origin === 'feature' && !isPsionicSpell(character, id) && !isClockworkSpell(character, id) &&
      !isDivineMagicGrant(character, id) && !isMagicalSecret(character, id)) return
  const level = spell.level ?? 0
  const source = castingSources(character, spell)
  if (source.length !== 1 || source[0] === 'artificer' || (level && (source[0] === 'wizard'
    ? !isWizardPrepared(character, spell.spell_id, 'wizard', state) : isUnpreparedSpell(spell, source[0])))) return
  const time = spell.casting_time ?? ''
  if (!/^1 (action|bonus action|reaction)\b/i.test(time.trim()) || cannotAct(character, state) || isRaging(character, state) ||
      armorSpellIssue(character) || state.classState.druid.shape || activeConditions(character, state).has('charmed') ||
      spellTimingError(state, level, time) || spellActionIssue(state, time, {}) ||
      requiresFogSpellTargets(spell, state) || state.classState.sorcerer.surge?.nextSave?.seconds ||
      (state.classState.sorcerer.surge?.planarPosition && (id === 'dimension-door' || id === 'misty-step'))) return

  const slots = combatSpellMethods(character, spell.spell_id, level, state)
    .filter(slot => level && !slot.psionicSorcery && !slot.shadowDarkness && !slot.wizardCasting)
    .sort((a, b) => a.level - b.level)
  return { spell, slots, defaultSlot: slots.find(slot => slot.remaining > 0) ?? slots[0] }
}

export function tableSpellTargets(character: CharacterRecord, spell: NonNullable<CombatAction['spell']>, zh: boolean) {
  if (spell.spell_id === 'symbol' || spell.spell_id === 'glyph-of-warding' || isTrackedSummon(spell.spell_id) || isTrackedWard(spell.spell_id)) return;
  const save = spellSavingThrow(spell)
  if (!save || (save.selfOnly && !save.hasDamage)) return
  const choice: SpellTargetsChoice = {
    targets: [{ name: save.selfOnly ? character.name : zh ? '桌上目标' : 'Table target', metamagic: false }],
    eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false,
  }
  if (!spellTargetsError(character, spell, undefined, choice)) return choice
}

function slotStorageKey(characterId: number, spellId: string) {
  return `dnd-sheets:cast-slot:${characterId}:${spellId}`
}

export function rememberedSpellSlot(characterId: number, spellId: string) {
  try { return localStorage.getItem(slotStorageKey(characterId, spellId)) || '' }
  catch { return '' }
}

export function rememberSpellSlot(characterId: number, spellId: string, slotId: string) {
  try { localStorage.setItem(slotStorageKey(characterId, spellId), slotId) }
  catch { /* Keep the current choice for this visit. */ }
}
