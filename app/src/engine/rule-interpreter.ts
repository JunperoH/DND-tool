import {
  ABILITY_KEYS,
  type AbilityKey,
  type AbilityScores,
  type RuleEffectData,
  type RuleGrantData,
  abilityModifier,
  parseJson,
} from './types.js';

export type RuleGrantCategory =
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

export type RuleEffectCategory =
  | 'ability'
  | 'armor_class'
  | 'speed'
  | 'hit_points'
  | 'initiative'
  | 'skill'
  | 'spell_slots'
  | 'resource';

export type RuleRelationStatus =
  | 'applied'
  | 'skipped'
  | 'deferred'
  | 'unsupported';

export interface SelectedRuleOptionData {
  choiceId: string;
  optionType: string;
  optionId: string;
  ownerType?: string;
  ownerId?: string;
  classId?: string;
  level?: number;
  metadataJson?: string | null;
}

export interface RuleSourceData {
  ownerType: string;
  ownerId: string;
  ownerLevel: number;
  grants?: RuleGrantData[];
  effects?: RuleEffectData[];
}

export interface RuleEvaluationContext {
  totalLevel: number;
  classLevels: Record<string, number>;
  abilityScores: AbilityScores;
  proficiencyBonus: number;
  activeIds?: Iterable<string>;
  selectedOptions?: SelectedRuleOptionData[];
  equippedTags?: Iterable<string>;
}

export interface RuleDiagnostic {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  relationKind: 'grant' | 'effect';
  relationId: number;
  ownerType: string;
  ownerId: string;
}

export interface InterpretedRuleGrant {
  relation: RuleGrantData;
  category: RuleGrantCategory | null;
  canonicalId: string | null;
  status: RuleRelationStatus;
  reason: string | null;
  prepared: boolean;
  spellcastingSource: string | null;
}

export interface InterpretedRuleEffect {
  relation: RuleEffectData;
  category: RuleEffectCategory;
  status: RuleRelationStatus;
  reason: string | null;
  rawValue: string | number | null;
  resolvedValue: number | string | null;
  requiredLevel: number;
  bonusGroup: string | null;
}

export interface RuleStatValue {
  numeric: number | null;
  text: string[];
  effectIds: number[];
}

export interface RuleInterpretation {
  grants: InterpretedRuleGrant[];
  effects: InterpretedRuleEffect[];
  stats: Record<string, RuleStatValue>;
  features: string[];
  spells: Array<{
    id: string;
    prepared: boolean;
    spellcastingSource: string | null;
    grantOwnerType: string;
    grantOwnerId: string;
  }>;
  skillProficiencies: string[];
  armorProficiencies: string[];
  weaponProficiencies: string[];
  toolProficiencies: string[];
  languages: string[];
  conditions: string[];
  resistances: string[];
  visions: string[];
  sizes: string[];
  capabilities: string[];
  diagnostics: RuleDiagnostic[];
}

const ABILITY_NAMES: Record<string, AbilityKey> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

const SPELL_ID_ALIASES: Record<string, string> = {
  'crusaders-mantle': 'crusader-mantle',
  'melfs-acid-arrow': 'acid-arrow',
};

const RACIAL_TRAIT_ID_ALIASES: Record<string, string> = {
  'artificers-lore': 'artificer-lore',
  'dwarven-tool-proficiency': 'tool-proficiency',
  'halfelf-fey-ancestry': 'fey-ancestry',
};

const SKILL_ID_ALIASES: Record<string, string> = {
  sleightofhand: 'sleight-of-hand',
  animalhandling: 'animal-handling',
};

const PROFICIENCY_PREFIXES = {
  skill: 'ID_PROFICIENCY_SKILL_',
  armor: 'ID_PROFICIENCY_ARMOR_PROFICIENCY_',
  weapon: 'ID_PROFICIENCY_WEAPON_PROFICIENCY_',
  tool: 'ID_PROFICIENCY_TOOL_PROFICIENCY_',
} as const;

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

