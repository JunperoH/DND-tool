const BACKGROUND_FIXED_TOOLS: Record<string, string[]> = {
  charlatan: ['disguise-kit', 'forgery-kit'],
  criminal: ['thieves-tools'],
  entertainer: ['disguise-kit'],
  'folk-hero': ['vehicles-land'],
  hermit: ['herbalism-kit'],
  sailor: ['navigators-tools', 'vehicles-water'],
  soldier: ['vehicles-land'],
  urchin: ['disguise-kit', 'thieves-tools'],
}

const CLASS_FIXED_TOOLS: Record<string, string[]> = {
  druid: ['herbalism-kit'],
  rogue: ['thieves-tools'],
}

export function fixedBackgroundToolIds(backgroundId: string): string[] {
  return BACKGROUND_FIXED_TOOLS[backgroundId] ?? []
}

export function fixedClassToolIds(classIds: string[]): string[] {
  return [...new Set(
    classIds.flatMap((classId) => CLASS_FIXED_TOOLS[classId] ?? []),
  )]
}
