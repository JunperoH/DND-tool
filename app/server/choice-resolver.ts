import type { Database } from 'sql.js';
import { queryAll, queryOne } from './db.js';

export interface ChoiceResolutionContext {
  maxSpellLevel?: number;
  excludeOptionIds?: string[];
  enabledSources?: string[];
}

export interface ResolvedChoiceOption {
  choice_id: string;
  option_type: string;
  option_id: string;
  name_en: string | null;
  name_zh: string | null;
  sort_order: number;
  is_default: number;
  metadata_json: string | null;
}

export interface ChoiceResolution {
  source: 'static' | 'dynamic';
  status: 'resolved' | 'missing_data' | 'unsupported';
  option_count: number;
  warnings: string[];
}

export interface ChoiceResolutionResult {
  choice: Record<string, unknown>;
  resolution: ChoiceResolution;
  options: ResolvedChoiceOption[];
}

type EntityRow = Record<string, unknown>;

const ABILITY_NAMES = [
  ['str', 'Strength', '力量'],
  ['dex', 'Dexterity', '敏捷'],
  ['con', 'Constitution', '体质'],
  ['int', 'Intelligence', '智力'],
  ['wis', 'Wisdom', '感知'],
  ['cha', 'Charisma', '魅力'],
] as const;

const CLASS_NAMES: Record<string, string> = {
  Barbarian: 'barbarian',
  Bard: 'bard',
  Cleric: 'cleric',
  Druid: 'druid',
  Fighter: 'fighter',
  Monk: 'monk',
  Paladin: 'paladin',
  Ranger: 'ranger',
  Rogue: 'rogue',
  Sorcerer: 'sorcerer',
  Warlock: 'warlock',
  Wizard: 'wizard',
  Artificer: 'artificer',
};

function parseObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string' || value.length === 0) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

function metadata(value: Record<string, unknown>): string {
  return JSON.stringify(value);
}

function toOption(
  choiceId: string,
  optionType: string,
  row: EntityRow,
  sortOrder: number,
  extra: Record<string, unknown> = {},
): ResolvedChoiceOption {
  return {
    choice_id: choiceId,
    option_type: optionType,
    option_id: String(row.id),
    name_en: row.name_en == null ? null : String(row.name_en),
    name_zh: row.name_zh == null ? null : String(row.name_zh),
    sort_order: sortOrder,
    is_default: Number(row.is_default ?? 0),
    metadata_json: metadata(extra),
  };
}

function sortAndNumber(options: ResolvedChoiceOption[]): ResolvedChoiceOption[] {
  return options
    .sort((left, right) => {
      const leftName = left.name_en ?? left.option_id;
      const rightName = right.name_en ?? right.option_id;
      return leftName.localeCompare(rightName, 'en');
    })
    .map((option, index) => ({ ...option, sort_order: index }));
}

function abilityOptions(
  choiceId: string,
  abilityIds: readonly string[],
): ResolvedChoiceOption[] {
  return ABILITY_NAMES
    .filter(([id]) => abilityIds.includes(id))
    .map(([id, nameEn, nameZh], index) => ({
      choice_id: choiceId,
      option_type: 'ability_score',
      option_id: id,
      name_en: nameEn,
      name_zh: nameZh,
      sort_order: index,
      is_default: 0,
      metadata_json: metadata({ ability_id: id }),
    }));
}

function abilityIdsFromSupports(supports: string): string[] {
  const ids = ABILITY_NAMES
    .filter(([, nameEn]) => supports.toLowerCase().includes(nameEn.toLowerCase()))
    .map(([id]) => id);
  return ids.length > 0 ? ids : ABILITY_NAMES.map(([id]) => id);
}

function entityOptions(
  db: Database,
  choiceId: string,
  optionType: string,
  sql: string,
  params: unknown[] = [],
  extra: (row: EntityRow) => Record<string, unknown> = () => ({}),
): ResolvedChoiceOption[] {
  return sortAndNumber(
    queryAll(db, sql, params).map((row, index) =>
      toOption(choiceId, optionType, row, index, extra(row))),
  );
}

