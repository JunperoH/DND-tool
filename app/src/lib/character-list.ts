import type { CharacterLifeStatus } from '../../shared/character-runtime'

type BilingualName = { zh: string; en: string }

export interface CharacterSummary {
  id: number
  name: string
  player_name: string | null
  race_id: string | null
  class_id: string | null
  level: number
  raceName?: BilingualName
  classNames?: (BilingualName & { id?: string })[]
  nameOrder?: { zh: number; en: number }
  status?: {
    hp: number
    maxHp: number | null
    tempHp: number
    life: CharacterLifeStatus
    concentrationDc: number | null
  }
}

const recentCharacter = 'dnd-sheets:last-character'

export function lastOpenedCharacter(): number {
  try { return Number(localStorage.getItem(recentCharacter)) }
  catch { return 0 }
}

export function rememberOpenedCharacter(id: number) {
  try { localStorage.setItem(recentCharacter, String(id)) }
  catch { /* The library still shows the most recently updated character. */ }
}

export async function loadCharacterList(signal: AbortSignal): Promise<CharacterSummary[]> {
  const response = await fetch('/api/characters?view=status', { signal })
  if (!response.ok) throw new Error(`Character list: ${response.status}`)
  const characters: unknown = await response.json()
  if (!Array.isArray(characters)) throw new Error('Invalid character list')
  return characters
}
