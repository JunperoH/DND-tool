export const TOOL_PROFICIENCY_GEAR_IDS = ['disguise-kit', 'forgery-kit', 'herbalism-kit', 'poisoners-kit'] as const;
export const VEHICLE_PROFICIENCIES = [
  {id:'vehicles-land',name_zh:'陆上载具',name_en:'Vehicles (land)'},
  {id:'vehicles-water',name_zh:'水上载具',name_en:'Vehicles (water)'},
] as const;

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
  artificer: ['thieves-tools', 'tinkers-tools'],
  druid: ['herbalism-kit'],
  rogue: ['thieves-tools'],
}

export function classToolIds(classId: string, classIndex: number): string[] {
  return classId === 'druid' && classIndex > 0 ? [] : CLASS_FIXED_TOOLS[classId] ?? []
}

export function fixedBackgroundToolIds(backgroundId: string): string[] {
  return BACKGROUND_FIXED_TOOLS[backgroundId] ?? []
}

export function fixedClassToolIds(classIds: string[]): string[] {
  return [...new Set(
    classIds.flatMap(classToolIds),
  )]
}