function resolveAbilityScoreChoice(
  choice: EntityRow,
  filter: Record<string, unknown>,
): ResolvedChoiceOption[] {
  const choiceId = String(choice.id);
  const supports = String(filter.supports ?? '');
  if (choice.owner_id === 'half-elf') {
    return abilityOptions(choiceId, ['str', 'dex', 'con', 'int', 'wis']);
  }
  return abilityOptions(choiceId, abilityIdsFromSupports(supports));
}

function resolveClassFeatureChoice(
  db: Database,
  choice: EntityRow,
  filter: Record<string, unknown>,
): ResolvedChoiceOption[] {
  const choiceId = String(choice.id);
  const supports = String(filter.supports ?? '');
  const group = supports.includes('Eldritch Invocation')
    ? 'Eldritch Invocation'
    : supports.includes('Metamagic')
      ? 'Metamagic'
      : supports.includes('Fighting Style')
        ? 'Fighting Style'
        : choice.owner_id === 'additional-fighting-style'
          ? 'Fighting Style'
          : null;
  if (!group) return [];
  const supportTokens = supports.split(',').map((token) => token.trim());
  const supportedClassId = Object.entries(CLASS_NAMES)
    .find(([name]) => supportTokens.includes(name))?.[1];
  const owner = queryOne(
    db,
    `SELECT class_id FROM class_features WHERE id = ?`,
    [choice.owner_id],
  );
  const classId = supportedClassId
    ?? (owner?.class_id == null ? null : String(owner.class_id));
  return entityOptions(
    db,
    choiceId,
    'class_feature',
    `SELECT MIN(id) AS id, name_en, MAX(name_zh) AS name_zh
     FROM class_features
     WHERE name_en LIKE ?
       AND (? IS NULL OR class_id = ?)
     GROUP BY name_en
     ORDER BY name_en`,
    [`${group}:%`, classId, classId],
    () => ({ group }),
  );
}

function supportTokens(value: unknown): string[] {
  return String(value ?? '')
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
}

function resolveArchetypeFeatureChoice(
  db: Database,
  choice: EntityRow,
  filter: Record<string, unknown>,
): ResolvedChoiceOption[] {
  const requiredSupports = supportTokens(filter.supports);
  if (requiredSupports.length === 0) return [];

  const candidates = queryAll(db, `
    SELECT o.option_id AS id,
           COALESCE(o.name_en, f.name_en) AS name_en,
           COALESCE(o.name_zh, f.name_zh) AS name_zh,
           o.metadata_json
    FROM feature_choice_options o
    JOIN class_features f ON f.id = o.option_id
    WHERE o.option_type = 'class_feature'
    ORDER BY o.option_id
  `);
  const unique = new Map<string, EntityRow>();
  for (const candidate of candidates) {
    const optionMetadata = parseObject(candidate.metadata_json);
    const availableSupports = Array.isArray(optionMetadata.supports)
      ? optionMetadata.supports.map((token) => String(token).trim().toLowerCase())
      : supportTokens(optionMetadata.supports);
    if (!requiredSupports.every((token) => availableSupports.includes(token))) {
      continue;
    }
    unique.set(String(candidate.id), candidate);
  }

  return sortAndNumber([...unique.values()].map((row, index) =>
    toOption(
      String(choice.id),
      'class_feature',
      row,
      index,
      {
        supports: requiredSupports,
      },
    )));
}

function resolveFeatFeatureChoice(
  db: Database,
  choice: EntityRow,
): ResolvedChoiceOption[] {
  const choiceId = String(choice.id);
  if (choice.owner_id === 'resilient') {
    return abilityOptions(choiceId, ABILITY_NAMES.map(([id]) => id));
  }
  if (choice.owner_id === 'magic-initiate' || choice.owner_id === 'ritual-caster') {
    return entityOptions(
      db,
      choiceId,
      'class',
      `SELECT id, name_en, name_zh
       FROM classes
       WHERE spellcasting_type IN ('full', 'pact')
       ORDER BY name_en`,
      [],
      () => ({ spellcasting_choice: String(choice.owner_id) }),
    );
  }
  return [];
}

