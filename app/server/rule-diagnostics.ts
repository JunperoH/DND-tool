import type { Database } from 'sql.js';
import { queryAll } from './db.js';

type RuleEffectCategory =
  | 'ability'
  | 'armor_class'
  | 'speed'
  | 'hit_points'
  | 'initiative'
  | 'skill'
  | 'spell_slots'
  | 'resource';

interface RuleGrantData {
  id: number;
  owner_type: string;
  owner_id: string;
  granted_type: string;
  granted_id: string;
  level: number;
  optional: number;
  condition_json: string | null;
}

interface RuleEffectData {
  id: number;
  owner_type: string;
  owner_id: string;
  effect_type: string;
  target: string | null;
  operation: string;
  value_json: string | null;
  condition_json: string | null;
  level: number;
  priority: number;
}

type NormalizedGrant = {
  category:
    | 'feature'
    | 'feature_marker'
    | 'spell'
    | 'skill_proficiency'
    | 'armor_proficiency'
    | 'weapon_proficiency'
    | 'tool_proficiency'
    | 'language'
    | 'condition'
    | 'vision'
    | 'size'
    | 'capability';
  id: string;
};

function ruleSlug(value: string): string {
  return value
    .replace(/[’']/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function normalizeRuleGrant(grant: RuleGrantData): NormalizedGrant | null {
  const type = grant.granted_type.toLowerCase();
  const raw = grant.granted_id;
  const strip = (prefix: string) => raw.startsWith(prefix)
    ? raw.slice(prefix.length)
    : raw;
  if (type === 'spell') {
    const aliases: Record<string, string> = {
      'crusaders-mantle': 'crusader-mantle',
      'melfs-acid-arrow': 'acid-arrow',
    };
    const id = ruleSlug(strip('ID_PHB_SPELL_'));
    return { category: 'spell', id: aliases[id] ?? id };
  }
  if (type === 'language') {
    return { category: 'language', id: ruleSlug(strip('ID_LANGUAGE_')) };
  }
  if (type === 'racial trait') {
    const aliases: Record<string, string> = {
      'artificers-lore': 'artificer-lore',
      'dwarven-tool-proficiency': 'tool-proficiency',
      'halfelf-fey-ancestry': 'fey-ancestry',
    };
    const id = ruleSlug(strip('ID_RACIAL_TRAIT_'));
    return { category: 'feature', id: aliases[id] ?? id };
  }
  if (type === 'class_feature' || type === 'feat') return { category: 'feature', id: raw };
  if (type === 'archetype feature') {
    return { category: 'feature_marker', id: ruleSlug(raw) };
  }
  if (type === 'condition') return { category: 'condition', id: ruleSlug(raw) };
  if (type === 'vision') return { category: 'vision', id: ruleSlug(raw) };
  if (type === 'size') return { category: 'size', id: ruleSlug(raw) };
  if (type === 'grants') return { category: 'capability', id: ruleSlug(raw) };
  if (type !== 'proficiency') return null;

  const proficiencyPrefixes = [
    ['ID_PROFICIENCY_SKILL_', 'skill_proficiency'],
    ['ID_PROFICIENCY_ARMOR_PROFICIENCY_', 'armor_proficiency'],
    ['ID_PROFICIENCY_WEAPON_PROFICIENCY_', 'weapon_proficiency'],
    ['ID_ALE_PROFICIENCY_WEAPON_PROFICIENCY_', 'weapon_proficiency'],
    ['ID_PROFICIENCY_TOOL_PROFICIENCY_', 'tool_proficiency'],
  ] as const;
  const match = proficiencyPrefixes.find(([prefix]) => raw.startsWith(prefix));
  if (!match) return null;
  const id = ruleSlug(raw.slice(match[0].length));
  const aliases: Record<string, string> = {
    'light-armor': 'light',
    'medium-armor': 'medium',
    'heavy-armor': 'heavy',
  };
  return { category: match[1], id: aliases[id] ?? id };
}

function classifyRuleEffectTarget(target: string | null): RuleEffectCategory {
  const value = String(target ?? '').toLowerCase();
  if (['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'].includes(value)) return 'ability';
  if (value === 'initiative') return 'initiative';
  if (value === 'hp' || value.includes(':hp') || value.includes('hp:')) return 'hit_points';
  if (value === 'ac' || value.startsWith('ac:') || value.includes(':ac')) return 'armor_class';
  if (value.startsWith('innate speed')) return 'speed';
  if (value.includes('spellcasting:slots:')) return 'spell_slots';
  if (/^(acrobatics|animal handling|arcana|athletics|deception|history|insight|intimidation|investigation|medicine|nature|perception|performance|persuasion|religion|sleight of hand|stealth|survival):/.test(value)) return 'skill';
  return 'resource';
}

interface AuditIssue {
  relationKind: 'grant' | 'effect';
  relationId: number;
  ownerType: string;
  ownerId: string;
  code: string;
  message: string;
}

export interface RuleDatabaseAudit {
  totals: {
    grants: number;
    effects: number;
    classifiedEffects: number;
  };
  grantTypes: Record<string, number>;
  effectCategories: Record<RuleEffectCategory, number>;
  invalidGrantTargets: AuditIssue[];
  unsupportedEffects: AuditIssue[];
  malformedPayloads: AuditIssue[];
  duplicateGrants: number;
  duplicateEffects: number;
  ready: boolean;
}

function countBy<T extends string>(values: T[]): Record<T, number> {
  const result = {} as Record<T, number>;
  for (const value of values) result[value] = (result[value] ?? 0) + 1;
  return result;
}

function entityIds(db: Database, table: string): Set<string> {
  return new Set(
    queryAll(db, `SELECT id FROM ${table}`).map((row) => String(row.id)),
  );
}

function grantTargetExists(
  grant: RuleGrantData,
  normalized: NormalizedGrant | null,
  lookups: {
    spells: Set<string>;
    languages: Set<string>;
    raceTraits: Set<string>;
    classFeatures: Set<string>;
    feats: Set<string>;
    skills: Set<string>;
    equipment: Set<string>;
  },
): boolean {
  if (!normalized) return false;
  switch (normalized.category) {
    case 'spell':
      return lookups.spells.has(normalized.id);
    case 'language':
      return lookups.languages.has(normalized.id);
    case 'feature':
      if (grant.granted_type === 'feat') return lookups.feats.has(normalized.id);
      return grant.granted_type === 'class_feature'
        ? lookups.classFeatures.has(normalized.id)
        : lookups.raceTraits.has(normalized.id);
    case 'skill_proficiency':
      return lookups.skills.has(normalized.id);
    case 'weapon_proficiency':
      return lookups.equipment.has(normalized.id)
        || ['simple-weapons', 'martial-weapons', 'improvised-weapons'].includes(normalized.id);
    case 'tool_proficiency':
      return lookups.equipment.has(normalized.id);
    case 'armor_proficiency':
    case 'feature_marker':
    case 'condition':
    case 'vision':
    case 'size':
    case 'capability':
      return true;
  }
}

function malformedJson(value: string | null): boolean {
  if (!value) return false;
  try {
    JSON.parse(value);
    return false;
  } catch {
    return true;
  }
}

export function auditRuleDatabase(db: Database): RuleDatabaseAudit {
  const grants = queryAll(
    db,
    `SELECT id, owner_type, owner_id, granted_type, granted_id,
            level, optional, condition_json
     FROM feature_grants
     ORDER BY id`,
  ) as unknown as RuleGrantData[];
  const effects = queryAll(
    db,
    `SELECT id, owner_type, owner_id, effect_type, target, operation,
            value_json, condition_json, level, priority
     FROM rule_effects
     ORDER BY id`,
  ) as unknown as RuleEffectData[];
  const lookups = {
    spells: entityIds(db, 'spells'),
    languages: entityIds(db, 'languages'),
    raceTraits: entityIds(db, 'race_traits'),
    classFeatures: entityIds(db, 'class_features'),
    feats: entityIds(db, 'feats'),
    skills: entityIds(db, 'skills'),
    equipment: entityIds(db, 'equipment'),
  };

  const invalidGrantTargets: AuditIssue[] = [];
  const unsupportedEffects: AuditIssue[] = [];
  const malformedPayloads: AuditIssue[] = [];

  for (const grant of grants) {
    const normalized = normalizeRuleGrant(grant);
    if (!grantTargetExists(grant, normalized, lookups)) {
      invalidGrantTargets.push({
        relationKind: 'grant',
        relationId: grant.id,
        ownerType: grant.owner_type,
        ownerId: grant.owner_id,
        code: normalized ? 'invalid_grant_target' : 'unsupported_grant_type',
        message: normalized
          ? `${grant.granted_type} ${grant.granted_id} 无法映射到 ${normalized.id}`
          : `不支持的授予类型 ${grant.granted_type}`,
      });
    }
    if (malformedJson(grant.condition_json)) {
      malformedPayloads.push({
        relationKind: 'grant',
        relationId: grant.id,
        ownerType: grant.owner_type,
        ownerId: grant.owner_id,
        code: 'malformed_condition_json',
        message: 'condition_json 不是有效 JSON',
      });
    }
  }

  for (const effect of effects) {
    if (effect.effect_type !== 'stat'
        || effect.operation !== 'add'
        || !effect.target) {
      unsupportedEffects.push({
        relationKind: 'effect',
        relationId: effect.id,
        ownerType: effect.owner_type,
        ownerId: effect.owner_id,
        code: 'unsupported_effect',
        message: `${effect.effect_type}/${effect.operation}/${effect.target ?? '(no target)'}`,
      });
    }
    let payload: Record<string, unknown> | null = null;
    try {
      payload = effect.value_json
        ? JSON.parse(effect.value_json) as Record<string, unknown>
        : null;
    } catch {
      // Report below.
    }
    if (!payload
        || !('value' in payload)
        || !['string', 'number'].includes(typeof payload.value)
        || malformedJson(effect.condition_json)) {
      malformedPayloads.push({
        relationKind: 'effect',
        relationId: effect.id,
        ownerType: effect.owner_type,
        ownerId: effect.owner_id,
        code: 'malformed_effect_payload',
        message: 'value_json 或 condition_json 无法解释',
      });
    }
  }

  const duplicateGrants = Number(queryAll(db, `
    SELECT COUNT(*) AS count FROM (
      SELECT owner_type, owner_id, granted_type, granted_id, level,
             COALESCE(source_document_id, '') AS source_document_id
      FROM feature_grants
      GROUP BY owner_type, owner_id, granted_type, granted_id, level,
               COALESCE(source_document_id, '')
      HAVING COUNT(*) > 1
    )
  `)[0]?.count ?? 0);
  const duplicateEffects = Number(queryAll(db, `
    SELECT COUNT(*) AS count FROM (
      SELECT owner_type, owner_id, effect_type, target, operation,
             value_json, level, COALESCE(source_document_id, '') AS source_document_id,
             COALESCE(source_locator, '') AS source_locator
      FROM rule_effects
      GROUP BY owner_type, owner_id, effect_type, target, operation,
               value_json, level, COALESCE(source_document_id, ''),
               COALESCE(source_locator, '')
      HAVING COUNT(*) > 1
    )
  `)[0]?.count ?? 0);
  const effectCategories = countBy(
    effects.map((effect) => classifyRuleEffectTarget(effect.target)),
  ) as Record<RuleEffectCategory, number>;

  return {
    totals: {
      grants: grants.length,
      effects: effects.length,
      classifiedEffects: effects.length - unsupportedEffects.length,
    },
    grantTypes: countBy(grants.map((grant) => grant.granted_type)),
    effectCategories,
    invalidGrantTargets,
    unsupportedEffects,
    malformedPayloads,
    duplicateGrants,
    duplicateEffects,
    ready: invalidGrantTargets.length === 0
      && unsupportedEffects.length === 0
      && malformedPayloads.length === 0
      && duplicateGrants === 0
      && duplicateEffects === 0,
  };
}
