import type { RuleReferenceIndexEntry } from '../../shared/rule-reference'
import { equipmentCategoryLabel } from './equipment-categories'

export interface RuleDirectoryLabel {
  id: string
  en: string
  zh: string
  order?: number
}

const equipmentCategoryAliases: Record<string, string> = {
  'artisan-s-tools': 'artisans-tools',
  heavy: 'heavy-armor',
  light: 'light-armor',
  'martial-melee': 'martial-melee-weapons',
  'martial-ranged': 'martial-ranged-weapons',
  medium: 'medium-armor',
  shield: 'shields',
  'simple-melee': 'simple-melee-weapons',
  'simple-ranged': 'simple-ranged-weapons',
}

const other = { id: 'other', en: 'Other', zh: '其他', order: 1 }
const general = { id: 'general', en: 'General', zh: '通用', order: 1 }
const baseClass = { id: 'base', en: 'Base class features', zh: '基础职业特性', order: -1 }

function titleFromId(id: string) {
  return id.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, letter => letter.toUpperCase())
}

function equipmentGroup(value: string): RuleDirectoryLabel {
  const id = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || value
  const en = value === id ? titleFromId(id) : value
  const labelId = equipmentCategoryAliases[id] ?? id
  const label = equipmentCategoryLabel(labelId)
  return { id, en, zh: label === labelId ? en : label }
}

function spellCircle(level: number): RuleDirectoryLabel {
  return level === 0
    ? { id: '0', zh: '戏法', en: 'Cantrips', order: level }
    : { id: String(level), zh: `${level}环`, en: `Level ${level}`, order: level }
}

export function ruleDirectoryPath(entry: RuleReferenceIndexEntry): RuleDirectoryLabel[] {
  switch (entry.kind) {
    case 'spell':
      return [entry.level === null ? { ...other, order: Number.POSITIVE_INFINITY } : spellCircle(entry.level)]
    case 'feature':
      return [
        entry.group_id ? {
          id: entry.group_id,
          en: entry.group_name_en || titleFromId(entry.group_id),
          zh: entry.group_name_zh || entry.group_name_en || titleFromId(entry.group_id),
        } : other,
        entry.subgroup_id ? {
          id: entry.subgroup_id,
          en: entry.subgroup_name_en || titleFromId(entry.subgroup_id),
          zh: entry.subgroup_name_zh || entry.subgroup_name_en || titleFromId(entry.subgroup_id),
        } : baseClass,
      ]
    case 'equipment':
      return [
        entry.group_id ? equipmentGroup(entry.group_id) : other,
        entry.subgroup_id ? equipmentGroup(entry.subgroup_id) : general,
      ]
    default:
      return []
  }
}