function resolveLanguageChoice(
  db: Database,
  choice: EntityRow,
  supports: string,
): ResolvedChoiceOption[] {
  const types = ['Standard', 'Exotic'].filter((type) =>
    supports.toLowerCase().includes(type.toLowerCase()));
  const where = types.length > 0
    ? `WHERE type IN (${types.map(() => '?').join(', ')})`
    : '';
  return entityOptions(
    db,
    String(choice.id),
    'language',
    `SELECT id, name_en, name_zh, type
     FROM languages
     ${where}
     ORDER BY type, name_en`,
    types,
    (row) => ({ language_type: row.type }),
  );
}

function normalized(value: unknown): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function explicitProficiencyOptions(
  db: Database,
  choiceId: string,
  supports: string,
): ResolvedChoiceOption[] {
  const ids = supports
    .split('|')
    .map((value) => value.trim())
    .filter((value) => value.startsWith('ID_PROFICIENCY_'));
  if (ids.length === 0) return [];

  const candidates = [
    ...queryAll(db, `SELECT id, name_en, name_zh, 'skill' AS option_type FROM skills`),
    ...queryAll(db, `
      SELECT id, name_en, name_zh, category, 'equipment' AS option_type
      FROM equipment
      WHERE category IN ('tools', 'weapon')
    `),
  ];

  const matches = candidates.filter((candidate) => {
    const candidateNames = [candidate.id, candidate.name_en].map(normalized);
    return ids.some((rawId) => {
      const suffix = normalized(
        rawId
          .replace('ID_PROFICIENCY_TOOL_PROFICIENCY_', '')
          .replace('ID_PROFICIENCY_SKILL_', '')
          .replace('ID_PROFICIENCY_', ''),
      );
      return candidateNames.some((name) => name === suffix);
    });
  });

  return sortAndNumber(matches.map((row, index) =>
    toOption(
      choiceId,
      String(row.option_type),
      row,
      index,
      { ...(row.category ? {category:row.category} : {}),
        matched_support_id: ids.find((id) => normalized(id).endsWith(normalized(row.name_en))) },
    )));
}

function resolveProficiencyChoice(
  db: Database,
  choice: EntityRow,
  supports: string,
): ResolvedChoiceOption[] {
  const choiceId = String(choice.id);
  const explicit = explicitProficiencyOptions(db, choiceId, supports);
  if (explicit.length > 0) return explicit;

  const lower = supports.toLowerCase();
  const includeSkills = lower.includes('skill');
  const requestedToolCategories = [
    ["artisan's tools", "Artisan's Tools"],
    ['artisan tools', "Artisan's Tools"],
    ['gaming set', 'Gaming Sets'],
    ['musical instrument', 'Musical Instrument'],
  ]
    .filter(([needle]) => lower.includes(needle))
    .map(([, category]) => category);
  const toolCategories = [...new Set(requestedToolCategories)];
  const includeTools =
    lower.includes('tool')
    || lower.includes('gaming set')
    || lower.includes('musical instrument');
  const includeWeapons = lower.includes('weapon');
  const options: ResolvedChoiceOption[] = [];

  if (includeSkills) {
    options.push(...entityOptions(
      db,
      choiceId,
      'skill',
      `SELECT id, name_en, name_zh, ability_id FROM skills ORDER BY name_en`,
      [],
      (row) => ({ ability_id: row.ability_id }),
    ));
  }
  if (includeTools) {
    const categoryWhere = toolCategories.length > 0
      ? `AND tool_category IN (${toolCategories.map(() => '?').join(', ')})`
      : '';
    options.push(...entityOptions(
      db,
      choiceId,
      'equipment',
      `SELECT id, name_en, name_zh, tool_category
       FROM equipment
       WHERE category = 'tools'
         ${categoryWhere}
       ORDER BY name_en`,
      toolCategories,
      (row) => ({ category: 'tools', tool_category: row.tool_category }),
    ));
  }
  if (includeWeapons) {
    options.push(...entityOptions(
      db,
      choiceId,
      'equipment',
      `SELECT id, name_en, name_zh, subcategory
       FROM equipment
       WHERE category = 'weapon'
       ORDER BY name_en`,
      [],
      (row) => ({ category: 'weapon', subcategory: row.subcategory }),
    ));
  }
  return sortAndNumber(options);
}

