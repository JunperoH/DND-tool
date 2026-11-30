export type RuleReferenceKind = 'spell' | 'feature' | 'feat' | 'equipment' | 'condition' | 'basic' | 'monster';

export const adventuringGearSubgroups = [
  'ammunition',
  'arcane-foci',
  'druidic-foci',
  'equipment-packs',
  'holy-symbols',
  'kits',
  'standard-gear',
] as const;

export interface RuleReferenceIndexEntry {
  kind: RuleReferenceKind;
  id: string;
  name_en: string;
  name_zh: string | null;
  source: string | null;
  level: number | null;
  group_id?: string | null;
  group_name_en?: string | null;
  group_name_zh?: string | null;
  subgroup_id?: string | null;
  subgroup_name_en?: string | null;
  subgroup_name_zh?: string | null;
  keywords?: string | null;
  cr?: number | null;
}

export interface RuleReferenceDetail extends RuleReferenceIndexEntry {
  description_zh: string | null;
  description_en: string | null;
  casting_time?: string;
  range?: string;
  components?: string | null;
  material?: string | null;
  duration?: string;
  concentration?: number;
  ritual?: number;
  higher_level_zh?: string | null;
  higher_level_en?: string | null;
  armor_class?: number | null;
  damage_dice?: string | null;
  damage_type_id?: string | null;
  weight?: number | null;
  creature_type?: string;
  size?: string;
  stat_block_json?: string;
  stat_block_zh_json?: string | null;
  rarity?: string | null;
  attunement?: string | null;
  max_charges?: number | null;
  recharge?: string | null;
}