export function ruleSlug(value: string): string {
  return value
    .replace(/[’']/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function stripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

function normalizeProficiency(
  grantedId: string,
): { category: RuleGrantCategory; id: string } | null {
  if (grantedId.startsWith(PROFICIENCY_PREFIXES.skill)) {
    const raw = ruleSlug(stripPrefix(grantedId, PROFICIENCY_PREFIXES.skill));
    return {
      category: 'skill_proficiency',
      id: SKILL_ID_ALIASES[raw] ?? raw,
    };
  }

  if (grantedId.startsWith(PROFICIENCY_PREFIXES.armor)) {
    const raw = ruleSlug(stripPrefix(grantedId, PROFICIENCY_PREFIXES.armor));
    const armorAliases: Record<string, string> = {
      'light-armor': 'light',
      'medium-armor': 'medium',
      'heavy-armor': 'heavy',
      shields: 'shields',
    };
    return {
      category: 'armor_proficiency',
      id: armorAliases[raw] ?? raw,
    };
  }

  const weaponPrefix = grantedId.startsWith('ID_ALE_PROFICIENCY_WEAPON_PROFICIENCY_')
    ? 'ID_ALE_PROFICIENCY_WEAPON_PROFICIENCY_'
    : PROFICIENCY_PREFIXES.weapon;
  if (grantedId.startsWith(weaponPrefix)) {
    const raw = ruleSlug(stripPrefix(grantedId, weaponPrefix));
    const weaponAliases: Record<string, string> = {
      'crossbow-hand': 'crossbow-hand',
    };
    return {
      category: 'weapon_proficiency',
      id: weaponAliases[raw] ?? raw,
    };
  }

  if (grantedId.startsWith(PROFICIENCY_PREFIXES.tool)) {
    return {
      category: 'tool_proficiency',
      id: ruleSlug(stripPrefix(grantedId, PROFICIENCY_PREFIXES.tool)),
    };
  }

  return null;
}

export function normalizeRuleGrant(
  grant: Pick<RuleGrantData, 'granted_type' | 'granted_id'>,
): { category: RuleGrantCategory; id: string } | null {
  const type = grant.granted_type.toLowerCase();
  const rawId = grant.granted_id;

  if (type === 'spell') {
    const slug = ruleSlug(stripPrefix(rawId, 'ID_PHB_SPELL_'));
    return { category: 'spell', id: SPELL_ID_ALIASES[slug] ?? slug };
  }
  if (type === 'proficiency') return normalizeProficiency(rawId);
  if (type === 'language') {
    return {
      category: 'language',
      id: ruleSlug(stripPrefix(rawId, 'ID_LANGUAGE_')),
    };
  }
  if (type === 'racial trait') {
    const slug = ruleSlug(stripPrefix(rawId, 'ID_RACIAL_TRAIT_'));
    return {
      category: 'feature',
      id: RACIAL_TRAIT_ID_ALIASES[slug] ?? slug,
    };
  }
  if (type === 'class_feature' || type === 'feat') {
    return { category: 'feature', id: rawId };
  }
  if (type === 'archetype feature') {
    return {
      category: 'feature_marker',
      id: ruleSlug(stripPrefix(rawId, 'ID_WOTC_PHB_ARCHETYPE_FEATURE_')),
    };
  }
  if (type === 'condition') {
    return {
      category: 'condition',
      id: ruleSlug(stripPrefix(rawId, 'ID_INTERNAL_CONDITION_')),
    };
  }
  if (type === 'vision') {
    return {
      category: 'vision',
      id: ruleSlug(stripPrefix(rawId, 'ID_VISION_')),
    };
  }
  if (type === 'size') {
    return {
      category: 'size',
      id: ruleSlug(stripPrefix(rawId, 'ID_SIZE_')),
    };
  }
  if (type === 'grants') {
    const stripped = rawId
      .replace(/^ID_INTERNAL_GRANTS?_/, '')
      .replace(/^ID_INTERNAL_/, '');
    return { category: 'capability', id: ruleSlug(stripped) };
  }
  return null;
}

export function classifyRuleEffectTarget(target: string | null): RuleEffectCategory {
  const normalized = String(target ?? '').toLowerCase();
  if (normalized in ABILITY_NAMES) return 'ability';
  if (normalized === 'initiative') return 'initiative';
  if (normalized === 'hp'
      || normalized.includes(':hp')
      || normalized.includes('hp:')) {
    return 'hit_points';
  }
  if (normalized === 'ac'
      || normalized.startsWith('ac:')
      || normalized.includes(':ac')) {
    return 'armor_class';
  }
  if (normalized.startsWith('innate speed')) return 'speed';
  if (normalized.includes('spellcasting:slots:')) return 'spell_slots';
  if (/^(acrobatics|animal handling|arcana|athletics|deception|history|insight|intimidation|investigation|medicine|nature|perception|performance|persuasion|religion|sleight of hand|stealth|survival):/.test(normalized)) {
    return 'skill';
  }
  return 'resource';
}

function optionActiveAliases(option: SelectedRuleOptionData): string[] {
  const aliases = [
    option.optionId,
    ruleSlug(option.optionId),
  ];
  const upper = ruleSlug(option.optionId).replace(/-/g, '_').toUpperCase();
  aliases.push(
    `ID_RACIAL_TRAIT_${upper}`,
    `ID_ARCHETYPE_FEATURE_${upper}`,
    `ID_PROFICIENCY_${upper}`,
  );
  const metadata = parseJson<Record<string, unknown>>(option.metadataJson, {});
  for (const key of ['matched_support_id', 'support_id', 'rule_id']) {
    if (typeof metadata[key] === 'string') aliases.push(metadata[key]);
  }
  return aliases;
}

function splitTopLevel(value: string, separators: string[]): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  let index = 0;
  while (index < value.length) {
    const char = value[index];
    if (char === '(') depth += 1;
    if (char === ')') depth = Math.max(depth - 1, 0);
    if (depth === 0) {
      const separator = separators.find((candidate) =>
        value.startsWith(candidate, index));
      if (separator) {
        parts.push(value.slice(start, index));
        index += separator.length;
        start = index;
        continue;
      }
    }
    index += 1;
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function removeOuterParentheses(value: string): string {
  let current = value.trim();
  while (current.startsWith('(') && current.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < current.length; i += 1) {
      if (current[i] === '(') depth += 1;
      if (current[i] === ')') depth -= 1;
      if (depth === 0 && i < current.length - 1) {
        wrapsAll = false;
        break;
      }
    }
    if (!wrapsAll) break;
    current = current.slice(1, -1).trim();
  }
  return current;
}

type RequirementResult = {
  met: boolean | null;
  reason: string | null;
};

function evaluateRequirementExpression(
  expression: string,
  activeIds: Set<string>,
  stats: Record<string, RuleStatValue>,
): RequirementResult {
  let value = removeOuterParentheses(expression.trim());
  if (!value) return { met: true, reason: null };

  const andParts = splitTopLevel(value, [',', '&&']);
  if (andParts.length > 1) {
    const results = andParts.map((part) =>
      evaluateRequirementExpression(part, activeIds, stats));
    if (results.some((result) => result.met === false)) {
      return {
        met: false,
        reason: results.find((result) => result.met === false)?.reason ?? null,
      };
    }
    if (results.some((result) => result.met === null)) {
      return {
        met: null,
        reason: results.find((result) => result.met === null)?.reason ?? null,
      };
    }
    return { met: true, reason: null };
  }

  const orParts = splitTopLevel(value, ['||', '|']);
  if (orParts.length > 1) {
    const results = orParts.map((part) =>
      evaluateRequirementExpression(part, activeIds, stats));
    if (results.some((result) => result.met === true)) {
      return { met: true, reason: null };
    }
    if (results.some((result) => result.met === null)) {
      return {
        met: null,
        reason: results.find((result) => result.met === null)?.reason ?? null,
      };
    }
    return {
      met: false,
      reason: results.map((result) => result.reason).filter(Boolean).join(' 或 '),
    };
  }

  if (value.startsWith('!')) {
    const inner = evaluateRequirementExpression(value.slice(1), activeIds, stats);
    return {
      met: inner.met === null ? null : !inner.met,
      reason: inner.met === null
        ? inner.reason
        : `排除条件 ${value.slice(1)}${inner.met ? ' 已激活' : ' 未激活'}`,
    };
  }

  value = removeOuterParentheses(value);
  if (value.startsWith('[') && value.endsWith(']')) {
    const statRequirement = value.slice(1, -1);
    const match = statRequirement.match(/^(.*):(-?\d+(?:\.\d+)?)$/);
    if (!match) {
      return { met: null, reason: `无法解析统计项条件 ${value}` };
    }
    const stat = stats[match[1]];
    if (!stat || stat.numeric === null) {
      return { met: null, reason: `统计项 ${match[1]} 尚不可用` };
    }
    const minimum = Number(match[2]);
    return {
      met: stat.numeric >= minimum,
      reason: `${match[1]} ${stat.numeric} < ${minimum}`,
    };
  }

  const met = activeIds.has(value) || activeIds.has(ruleSlug(value));
  return {
    met,
    reason: met ? null : `未激活 ${value}`,
  };
}

export function relationCondition(
  conditionJson: string | null,
  activeIds: Set<string>,
  stats: Record<string, RuleStatValue>,
): RequirementResult {
  if (!conditionJson) return { met: true, reason: null };
  const condition = parseJson<Record<string, unknown> | null>(conditionJson, null);
  if (!condition) return { met: null, reason: 'condition_json 不是有效 JSON' };
  if (typeof condition.requirements !== 'string' || !condition.requirements.trim()) {
    return { met: true, reason: null };
  }
  return evaluateRequirementExpression(condition.requirements, activeIds, stats);
}

function sourceLevelFor(
  sources: RuleSourceData[],
  ownerType: string,
  ownerId: string,
): number {
  return sources.find(
    (source) => source.ownerType === ownerType && source.ownerId === ownerId,
  )?.ownerLevel ?? 0;
}

function resolveEffectValue(
  value: string | number | null,
  context: RuleEvaluationContext,
  stats: Record<string, RuleStatValue>,
): number | string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);

  const abilityMatch = trimmed.match(
    /^(strength|dexterity|constitution|intelligence|wisdom|charisma):(modifier|score)$/,
  );
  if (abilityMatch) {
    const key = ABILITY_NAMES[abilityMatch[1]];
    return abilityMatch[2] === 'modifier'
      ? abilityModifier(context.abilityScores[key])
      : context.abilityScores[key];
  }
  if (trimmed === 'proficiency') return context.proficiencyBonus;
  if (trimmed === 'proficiency:half:up') {
    return Math.ceil(context.proficiencyBonus / 2);
  }
  if (trimmed === 'proficiency:half:down') {
    return Math.floor(context.proficiencyBonus / 2);
  }
  if (trimmed === 'level') return context.totalLevel;
  if (trimmed.startsWith('level:')) {
    return context.classLevels[ruleSlug(trimmed.slice('level:'.length))] ?? 0;
  }
  const referenced = stats[trimmed];
  if (referenced?.numeric !== null && referenced?.numeric !== undefined) {
    return referenced.numeric;
  }
  if (['acid', 'cold', 'fire', 'lightning', 'poison'].includes(
    trimmed.toLowerCase(),
  )) {
    return trimmed;
  }
  return null;
}

function equipmentConditionMet(
  equipped: unknown,
  equippedTags: Set<string> | null,
): RequirementResult {
  if (typeof equipped !== 'string' || !equipped.trim()) {
    return { met: true, reason: null };
  }
  if (!equippedTags) {
    return { met: null, reason: `需要装备上下文：${equipped}` };
  }
  const requirements = equipped.split(',').map((part) => part.trim()).filter(Boolean);
  for (const requirement of requirements) {
    const negated = requirement.startsWith('!');
    const tag = negated ? requirement.slice(1) : requirement;
    const wildcardIndex = tag.indexOf(':any');
    const isWildcard = wildcardIndex >= 0;
    const prefix = isWildcard ? tag.slice(0, wildcardIndex + 1) : tag;
    const present = isWildcard
      ? [...equippedTags].some((active) =>
          active === tag
          || (active.startsWith(prefix) && !active.endsWith(':none]')))
      : equippedTags.has(tag);
    if ((!negated && !present) || (negated && present)) {
      return { met: false, reason: `装备条件不满足：${requirement}` };
    }
  }
  return { met: true, reason: null };
}

function aggregateStat(
  target: string,
  effects: InterpretedRuleEffect[],
): RuleStatValue {
  const applied = effects.filter(
    (effect) => effect.status === 'applied' && effect.relation.target === target,
  );
  const effectIds = applied.map((effect) => effect.relation.id);
  const text = unique(
    applied
      .map((effect) => effect.resolvedValue)
      .filter((value): value is string => typeof value === 'string'),
  );
  const numericEffects = applied.filter(
    (effect): effect is InterpretedRuleEffect & { resolvedValue: number } =>
      typeof effect.resolvedValue === 'number',
  );

  if (numericEffects.length === 0) {
    return { numeric: null, text, effectIds };
  }

  if (target === 'innate speed'
      || target.endsWith(':range')
      || target.endsWith(':dice size')
      || target.endsWith('dice:size')
      || target === 'breath-weapon:dice size') {
    return {
      numeric: Math.max(...numericEffects.map((effect) => effect.resolvedValue)),
      text,
      effectIds,
    };
  }

  const alternativeGroups = new Map<string, number[]>();
  let total = 0;
  for (const effect of numericEffects) {
    const group = effect.bonusGroup;
    if (group === 'ability' || group?.endsWith(':ability')) {
      const values = alternativeGroups.get(group) ?? [];
      values.push(effect.resolvedValue);
      alternativeGroups.set(group, values);
    } else {
      total += effect.resolvedValue;
    }
  }
  for (const values of alternativeGroups.values()) {
    total += Math.max(...values);
  }
  return { numeric: total, text, effectIds };
}

function addDiagnostic(
  diagnostics: RuleDiagnostic[],
  source: RuleSourceData,
  relation: RuleGrantData | RuleEffectData,
  relationKind: 'grant' | 'effect',
  severity: RuleDiagnostic['severity'],
  code: string,
  message: string,
) {
  diagnostics.push({
    severity,
    code,
    message,
    relationKind,
    relationId: relation.id,
    ownerType: source.ownerType,
    ownerId: source.ownerId,
  });
}

export function interpretRuleSources(
  sources: RuleSourceData[],
  context: RuleEvaluationContext,
): RuleInterpretation {
  const activeIds = new Set<string>();
  for (const id of context.activeIds ?? []) {
    activeIds.add(id);
    activeIds.add(ruleSlug(id));
  }
  for (const source of sources) {
    activeIds.add(source.ownerId);
    activeIds.add(ruleSlug(source.ownerId));
  }
  for (const option of context.selectedOptions ?? []) {
    if (option.optionType === 'college') continue;
    for (const alias of optionActiveAliases(option)) activeIds.add(alias);
  }
  if (Object.keys(context.classLevels).length > 1) {
    activeIds.add('ID_INTERNAL_GRANT_MULTICLASS');
  }

  for (const source of sources) {
    for (const grant of source.grants ?? []) {
      const condition = parseJson<Record<string, unknown>>(grant.condition_json, {});
      if (!condition.requirements && grant.level <= source.ownerLevel) {
        activeIds.add(grant.granted_id);
        activeIds.add(ruleSlug(grant.granted_id));
      }
    }
  }

  const diagnostics: RuleDiagnostic[] = [];
  const grants: InterpretedRuleGrant[] = [];
  const seenGrants = new Set<string>();
  const emptyStats: Record<string, RuleStatValue> = {};

  for (const source of sources) {
    for (const grant of source.grants ?? []) {
      const normalized = normalizeRuleGrant(grant);
      const metadata = parseJson<Record<string, unknown>>(grant.condition_json, {});
      let status: RuleRelationStatus = 'applied';
      let reason: string | null = null;

      if (grant.level > source.ownerLevel) {
        status = 'skipped';
        reason = `需要等级 ${grant.level}，当前来源等级 ${source.ownerLevel}`;
      } else {
        const condition = relationCondition(grant.condition_json, activeIds, emptyStats);
        if (condition.met === false) {
          status = 'skipped';
          reason = condition.reason;
        } else if (condition.met === null) {
          status = 'deferred';
          reason = condition.reason;
        }
      }

      if (!normalized) {
        status = 'unsupported';
        reason = `不支持的授予类型 ${grant.granted_type}`;
        addDiagnostic(
          diagnostics,
          source,
          grant,
          'grant',
          'error',
          'unsupported_grant_type',
          reason,
        );
      }

      if (status === 'applied' && normalized) {
        const dedupeKey = `${normalized.category}:${normalized.id}`;
        if (seenGrants.has(dedupeKey)) {
          status = 'skipped';
          reason = `已由其他来源授予 ${normalized.id}`;
          addDiagnostic(
            diagnostics,
            source,
            grant,
            'grant',
            'info',
            'duplicate_grant_suppressed',
            reason,
          );
        } else {
          seenGrants.add(dedupeKey);
          activeIds.add(grant.granted_id);
          activeIds.add(normalized.id);
        }
      }

      grants.push({
        relation: grant,
        category: normalized?.category ?? null,
        canonicalId: normalized?.id ?? null,
        status,
        reason,
        prepared: metadata.prepared === 'true' || metadata.prepared === true,
        spellcastingSource: typeof metadata.spellcasting === 'string'
          ? metadata.spellcasting
          : null,
      });
    }
  }

  const effects: InterpretedRuleEffect[] = [];
  const equippedTags = context.equippedTags
    ? new Set(context.equippedTags)
    : null;

  for (const source of sources) {
    for (const effect of source.effects ?? []) {
      const payload = parseJson<Record<string, unknown> | null>(
        effect.value_json,
        null,
      );
      const payloadLevel = payload && Number.isFinite(Number(payload.level))
        ? Number(payload.level)
        : 0;
      const requiredLevel = Math.max(effect.level, payloadLevel);
      const category = classifyRuleEffectTarget(effect.target);
      let status: RuleRelationStatus = 'applied';
      let reason: string | null = null;
      let rawValue: string | number | null = null;

      if (effect.effect_type !== 'stat' || effect.operation !== 'add') {
        status = 'unsupported';
        reason = `不支持的效果 ${effect.effect_type}/${effect.operation}`;
      } else if (!effect.target) {
        status = 'unsupported';
        reason = '效果缺少 target';
      } else if (!payload || !('value' in payload)) {
        status = 'unsupported';
        reason = 'value_json 缺少 value';
      } else {
        rawValue = typeof payload.value === 'number' || typeof payload.value === 'string'
          ? payload.value
          : null;
      }

      if (status === 'applied' && requiredLevel > source.ownerLevel) {
        status = 'skipped';
        reason = `需要等级 ${requiredLevel}，当前来源等级 ${source.ownerLevel}`;
      }

      if (status === 'applied') {
        const condition = relationCondition(effect.condition_json, activeIds, {});
        if (condition.met === false) {
          status = 'skipped';
          reason = condition.reason;
        } else if (condition.met === null) {
          status = 'deferred';
          reason = condition.reason;
        }
      }

      if (status === 'applied') {
        const equipment = equipmentConditionMet(payload?.equipped, equippedTags);
        if (equipment.met === false) {
          status = 'skipped';
          reason = equipment.reason;
        } else if (equipment.met === null) {
          status = 'deferred';
          reason = equipment.reason;
        }
      }

      if (status === 'unsupported') {
        addDiagnostic(
          diagnostics,
          source,
          effect,
          'effect',
          'error',
          'unsupported_effect',
          reason ?? '未知效果',
        );
      }

      effects.push({
        relation: effect,
        category,
        status,
        reason,
        rawValue,
        resolvedValue: null,
        requiredLevel,
        bonusGroup: payload && typeof payload.bonus === 'string'
          ? payload.bonus
          : null,
      });
    }
  }

  let stats: Record<string, RuleStatValue> = {};
  for (let pass = 0; pass <= effects.length; pass += 1) {
    let changed = false;
    for (const effect of effects) {
      if (effect.status !== 'applied' || effect.resolvedValue !== null) continue;
      const resolved = resolveEffectValue(effect.rawValue, context, stats);
      if (resolved !== null) {
        effect.resolvedValue = resolved;
        changed = true;
      }
    }

    const targets = unique(
      effects
        .filter((effect) => effect.status === 'applied' && effect.relation.target)
        .map((effect) => effect.relation.target!),
    );
    const nextStats = Object.fromEntries(
      targets.map((target) => [target, aggregateStat(target, effects)]),
    );
    if (JSON.stringify(nextStats) !== JSON.stringify(stats)) changed = true;
    stats = nextStats;
    if (!changed) break;
  }

  for (const effect of effects) {
    if (effect.status === 'applied' && effect.resolvedValue === null) {
      effect.status = 'deferred';
      effect.reason = `无法在当前上下文解析值 ${String(effect.rawValue)}`;
      addDiagnostic(
        diagnostics,
        sources.find(
          (source) =>
            source.ownerType === effect.relation.owner_type
            && source.ownerId === effect.relation.owner_id,
        ) ?? {
          ownerType: effect.relation.owner_type,
          ownerId: effect.relation.owner_id,
          ownerLevel: sourceLevelFor(
            sources,
            effect.relation.owner_type,
            effect.relation.owner_id,
          ),
        },
        effect.relation,
        'effect',
        'warning',
        'effect_value_deferred',
        effect.reason,
      );
    }
  }

  stats = Object.fromEntries(
    unique(
      effects
        .filter((effect) => effect.status === 'applied' && effect.relation.target)
        .map((effect) => effect.relation.target!),
    ).map((target) => [target, aggregateStat(target, effects)]),
  );

  const appliedGrants = grants.filter(
    (grant): grant is InterpretedRuleGrant & {
      category: RuleGrantCategory;
      canonicalId: string;
    } => grant.status === 'applied'
      && grant.category !== null
      && grant.canonicalId !== null,
  );
  const idsByCategory = (category: RuleGrantCategory) =>
    unique(
      appliedGrants
        .filter((grant) => grant.category === category)
        .map((grant) => grant.canonicalId),
    );
  const conditions = idsByCategory('condition');

  return {
    grants,
    effects,
    stats,
    features: idsByCategory('feature'),
    spells: appliedGrants
      .filter((grant) => grant.category === 'spell')
      .map((grant) => ({
        id: grant.canonicalId,
        prepared: grant.prepared,
        spellcastingSource: grant.spellcastingSource,
        grantOwnerType: grant.relation.owner_type,
        grantOwnerId: grant.relation.owner_id,
      })),
    skillProficiencies: idsByCategory('skill_proficiency'),
    armorProficiencies: idsByCategory('armor_proficiency'),
    weaponProficiencies: idsByCategory('weapon_proficiency'),
    toolProficiencies: idsByCategory('tool_proficiency'),
    languages: idsByCategory('language'),
    conditions,
    resistances: conditions
      .filter((id) => id.startsWith('damage-resistance-'))
      .map((id) => id.slice('damage-resistance-'.length)),
    visions: idsByCategory('vision'),
    sizes: idsByCategory('size'),
    capabilities: idsByCategory('capability'),
    diagnostics,
  };
}

export function abilityBonusesFromInterpretation(
  interpretation: RuleInterpretation,
  ownerTypes?: string[],
  ownerIds?: string[],
): Partial<Record<AbilityKey, number>> {
  const allowedTypes = ownerTypes ? new Set(ownerTypes) : null;
  const allowedIds = ownerIds ? new Set(ownerIds) : null;
  const result: Partial<Record<AbilityKey, number>> = {};
  for (const effect of interpretation.effects) {
    if (effect.status !== 'applied'
        || effect.category !== 'ability'
        || typeof effect.resolvedValue !== 'number') {
      continue;
    }
    if (allowedTypes && !allowedTypes.has(effect.relation.owner_type)) continue;
    if (allowedIds && !allowedIds.has(effect.relation.owner_id)) continue;
    const key = ABILITY_NAMES[String(effect.relation.target).toLowerCase()];
    if (!ABILITY_KEYS.includes(key)) continue;
    result[key] = (result[key] ?? 0) + effect.resolvedValue;
  }
  return result;
}