function resolveRacialTraitChoice(
  db: Database,
  choice: EntityRow,
): ResolvedChoiceOption[] {
  const choiceId = String(choice.id);
  if (choice.owner_id === 'draconic-ancestry') {
    return entityOptions(
      db,
      choiceId,
      'race_trait',
      `SELECT id, name_en, name_zh
       FROM race_traits
       WHERE id LIKE 'draconic-ancestry-%'
       ORDER BY name_en`,
      [],
      () => ({ group: 'Draconic Ancestry' }),
    );
  }
  if (choice.owner_id === 'half-elf') {
    return abilityOptions(choiceId, ['str', 'dex', 'con', 'int', 'wis']);
  }
  if (choice.owner_id === 'variant-human') {
    return abilityOptions(choiceId, ABILITY_NAMES.map(([id]) => id));
  }
  return [];
}

function classIdsFromSupports(supports: string): string[] {
  return Object.entries(CLASS_NAMES)
    .filter(([name]) => new RegExp(`\\b${name}\\b`, 'i').test(supports))
    .map(([, id]) => id);
}

function maxSpellLevelFromSlots(
  db: Database,
  casterType: 'full' | 'tertiary',
  classLevel: number,
): number {
  const row = queryOne(
    db,
    `SELECT slots_json FROM spell_slots WHERE caster_type = ? AND level = ?`,
    [casterType, Math.min(20, Math.max(1, classLevel))],
  );
  if (!row || typeof row.slots_json !== 'string') return 0;
  try {
    const slots = JSON.parse(row.slots_json) as unknown;
    if (!Array.isArray(slots)) return 0;
    for (let index = slots.length - 1; index >= 0; index -= 1) {
      if (Number(slots[index]) > 0) return index + 1;
    }
  } catch {
    return 0;
  }
  return 0;
}

