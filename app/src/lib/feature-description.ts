export type FeatureDescriptionBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'table'; headers: string[]; rows: string[][] }

type FeatureTableKind = 'class-level' | 'spell-level'

interface LevelMarker {
  level: number
  source: 'class' | 'spell' | 'unknown'
}

const CHINESE_NUMERALS: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}

function parseLevelMarker(value: string): LevelMarker | null {
  const normalized = value.trim()
  const numericSpellLevel = normalized.match(/^([1-9])\s*环$/)
  if (numericSpellLevel) return { level: Number(numericSpellLevel[1]), source: 'spell' }

  const chineseSpellLevel = normalized.match(/^([一二三四五六七八九])环$/)
  if (chineseSpellLevel) {
    return { level: CHINESE_NUMERALS[chineseSpellLevel[1]], source: 'spell' }
  }

  const ordinalLevel = normalized.match(/^([1-9])(?:st|nd|rd|th)$/i)
  if (ordinalLevel) return { level: Number(ordinalLevel[1]), source: 'unknown' }
  return null
}

function inferTableKind(featureId: string, markers: LevelMarker[]): FeatureTableKind {
  if (markers.some((marker) => marker.source === 'spell')) return 'spell-level'
  return /psionic-spells|clockwork-magic|oath-spells|circle-spells|domain-spells/i.test(featureId)
    ? 'class-level'
    : 'spell-level'
}

function ordinal(value: number): string {
  if (value === 1) return '1st'
  if (value === 2) return '2nd'
  if (value === 3) return '3rd'
  return `${value}th`
}

function levelLabel(level: number, locale: 'zh' | 'en', kind: FeatureTableKind): string {
  if (locale === 'zh') return kind === 'class-level' ? `${level}级` : `${level}环`
  return `${ordinal(level)} ${kind === 'class-level' ? 'level' : 'level spell'}`
}

function tableHeaders(locale: 'zh' | 'en', kind: FeatureTableKind): [string, string] {
  if (locale === 'zh') return [kind === 'class-level' ? '职业等级' : '法术环位', '法术']
  return [kind === 'class-level' ? 'Class Level' : 'Spell Level', 'Spells']
}

function tidyCell(value: string): string {
  return value
    .replace(/([A-Za-z)'’])(?=[\u3400-\u9fff])/g, '$1、')
    .replace(/\s*[,，]\s*/g, '、')
    .replace(/、{2,}/g, '、')
    .trim()
}

function isRedundantTableLabel(value: string): boolean {
  return /^(?:扩展法术列表|法术环位|法术环阶|法术|灵能法术|expanded spell list|psionic spells|sorcerer level|spells)$/i.test(value.trim())
}

function paragraphBlocks(lines: string[]): FeatureDescriptionBlock[] {
  return lines
    .map((line) => line.trim())
    .filter((line) => line && !isRedundantTableLabel(line))
    .map((text) => ({ kind: 'paragraph' as const, text }))
}

function parseLineTable(
  description: string,
  featureId: string,
  locale: 'zh' | 'en',
): FeatureDescriptionBlock[] | null {
  const lines = description.replace(/\r/g, '').split('\n').map((line) => line.trim())
  const markerEntries = lines
    .map((line, index) => ({ index, marker: parseLevelMarker(line) }))
    .filter((entry): entry is { index: number; marker: LevelMarker } => entry.marker !== null)
  if (markerEntries.length < 2) return null

  const kind = inferTableKind(featureId, markerEntries.map((entry) => entry.marker))
  const rowValues = markerEntries.map((entry, index) => {
    const nextIndex = markerEntries[index + 1]?.index ?? lines.length
    return lines.slice(entry.index + 1, nextIndex).filter(Boolean)
  })
  if (rowValues.some((values) => values.length === 0)) return null

  const prefix = lines.slice(0, markerEntries[0].index).filter(Boolean)
  const valueCount = rowValues[0].length
  const isMatrix = valueCount > 1
    && valueCount <= 6
    && rowValues.every((values) => values.length === valueCount)
    && prefix.length >= valueCount
  const defaultHeaders = tableHeaders(locale, kind)

  if (isMatrix) {
    const matrixHeaders = prefix.slice(-valueCount)
    const prose = prefix.slice(0, -valueCount)
    return [
      ...paragraphBlocks(prose),
      {
        kind: 'table',
        headers: [defaultHeaders[0], ...matrixHeaders],
        rows: markerEntries.map((entry, index) => [
          levelLabel(entry.marker.level, locale, kind),
          ...rowValues[index].map(tidyCell),
        ]),
      },
    ]
  }

  return [
    ...paragraphBlocks(prefix),
    {
      kind: 'table',
      headers: defaultHeaders,
      rows: markerEntries.map((entry, index) => [
        levelLabel(entry.marker.level, locale, kind),
        tidyCell(rowValues[index].join('、')),
      ]),
    },
  ]
}

function inlineLevelMarkers(description: string): Array<{
  index: number
  end: number
  marker: LevelMarker
}> {
  const pattern = /(?:^|\s)(?:([1-9])\s*环|([一二三四五六七八九])环|([1-9])(?:st|nd|rd|th)(?!-level))(?=\s)/gi
  const markers: Array<{ index: number; end: number; marker: LevelMarker }> = []
  let match: RegExpExecArray | null
  while ((match = pattern.exec(description)) !== null) {
    const level = match[1]
      ? Number(match[1])
      : match[2]
        ? CHINESE_NUMERALS[match[2]]
        : Number(match[3])
    markers.push({
      index: match.index,
      end: pattern.lastIndex,
      marker: { level, source: match[1] || match[2] ? 'spell' : 'unknown' },
    })
  }
  return markers
}

function tidyInlinePrefix(value: string): string {
  const headerStart = value.search(/(?:[^。！？.!?]{0,80}expanded spells\s+)?法术环阶\s+法术|法术环位\s+法术|psionic spells\s+sorcerer level\s+spells/i)
  return (headerStart >= 0 ? value.slice(0, headerStart) : value).trim()
}

function parseInlineTable(
  description: string,
  featureId: string,
  locale: 'zh' | 'en',
): FeatureDescriptionBlock[] | null {
  const markers = inlineLevelMarkers(description)
  if (markers.length < 2) return null
  const kind = inferTableKind(featureId, markers.map((entry) => entry.marker))
  const headers = tableHeaders(locale, kind)
  const rows = markers.map((entry, index) => {
    const end = markers[index + 1]?.index ?? description.length
    return [
      levelLabel(entry.marker.level, locale, kind),
      tidyCell(description.slice(entry.end, end)),
    ]
  })
  if (rows.some((row) => !row[1])) return null

  const prefix = tidyInlinePrefix(description.slice(0, markers[0].index))
  return [
    ...(prefix ? [{ kind: 'paragraph' as const, text: prefix }] : []),
    { kind: 'table', headers, rows },
  ]
}

export function parseFeatureDescription(
  description: string,
  featureId: string,
  locale: 'zh' | 'en',
): FeatureDescriptionBlock[] {
  const normalized = description.trim()
  if (!normalized) return []
  return parseLineTable(normalized, featureId, locale)
    ?? parseInlineTable(normalized, featureId, locale)
    ?? paragraphBlocks(normalized.replace(/\r/g, '').split(/\n{2,}|\n/))
}
