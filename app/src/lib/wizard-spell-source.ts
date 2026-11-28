import type { CharacterRecord } from './api'

export function savedWizardSpellSources(spells: CharacterRecord['spells'] = []): Record<string, string> {
  return Object.fromEntries(spells.flatMap(spell => {
    const source = spell.spellcasting_source?.trim().toLowerCase()
    return source ? [[spell.spell_id, source]] : []
  }))
}

export function wizardSpellSource(eligible: readonly string[], saved?: string): string | undefined {
  if (saved && eligible.includes(saved)) return saved
  return eligible.length === 1 ? eligible[0] : undefined
}