function resolveSpellChoice(
  db: Database,
  choice: EntityRow,
  filter: Record<string, unknown>,
  context: ChoiceResolutionContext,
): ResolvedChoiceOption[] {
  const choiceId = String(choice.id);
  const supports = String(filter.supports ?? '');
  const spellcasting = String(filter.spellcasting ?? '');
  const ownerId = String(choice.owner_id);
  const choiceName = String(choice.name_en);

  if (ownerId === 'illusion--improved-minor-illusion--lvl2') {
    return entityOptions(
      db,
      choiceId,
      'spell',
      `SELECT id, name_en, name_zh, level, school_id, attack_type
       FROM spells WHERE id = 'minor-illusion'`,
      [],
      (row) => ({
        level: row.level,
        school_id: row.school_id,
        forced_default: true,
      }),
    ).map((option) => ({ ...option, is_default: 1 }));
  }

  let classIds = classIdsFromSupports(supports);
  const isArcaneTrickster = spellcasting === 'Arcane Trickster';
  const isEldritchKnight = spellcasting === 'Eldritch Knight';
  if ((isArcaneTrickster || isEldritchKnight) && classIds.length === 0) {
    classIds = ['wizard'];
  }

  let exactLevel: number | null = null;
  let minLevel = 1;
  let maxLevel: number | null = null;
  const explicitLevels = [...supports.matchAll(/(?:^|[,(|\s])([0-9])(?=$|[),|\s])/g)]
    .map((match) => Number(match[1]));
  const usesSlotLimit = supports.includes('$(spellcasting:slots)');

  if (usesSlotLimit) {
    const derived = maxSpellLevelFromSlots(
      db,
      isArcaneTrickster || isEldritchKnight ? 'tertiary' : 'full',
      Number(choice.level ?? 1),
    );
    maxLevel = context.maxSpellLevel == null
      ? derived
      : Math.min(9, Math.max(0, context.maxSpellLevel));
    minLevel = explicitLevels.includes(0) ? 0 : 1;
  } else if (explicitLevels.length > 0) {
    exactLevel = explicitLevels[0];
  } else if (/cantrip/i.test(choiceName)) {
    exactLevel = 0;
  }

  const unrestrictedTertiary =
    (isArcaneTrickster || isEldritchKnight)
    && /\bWizard\b/.test(supports.replace('$(spellcasting:list)', ''));
  const restrictedSchools = isArcaneTrickster
    ? ['enchantment', 'illusion']
    : isEldritchKnight
      ? ['abjuration', 'evocation']
      : [];

  const joins: string[] = [];
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (classIds.length > 0) {
    joins.push(`JOIN spell_lists sl
      ON sl.spell_id = s.id
     AND sl.owner_type = 'class'
     AND sl.access_type = 'class_list'`);
    conditions.push(`sl.owner_id IN (${classIds.map(() => '?').join(', ')})`);
    params.push(...classIds);
  }
  if (exactLevel != null) {
    conditions.push('s.level = ?');
    params.push(exactLevel);
  } else if (maxLevel != null) {
    conditions.push('s.level BETWEEN ? AND ?');
    params.push(minLevel, maxLevel);
  }
  if (restrictedSchools.length > 0 && !unrestrictedTertiary) {
    conditions.push(`s.school_id IN (${restrictedSchools.map(() => '?').join(', ')})`);
    params.push(...restrictedSchools);
  }
  const supportedSchools = [
    'abjuration', 'conjuration', 'divination', 'enchantment',
    'evocation', 'illusion', 'necromancy', 'transmutation',
  ].filter((school) => new RegExp(`\\b${school}\\b`, 'i').test(supports));
  if (supportedSchools.length > 0) {
    conditions.push(`s.school_id IN (${supportedSchools.map(() => '?').join(', ')})`);
    params.push(...supportedSchools);
  }
  if (supports.includes('Spell Attack')) {
    conditions.push('s.attack_type IS NOT NULL');
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const options = entityOptions(
    db,
    choiceId,
    'spell',
    `SELECT DISTINCT s.id, s.name_en, s.name_zh, s.level, s.school_id, s.attack_type
     FROM spells s
     ${joins.join('\n')}
     ${where}
     ORDER BY s.level, s.name_en`,
    params,
    (row) => ({
      level: row.level,
      school_id: row.school_id,
      attack_type: row.attack_type,
      class_ids: classIds,
      spellcasting,
    }),
  );
  const defaultRef = normalized(filter.default);
  if (!defaultRef) return options;
  return options.map((option) => {
    const isDefault = [option.option_id, option.name_en]
      .some((value) => defaultRef.endsWith(normalized(value)));
    return isDefault ? { ...option, is_default: 1 } : option;
  });
}

function resolveDynamicOptions(
  db: Database,
  choice: EntityRow,
  context: ChoiceResolutionContext,
): { options: ResolvedChoiceOption[]; status: ChoiceResolution['status']; warnings: string[] } {
  const filter = parseObject(choice.option_filter_json);
  const supports = String(filter.supports ?? '');
  const choiceType = String(choice.choice_type);
  let options: ResolvedChoiceOption[];
  const warnings: string[] = [];

  switch (choiceType) {
    case 'Ability Score Improvement':
      options = resolveAbilityScoreChoice(choice, filter);
      break;
    case 'Class Feature':
      options = resolveClassFeatureChoice(db, choice, filter);
      break;
    case 'Archetype Feature':
      options = resolveArchetypeFeatureChoice(db, choice, filter);
      break;
    case 'Companion':
      if (choice.owner_id === 'beast-master--ranger-companion--lvl3'
          && queryOne(db, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='monsters'")) {
        options = queryAll(db, `SELECT id, name_en, name_zh, size, cr
            FROM monsters WHERE creature_type='beast' AND swarm=0
            AND size IN ('Tiny','Small','Medium') AND cr<=0.25 ORDER BY name_en, id`)
          .map((row, index) => toOption(String(choice.id), 'companion', row, index, {
            size: row.size, cr: row.cr, catalog: 'srd2014',
          }));
        break;
      }
      return {
        options: [],
        status: 'missing_data',
        warnings: ['当前 PHB 规则库没有野兽属性表，无法可靠解析游侠伙伴候选。'],
      };
    case 'Feat':
      options = entityOptions(
        db,
        String(choice.id),
        'feat',
        `SELECT id, name_en, name_zh, prerequisite_en, prerequisite_zh
         FROM feats ORDER BY name_en`,
        [],
        (row) => ({
          prerequisite_en: row.prerequisite_en,
          prerequisite_zh: row.prerequisite_zh,
        }),
      );
      warnings.push('专长先决条件需要结合角色属性、熟练项和施法能力继续校验。');
      break;
    case 'Feat Feature':
      options = resolveFeatFeatureChoice(db, choice);
      break;
    case 'Language':
      options = resolveLanguageChoice(db, choice, supports);
      break;
    case 'Proficiency':
      options = resolveProficiencyChoice(db, choice, supports);
      break;
    case 'Racial Trait':
      options = resolveRacialTraitChoice(db, choice);
      break;
    case 'Spell':
      options = resolveSpellChoice(db, choice, filter, context);
      break;
    default:
      return {
        options: [],
        status: 'unsupported',
        warnings: [`尚未实现动态选择类型：${choiceType}`],
      };
  }

  if (options.length === 0) {
    return {
      options,
      status: 'unsupported',
      warnings: [`选择 ${String(choice.id)} 没有解析出候选项。`],
    };
  }
  return { options, status: 'resolved', warnings };
}

function staticOptions(db: Database, choiceId: string): ResolvedChoiceOption[] {
  return queryAll(
    db,
    `SELECT choice_id, option_type, option_id, name_en, name_zh,
            sort_order, is_default, metadata_json
     FROM feature_choice_options
     WHERE choice_id = ?
     ORDER BY sort_order, option_id`,
    [choiceId],
  ).map((row) => ({
    choice_id: String(row.choice_id),
    option_type: String(row.option_type),
    option_id: String(row.option_id),
    name_en: row.name_en == null ? null : String(row.name_en),
    name_zh: row.name_zh == null ? null : String(row.name_zh),
    sort_order: Number(row.sort_order),
    is_default: Number(row.is_default),
    metadata_json: row.metadata_json == null ? null : String(row.metadata_json),
  }));
}

const SOURCE_TABLE_BY_OPTION_TYPE: Record<string, string> = {
  background: 'backgrounds',
  class: 'classes',
  class_feature: 'class_features',
  feat: 'feats',
  race: 'races',
  race_trait: 'race_traits',
  spell: 'spells',
  subclass: 'subclasses',
  subrace: 'subraces',
};

function filterOptionsBySource(
  db: Database,
  options: ResolvedChoiceOption[],
  enabledSources: readonly string[],
): ResolvedChoiceOption[] {
  const enabled = new Set(enabledSources);
  const idsByTable = new Map<string, Set<string>>();
  return options.filter((option) => {
    const table = SOURCE_TABLE_BY_OPTION_TYPE[option.option_type.toLowerCase()];
    if (!table) return true;
    let ids = idsByTable.get(table);
    if (!ids) {
      ids = new Set(
        queryAll(db, `SELECT id, source FROM ${table}`)
          .filter((row) => enabled.has(String(row.source)) || (table === 'spells' && row.id === 'silvery-barbs'))
          .map((row) => String(row.id)),
      );
      idsByTable.set(table, ids);
    }
    return ids.has(option.option_id);
  });
}

export function resolveChoiceOptions(
  db: Database,
  choiceId: string,
  context: ChoiceResolutionContext = {},
): ChoiceResolutionResult | null {
  const choice = queryOne(
    db,
    `SELECT * FROM feature_choices WHERE id = ?`,
    [choiceId],
  );
  if (!choice) return null;

  const staticResult = staticOptions(db, choiceId);
  let source: ChoiceResolution['source'] = 'static';
  let status: ChoiceResolution['status'] = 'resolved';
  let warnings: string[] = [];
  let options = staticResult;

  if (options.length === 0) {
    source = 'dynamic';
    const dynamic = resolveDynamicOptions(db, choice, context);
    options = dynamic.options;
    status = dynamic.status;
    warnings = dynamic.warnings;
  } else if (String(choice.choice_type) === 'Class Feature') {
    const dynamic = resolveDynamicOptions(db, choice, context);
    if (dynamic.status === 'resolved') {
      const merged = new Map(options.map((option) => [option.option_id, option]));
      for (const option of dynamic.options) merged.set(option.option_id, option);
      options = sortAndNumber([...merged.values()]);
    }
  }

  if (context.enabledSources) {
    options = filterOptionsBySource(db, options, context.enabledSources);
  }

  const excluded = new Set(context.excludeOptionIds ?? []);
  if (excluded.size > 0) {
    options = options.filter((option) => !excluded.has(option.option_id));
  }

  return {
    choice,
    resolution: {
      source,
      status,
      option_count: options.length,
      warnings,
    },
    options,
  };
}
