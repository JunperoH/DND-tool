import { getCharactersDb, getDnd5eDb, queryAll, queryOne } from './db.js';
import { loadCharacterRecord } from './character-store.js';
import { readCombatState } from '../shared/combat.js';
import { createComputedSnapshot } from '../shared/computed-character.js';
import { adeptReplacementPreview } from '../shared/adept-advancement.js';
import { ADEPT_CHOICE, hasMetamagicAdept } from '../shared/metamagic-points.js';
import { divineAffinityOwner } from '../shared/sorcerer-origin.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { restoredCharacterName, validCharacterNameLength } from '../shared/character-name.js';
import { startingBackgroundCopper } from './background-starting-coins.js';
import { SqlRuleDataProvider } from './character-derivation.js';
import { resolveChoiceOptions } from './choice-resolver.js';
import { attachRuleRelations, attachRuleRelationsToAll } from './rule-relations.js';
import { readSpellList } from './routes/spells.js';
import { readEquipmentList } from './routes/equipment.js';
import { buildCharacter } from '../src/engine/character-builder.js';
import { ABILITY_KEYS, abilityModifier, parseJson, type CharacterInput, type ClassData } from '../src/engine/types.js';
import { applyRacialBonuses, validatePointBuy } from '../src/engine/ability-scores.js';
import { checkAllMulticlassPrereqs } from '../src/engine/multiclass.js';
import { copperToCurrency } from '../src/engine/equipment.js';
import { getCantripCount, getSingleClassSlots, getSpellsKnownCount, getSpellcastingType, SPELLCASTING_ABILITY_MAP } from '../src/engine/spell-slots.js';
import { buildCharacterDocument, prepareLegacyCharacterForEditing, restoreCharacterDocument } from '../src/lib/character-document.js';
import { getDefaultRacialBonuses, getRacialBonusAmounts, raceRequiresSubrace, validateCustomRacialBonuses } from '../src/lib/racial.js';
import { fixedRacialSkillIds, buildClassProficiencyGroups } from '../src/lib/skill-choice-groups.js';
import { TOOL_PROFICIENCY_GEAR_IDS, VEHICLE_PROFICIENCIES } from '../src/lib/fixed-proficiencies.js';
import { EXPANSION_RULE_SOURCES, EXPANSION_SOURCE_DETAILS, RULE_SOURCE_LABELS, RULE_SOURCE_LABELS_EN } from '../src/lib/source-labels.js';
import { savedWizardSpellSources, wizardSpellSource } from '../src/lib/wizard-spell-source.js';
import { isManagedSorcererSpellOwner, sorcererBonusSpells, withoutManagedSorcererSpellChoices } from '../src/lib/sorcerer-bonus-spells.js';
import { hitPointValidation } from '../src/lib/wizard-hit-points.js';
import type { ClassSummary, FeatSummary, FeatureSummary, RaceSummary, RuleChoiceSummary } from '../src/lib/api.js';
import type { FeatureChoice, WizardSnapshot } from '../src/lib/wizard-snapshot.js';
import { abilityImprovementOpportunities, deriveActiveFeatureIds, grantedClassFeatures, isActiveFeatureChoice, isFeatureStepChoice, isOptionalChoice, optionMinimumLevel } from '../src/lib/feature-choice-groups.js';
import { RACE_CHOICE_OWNER_TYPES } from '../src/lib/race-choice-groups.js';
import { characterArmorProficiencies, checkFeatPrerequisites, computeFeatAwareAbilityScores, hasClassSpellcastingCapability } from '../src/lib/feat-prerequisites.js';
import { featPrerequisiteMessage } from '../src/lib/feature-step-locale.js';
import { validateCustomBackground } from '../src/lib/custom-background.js';
import { desktopProficiencyOptions } from './desktop-proficiencies.js';
import { featureRuleBlocks } from './desktop-feature-rules.js';
import { equipmentCategoryLabel, filterEquipmentByCategory, type EquipmentCategoryItem } from '../src/lib/equipment-categories.js';
import { inheritedRaceTraitIds } from '../src/engine/ancestry.js';
import { choiceOptionsForSelections } from '../src/engine/choice-conditions.js';
import { backgroundCollege, STRIXHAVEN_INITIATE, STRIXHAVEN_MASCOT } from '../src/engine/strixhaven.js';

export function ruleRace(raceId: string): RaceSummary | null {
  const db = getDnd5eDb();
  const row = queryOne(db, 'SELECT * FROM races WHERE id=?', [raceId]);
  if (!row) return null;
  return { ...attachRuleRelations(db, row, 'race'), subraces: attachRuleRelationsToAll(db,
    queryAll(db, 'SELECT * FROM subraces WHERE race_id=?', [raceId]), 'subrace') } as unknown as RaceSummary;
}

function sources(draft: WizardSnapshot) {
  return new Set(['phb2014', 'srd2014', ...(draft.enabledExpansionSources ?? EXPANSION_RULE_SOURCES)]);
}

function racialBonuses(draft: WizardSnapshot, race: RaceSummary | null) {
  return draft.racialBonusMode === 'tasha' ? draft.customRacialBonuses
    : race ? getDefaultRacialBonuses(race, draft.subraceId, draft.featureChoices) : [];
}

function grantsDraftDarkness(draft: WizardSnapshot) {
  return draft.classes.some(cls => cls.classId === 'sorcerer' && cls.subclassId === 'shadow-magic' && cls.level >= 3);
}

function spellChoices(draft: WizardSnapshot, classes: ReadonlyMap<string, ClassData>, race: RaceSummary | null, bonusIds: ReadonlySet<string>, shadowDarkness: boolean) {
  const enabled = sources(draft);
  const scores = draft.abilityScoresAreFinal ? draft.baseAbilityScores : applyRacialBonuses(draft.baseAbilityScores, racialBonuses(draft, race));
  return draft.classes.flatMap(wizardClass => {
    const { classId, subclassId, level } = wizardClass;
    const cls = classes.get(classId);
    if (!cls) return [];
    const type = getSpellcastingType(wizardClass, cls);
    if (type === 'none' || type === 'tertiary') return [];
    const cantrips = getCantripCount(classId, level, subclassId);
    const slots = getSingleClassSlots(cls, level, subclassId);
    const maxLevel = slots.reduce((max, count, index) => count > 0 ? index + 1 : max, 0);
    if (!cantrips && !maxLevel) return [];
    const spells = readSpellList({ classId, subclassId, backgroundId: draft.backgroundId }).filter(row =>
      !bonusIds.has(String(row.id)) &&
      !(shadowDarkness && classId === 'sorcerer' && row.id === 'darkness') &&
      (!row.source || enabled.has(String(row.source))) &&
      (row.level === 0 ? cantrips > 0 : Number(row.level) <= maxLevel));
    const ability = SPELLCASTING_ABILITY_MAP[classId] ?? 'wis';
    return [{ classId, name_zh: cls.name_zh, name_en: cls.name_en, cantrips, maxLevel,
      known: getSpellsKnownCount(classId, level, abilityModifier(scores[ability])), spells }];
  });
}

export function newWizard() {
  return {
    version: 2, enabledExpansionSources: [...EXPANSION_RULE_SOURCES],
    raceId: '', subraceId: '', backgroundId: '', classes: [],
    abilityMode: 'pointbuy', baseAbilityScores: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
    abilityScoresAreFinal: false, racialBonusMode: 'default', customRacialBonuses: [],
    skillProficiencies: [], selectedSpells: [], levelChoices: [], featureChoices: {}, inventory: [],
    equipmentMode: 'free', gold: 0, silver: 0, copper: 0, characterName: '', playerName: '',
  };
}

export async function restoreDesktopWizard(id: number) {
  const character = loadCharacterRecord(getCharactersDb(), id);
  if (!character) throw new Error('找不到角色');
  const draft = restoreCharacterDocument(character);
  draft.characterName = restoredCharacterName(draft.characterName);
  const bonus = sorcererBonusSpells(draft.classes, readCombatState(character.combat_state_json).classState.sorcerer);
  const darkness = character.spells.find(spell => spell.spell_id === 'darkness');
  const giftedDarkness = grantsDraftDarkness(draft) && (darkness?.casting_origin === 'feature' ||
    darkness?.spellcasting_source === 'sorcerer' || !darkness?.spellcasting_source && draft.classes.length === 1);
  draft.selectedSpells = draft.selectedSpells.filter(spell => !bonus?.ids.includes(spell) && !(giftedDarkness && spell === 'darkness'));
  const race = ruleRace(draft.raceId);
  const bonuses = draft.racialBonusMode === 'tasha' && draft.customRacialBonuses.length
    ? draft.customRacialBonuses : race ? getDefaultRacialBonuses(race, draft.subraceId, draft.featureChoices) : [];
  const editable = await prepareLegacyCharacterForEditing(draft, async featId =>
    String(queryOne(getDnd5eDb(), 'SELECT ability_increase_json FROM feats WHERE id=?', [featId])?.ability_increase_json ?? 'null'), bonuses);
  return { draft: editable, buildRevision: character.build_revision ?? 1 };
}

function wizardFeatureBlocks(feature: FeatureSummary) {
  const {description_zh: zh, description_en: en} = feature;
  const blocks = featureRuleBlocks(feature.id, {zh: zh || en || '', en: en || zh || ''});
  return [blocks.zh, blocks.en].some(content => content.length > 1 || content.some(block => block.kind === 'table'))
    ? blocks : undefined;
}

export function buildChoices(draft: WizardSnapshot, existing?: CharacterRecord | null) {
  const db = getDnd5eDb();
  const race = ruleRace(draft.raceId);
  const bonus = sorcererBonusSpells(draft.classes, readCombatState(existing?.combat_state_json).classState.sorcerer);
  const bonusIds = new Set(bonus?.ids);
  const shadowDarkness = grantsDraftDarkness(draft);
  const enabled = sources(draft);
  const active = (row: { source?: unknown }) => !row.source || enabled.has(String(row.source));
  const classes = attachRuleRelationsToAll(db, queryAll(db, 'SELECT * FROM classes ORDER BY name_en').filter(active), 'class') as unknown as (ClassData & ClassSummary)[];
  const byClass = new Map(classes.map(cls => [cls.id, cls]));
  const casters = spellChoices(draft, byClass, race, bonusIds, shadowDarkness);
  const sections = draft.classes.map(cls => {
    const subclassList = queryAll(db, 'SELECT * FROM subclasses WHERE class_id=? ORDER BY unlock_level, name_en', [cls.classId]).filter(active);
    const features = attachRuleRelationsToAll(db, queryAll(db, `
      SELECT * FROM class_features WHERE class_id=? AND level <= ? AND
        (subclass_id IS NULL OR subclass_id='' OR subclass_id=?) ORDER BY level, name_en
    `, [cls.classId, cls.level, cls.subclassId ?? '']), 'class_feature').filter(active);
    const abilityLevels = abilityImprovementOpportunities(features as unknown as FeatureSummary[], cls.level);
    const data = byClass.get(cls.classId);
    const casterType = data ? getSpellcastingType(cls, data) : 'none';
    const spellcasting = data && casterType !== 'none' ? {
      type: casterType,
      cantrips: getCantripCount(cls.classId, cls.level, cls.subclassId),
      highestSlot: getSingleClassSlots(data, cls.level, cls.subclassId).reduce((highest, count, index) => count > 0 ? index + 1 : highest, 0),
    } : null;
    return { ...cls, subclasses: subclassList, features, asi: abilityLevels,
      hitDie: data?.hit_die ?? 8, spellcasting };
  });
  const owners = new Map<string, { classId?: string; level: number }>();
  const activeFeatureIds = new Set<string>();
  const classLevels = new Map(draft.classes.map(row => [row.classId, row.level]));
  const featureRows = new Map(sections.flatMap(section => (section.features as unknown as FeatureSummary[]).map(row => [row.id, row] as const)));
  if (draft.raceId) owners.set(draft.raceId, { level: 0 });
  if (draft.subraceId) owners.set(draft.subraceId, { level: 0 });
  if (draft.backgroundId) owners.set(draft.backgroundId, { level: 0 });
  const subrace = race?.subraces.find(sub => sub.id === draft.subraceId);
  const traits = [...inheritedRaceTraitIds(race, subrace), ...parseJson<string[]>(subrace?.traits_json, [])];
  for (const traitId of traits) owners.set(traitId, { level: 0 });
  for (const group of sections) {
    owners.set(group.classId, { classId: group.classId, level: group.level });
    if (group.subclassId) owners.set(group.subclassId, { classId: group.classId, level: group.level });
    const activeFeatures = deriveActiveFeatureIds(group.features as unknown as FeatureSummary[], draft.featureChoices);
    for (const id of activeFeatures) activeFeatureIds.add(id);
    for (const feature of group.features) {
      if (activeFeatures.has(String(feature.id))) owners.set(String(feature.id), { classId: group.classId, level: Number(feature.level) });
    }
  }
  for (const choice of draft.levelChoices) if (choice.featId) owners.set(choice.featId, { classId: choice.classId, level: choice.level });
  for (const picks of Object.values(draft.featureChoices)) for (const pick of picks) {
    if (pick.optionType === 'feat' && RACE_CHOICE_OWNER_TYPES.includes(pick.ownerType) && owners.has(pick.ownerId))
      owners.set(pick.id, { level: 0 });
  }
  const groups = [...owners].flatMap(([ownerId, owner]) => queryAll(db, `
    SELECT * FROM feature_choices WHERE owner_id=? AND choice_type NOT IN ('Race Variant', 'Sub Race') ORDER BY id
  `, [ownerId])
    .flatMap(item => {
      if (item.choice_type === 'Spell' && isManagedSorcererSpellOwner(ownerId)) return [];
      const unlock = Number(item.level) || owner.level;
      const classLimit = owner.classId ? classLevels.get(owner.classId) : undefined;
      if (classLimit !== undefined && unlock > classLimit) return [];
      const divine = item.choice_type === 'Spell' && divineAffinityOwner(ownerId);
      const firstDivineLevel = divine && (classLimit ?? 1) === 1;
      const result = resolveChoiceOptions(db, String(item.id), {
        enabledSources: [...enabled],
        ...(divine ? {maxSpellLevel: casters.find(caster => caster.classId === owner.classId)?.maxLevel ?? 1} : {}),
      });
      if (!result) return [];
      const allowCustom = item.choice_type === 'Companion' && result.resolution.source === 'dynamic'
        && (result.resolution.status === 'resolved' || result.resolution.status === 'missing_data');
      if (!result.options.length && !allowCustom) return [];
      const group = { ...result.choice, ...owner, id: String(item.id), owner_type: String(item.owner_type),
        name_en: String(item.name_en), name_zh: item.name_zh == null
          ? featureRows.get(ownerId)?.name_zh ?? null
          : String(item.name_zh),
        owner_id: String(item.owner_id), choice_type: String(item.choice_type),
        condition_json: item.condition_json == null ? null : String(item.condition_json),
        choose_count: Number(item.choose_count), level: unlock,
        options: firstDivineLevel ? result.options.filter(option => option.is_default === 1) : result.options };
      if (!isActiveFeatureChoice(group, activeFeatureIds)) return [];
      const availableOptions = choiceOptionsForSelections(group.options, group.condition_json, draft.featureChoices);
      if (availableOptions === null) return [];
      const wizardStep = wizardChoiceStep(group);
      const infusion = group.owner_id === 'artificer--infuse-item--lvl2' && group.name_en.startsWith('Artificer Infusion (Level ');
      const maxLevel = infusion ? classLimit ?? unlock : unlock;
      const options = wizardStep === 6 && classLimit !== undefined ? availableOptions.filter(option =>
        optionMinimumLevel(option, featureRows.get(option.option_id)) <= maxLevel) : availableOptions;
      if (!options.length && !allowCustom) return [];
      const detailedOptions = wizardStep === 6 ? options.map(option => {
        const feature = option.option_type === 'class_feature' ? featureRows.get(option.option_id) : undefined;
        return feature ? {
          ...option,
          name_zh: option.name_zh ?? feature.name_zh,
          name_en: option.name_en ?? feature.name_en,
          description_zh: feature.description_zh,
          description_en: feature.description_en,
          blocks: wizardFeatureBlocks(feature),
        } : option;
      }) : options;
      const forcedSpellIds = wizardStep === 8 && (!divine || firstDivineLevel)
        ? options.filter(option => option.is_default === 1 && option.option_type === 'spell').map(option => option.option_id)
        : [];
      return [{...group, options: detailedOptions, wizardStep, allowCustom, forcedSpellIds,
        replaceableSpellGrant: divine && !firstDivineLevel,
        companionCatalogueMissing: allowCustom && result.resolution.status === 'missing_data',
        minPicks: wizardStep === 6 && isOptionalChoice(group) ? 0 : group.choose_count}];
    }));
  const featureSections = sections.map(section => {
    const optionIds = new Set(groups.filter(group => group.wizardStep === 6 && group.classId === section.classId)
      .flatMap(group => group.options.filter(option => option.option_type === 'class_feature').map(option => option.option_id)));
    const granted = grantedClassFeatures(section.features as unknown as FeatureSummary[], optionIds);
    const grantedById = new Map(granted.map(row => [row.id, row]));
    return {...section,
      grantedFeatureIds: [...grantedById.keys()],
      features: section.features.map(row => {
        const feature = grantedById.get(String(row.id));
        return feature ? {...row, blocks: wizardFeatureBlocks(feature)} : row;
      }),
    };
  });
  const background = queryOne(db, 'SELECT * FROM backgrounds WHERE id=?', [draft.backgroundId]);
  const skillGroups = draft.classes.flatMap((row, index) => {
    const cls = byClass.get(row.classId);
    return cls ? buildClassProficiencyGroups(cls, index) : [];
  });
  const previous = existing ? restoreCharacterDocument(existing) : undefined;
  const previousSkills = previous ? [
    ...fixedRacialSkillIds(ruleRace(previous.raceId),previous.subraceId),
    ...(previous.backgroundId === 'custom' ? previous.customBackground?.skillProficiencies ?? [] : parseJson<string[]>(
      queryOne(db,'SELECT skill_prof_json FROM backgrounds WHERE id=?',[previous.backgroundId])?.skill_prof_json as string,[])),
  ] : [];
  const proficiency = desktopProficiencyOptions(draft,race,background,skillGroups,groups,
    id => byClass.get(id)?.name_zh ?? byClass.get(id)?.name_en ?? id,previous,previousSkills);
  const automaticSpellIds = [...new Set([...bonusIds, ...groups.flatMap(group => group.forcedSpellIds)])];
  if (shadowDarkness && !casters.some(caster => caster.spells.some(spell => spell.id === 'darkness'))) automaticSpellIds.push('darkness');
  const grants = [...(bonus?.ids ?? []), ...(shadowDarkness ? ['darkness'] : [])];
  return {
    race, raceNeedsSubrace: race ? raceRequiresSubrace(race) : false, classes, sections: featureSections, groups, background,
    racialBonuses: racialBonuses(draft, race),
    defaultRacialBonuses: race ? getDefaultRacialBonuses(race, draft.subraceId, draft.featureChoices) : [],
    raceOverview: race ? {
      subraceId: draft.subraceId,
      fixedBonuses: getDefaultRacialBonuses(race, draft.subraceId),
    } : null,
    racialAmounts: race ? getRacialBonusAmounts(race, draft.subraceId, draft.featureChoices) : [],
    skillGroups, proficiencyReplacements: proficiency.replacements,
    expertiseGroups:proficiency.expertiseGroups, proficiencyChanges:proficiency.changes,
    proficiencySources:proficiency.sources, skillOverview:proficiency.skillOverview,
    skillStepReady:proficiency.ready, proficientSkills:proficiency.proficientSkills, proficientTools:proficiency.proficientTools,
    skillProficiencies:proficiency.skillProficiencies,
    automaticSpellIds,
    bonusSpells: grants.map(id => ({...(queryOne(db, 'SELECT id, name_zh, name_en, level FROM spells WHERE id=?', [id]) ?? { id }), replaceable: bonusIds.has(id)})),
    casters };
}

function wizardChoiceStep(group: Pick<RuleChoiceSummary, 'owner_type' | 'choice_type' | 'name_en'>) {
  if (group.choice_type === 'Spell') return 8;
  if (group.owner_type === 'feat' || group.choice_type === 'Feat' && RACE_CHOICE_OWNER_TYPES.includes(group.owner_type)) return 7;
  if (!isFeatureStepChoice(group)) return null;
  if (RACE_CHOICE_OWNER_TYPES.includes(group.owner_type)) return 1;
  if (group.owner_type === 'background') return 3;
  if (group.owner_type === 'class' && group.choice_type === 'Proficiency') return 5;
  return 6;
}

type Copy = (zh: string, en: string) => string;
type StepIssue = { zh: string; en: string };
const issue = (zh: string, en: string): StepIssue => ({zh, en});

function assignSpellBudget(spells: string[], casters: ReturnType<typeof spellChoices>, cantrip: boolean, retained: Record<string, string>): {
  problem?: StepIssue;
  sources?: Map<string, string>;
} {
  const slots = casters.flatMap(caster => {
    const eligible = new Set(caster.spells.filter(row => (row.level === 0) === cantrip).map(row => String(row.id)));
    return Array.from({length: cantrip ? caster.cantrips : caster.known}, () => ({classId: caster.classId, eligible}));
  });
  const zh = cantrip ? '戏法' : '已知/准备法术';
  const en = cantrip ? 'cantrips' : 'known or prepared spells';
  if (spells.length !== slots.length) return {problem: issue(
    `请选择 ${slots.length} 个${zh}，当前选择 ${spells.length} 个。`,
    `Choose ${slots.length} ${en}. You selected ${spells.length}.`,
  )};
  const preserved = new Map(spells.flatMap(spell => slots.some(slot => slot.classId === retained[spell] && slot.eligible.has(spell))
    ? [[spell, retained[spell]] as const] : []));
  const assigned = new Map<number, string>();
  const place = (spell: string, visited: Set<number>): boolean => slots.some(({classId, eligible}, index) => {
    const source = preserved.get(spell);
    if (!eligible.has(spell) || (source && source !== classId) || visited.has(index)) return false;
    visited.add(index);
    const previous = assigned.get(index);
    if (previous !== undefined && !place(previous, visited)) return false;
    assigned.set(index, spell);
    return true;
  });
  if (!spells.every(spell => place(spell, new Set()))) return {problem: issue(
    `部分${zh}超出对应职业名额，请检查已选项。`,
    `Some ${en} exceed the allowance for their class. Review your selections.`,
  )};
  return {sources: new Map([...assigned].map(([index, spell]) => [spell, slots[index].classId]))};
}

function spellSelection(draft: WizardSnapshot, rules: ReturnType<typeof buildChoices>, existing?: CharacterRecord | null) {
  const eligible = new Map<string, string[]>();
  const levels = new Map<string, unknown>();
  for (const caster of rules.casters) for (const spell of caster.spells) {
    const id = String(spell.id);
    eligible.set(id, [...(eligible.get(id) ?? []), caster.classId]);
    levels.set(id, spell.level);
  }
  const bonusIds = new Set(rules.automaticSpellIds);
  const chosen = [...new Set(draft.selectedSpells.filter(id => !bonusIds.has(id)))];
  const retained = savedWizardSpellSources(existing?.spells);
  const grants = new Set(Object.values(draft.featureChoices).flat().filter(pick => pick.optionType === 'spell').map(pick => pick.id));
  const invalid = chosen.filter(id => !eligible.has(id) && !grants.has(id));
  const regular = chosen.filter(id => eligible.has(id));
  const cantrips = assignSpellBudget(regular.filter(id => levels.get(id) === 0), rules.casters, true, retained);
  const leveled = assignSpellBudget(regular.filter(id => levels.get(id) !== 0), rules.casters, false, retained);
  const problem = invalid.length ? issue(
    `部分法术超出职业或环位限制：${invalid.join('、')}`,
    `These spells exceed class or spell-level restrictions: ${invalid.join(', ')}.`,
  ) : cantrips.problem ?? leveled.problem;
  const assigned = new Map([...(cantrips.sources ?? []), ...(leveled.sources ?? [])]);
  return {eligible, chosen, retained, assigned, problem};
}

function wizardClassIssue(draft: WizardSnapshot, rules: ReturnType<typeof buildChoices>): StepIssue | undefined {
  if (!draft.classes.length) return issue('请至少选择一个职业', 'Choose at least one class.');
  if (draft.classes.some(row => !Number.isInteger(row.level) || row.level < 1 || row.level > 20) ||
      draft.classes.reduce((sum, row) => sum + row.level, 0) > 20)
    return issue('角色总等级必须在 1–20 级之间', 'Total character level must be between 1 and 20.');
  if (draft.classes.some(row => !rules.classes.some(cls => cls.id === row.classId)))
    return issue('所选职业不在启用的规则包中', 'A selected class is outside the enabled rule sources.');
  const hitDice = new Map(rules.sections.map(cls => [cls.classId, cls.hitDie]));
  const hp = hitPointValidation(draft.classes, hitDice);
  if (hp) return issue(hp, hitPointValidation(draft.classes, hitDice, false)!);
}

type NativeAbilityDraft = WizardSnapshot & {
  nativeAbilityDice?: { sets?: number[][]; selected?: number; assignments?: Record<string, number> };
};

function wizardAbilityIssue(draft: NativeAbilityDraft, rules: ReturnType<typeof buildChoices>): StepIssue | undefined {
  if (ABILITY_KEYS.some(ability => !Number.isInteger(draft.baseAbilityScores[ability]) ||
    draft.baseAbilityScores[ability] <= 0 || draft.abilityMode === 'manual' && draft.baseAbilityScores[ability] > 30))
    return issue('请为六项属性填写有效数值', 'Enter a valid value for all six abilities.');
  const dice = draft.abilityMode === 'dice' ? draft.nativeAbilityDice : undefined;
  if (dice) {
    const validSets = Array.isArray(dice.sets) && dice.sets.length === 5 &&
      dice.sets.every(set => Array.isArray(set) && set.length === ABILITY_KEYS.length &&
        set.every(score => Number.isInteger(score) && score >= 3 && score <= 18));
    const values = validSets ? dice.sets?.[dice.selected ?? -1] : undefined;
    if (!values) return issue('请掷骰并选择一组属性值', 'Roll the dice and choose one set of ability scores.');
    const indices = ABILITY_KEYS.map(ability => dice.assignments?.[ability]);
    if (new Set(indices).size !== ABILITY_KEYS.length || !ABILITY_KEYS.every((ability, index) => {
      const position = indices[index];
      return position !== undefined && Number.isInteger(position) &&
        values[position] === draft.baseAbilityScores[ability];
    })) return issue('请把所选组的六个骰值分别分配给六项属性', 'Assign all six rolls from the selected set, using each roll once.');
  }
  if (draft.abilityMode === 'pointbuy' && !validatePointBuy(draft.baseAbilityScores).valid)
    return issue('请用完 27 点购点额度', 'Spend all 27 point-buy points.');
  if (draft.racialBonusMode !== 'tasha' || draft.abilityScoresAreFinal) return;
  const bonus = validateCustomRacialBonuses(rules.racialAmounts, draft.customRacialBonuses, draft.baseAbilityScores);
  if (!bonus.valid) return issue(bonus.message!, validateCustomRacialBonuses(rules.racialAmounts, draft.customRacialBonuses, draft.baseAbilityScores, false).message!);
}

function wizardSubclassIssue(rules: ReturnType<typeof buildChoices>): StepIssue | undefined {
  for (const cls of rules.sections) {
    const legal = cls.subclasses.filter(row => Number(row.unlock_level) <= cls.level);
    if (legal.length && !cls.subclassId)
      return issue('请为已解锁的职业选择子职业', 'Choose a subclass for each class that has unlocked one.');
    if (cls.subclassId && !legal.some(row => row.id === cls.subclassId))
      return issue('所选子职不属于当前职业、等级或启用的规则包。', 'The subclass is unavailable for your class, level, or enabled sources.');
  }
}

type WizardRules = ReturnType<typeof buildChoices>;
type WizardChoiceGroup = WizardRules['groups'][number];

function customCompanion(group: WizardChoiceGroup, pick: FeatureChoice): boolean {
  if (!group.allowCustom || pick.optionType !== 'companion' || pick.choiceId !== group.id
      || pick.ownerType !== group.owner_type || pick.ownerId !== group.owner_id
      || pick.classId !== group.classId || pick.level !== group.level) return false;
  const label = (pick.name_zh || pick.name_en)?.trim();
  const metadata = parseJson<{custom?: boolean; choice_type?: string} | null>(pick.metadata_json, null);
  const prefix = `custom:${group.id}:`;
  return Boolean(label && metadata?.custom === true && metadata.choice_type === 'Companion'
    && pick.id.startsWith(prefix) && pick.id.length > prefix.length);
}

function wizardSpellChoiceChanges(draft: WizardSnapshot, rules: WizardRules) {
  const groups = rules.groups.filter(group => group.wizardStep === 8);
  const active = new Set(groups.map(group => group.id));
  const choices = draft.featureChoices;
  const changes: Record<string, FeatureChoice[] | null> = {};
  for (const row of queryAll(getDnd5eDb(), "SELECT id FROM feature_choices WHERE choice_type = 'Spell'")) {
    const id = String(row.id);
    if (!active.has(id) && choices[id]?.some(pick => pick.optionType === 'spell')) changes[id] = null;
  }
  for (const group of groups) {
    const defaults = group.options.filter(option => option.is_default === 1 && option.option_type === 'spell');
    const current = choices[group.id];
    if (!defaults.length) continue;
    if (group.replaceableSpellGrant && current?.length === 0) continue;
    const valid = current?.length === group.choose_count && current.every(pick =>
      pick.optionType === 'spell' && group.options.some(option => option.option_id === pick.id));
    const required = defaults.slice(0, group.choose_count);
    if (valid && (group.replaceableSpellGrant || required.every(option => current.some(pick => pick.id === option.option_id)))) continue;
    changes[group.id] = required.map(option => ({
      id:option.option_id, choiceId:group.id, ownerType:group.owner_type, ownerId:group.owner_id,
      optionType:option.option_type, classId:group.classId, level:group.level,
      name_en:option.name_en ?? option.option_id, name_zh:option.name_zh, metadata_json:option.metadata_json,
    }));
  }
  return changes;
}

function withSpellChoiceChanges(choices: WizardSnapshot['featureChoices'], changes: ReturnType<typeof wizardSpellChoiceChanges>) {
  const kept = {...choices};
  for (const [id, change] of Object.entries(changes)) {
    if (change === null) delete kept[id];
    else kept[id] = change;
  }
  return kept;
}

function inactiveCompanionChoices(draft: WizardSnapshot, rules: WizardRules) {
  const active = new Set(rules.groups.filter(group => group.choice_type === 'Companion').map(group => group.id));
  return queryAll(getDnd5eDb(), "SELECT id FROM feature_choices WHERE choice_type = 'Companion' AND owner_type = 'class_feature'")
    .map(row => String(row.id))
    .filter(id => Object.hasOwn(draft.featureChoices, id) && !active.has(id));
}

function incompleteChoice(draft: WizardSnapshot, groups: WizardChoiceGroup[], step: number): StepIssue | undefined {
  for (const group of groups) {
    if (group.wizardStep !== step) continue;
    const picks = draft.featureChoices[group.id] ?? [];
    const valid = new Set(picks.filter(pick => customCompanion(group, pick)
      || group.options.some(option => option.option_id === pick.id && option.option_type === pick.optionType)).map(pick => pick.id));
    if (valid.size === picks.length && valid.size >= group.minPicks && valid.size <= group.choose_count) continue;
    const zh = group.name_zh || group.name_en;
    return issue(`请完成「${zh}」的规则选择（${valid.size}/${group.choose_count}）。`,
      `Complete the ${group.name_en} choices (${valid.size}/${group.choose_count}).`);
  }
}

type WizardFeat = Pick<FeatSummary, 'id' | 'name_zh' | 'name_en' | 'source' | 'prerequisite_en' | 'prerequisite_zh' | 'ability_increase_json'>;

function wizardFeatState(draft: WizardSnapshot, rules: WizardRules) {
  const db = getDnd5eDb();
  const catalogue = queryAll(db, 'SELECT id, name_zh, name_en, source, prerequisite_en, prerequisite_zh, ability_increase_json FROM feats') as unknown as WizardFeat[];
  const feats = new Map(catalogue.map(feat => [feat.id, feat]));
  const chosen = Object.values(draft.featureChoices).flat();
  const racialFeatIds = new Set(chosen.filter(row => row.optionType === 'feat' && RACE_CHOICE_OWNER_TYPES.includes(row.ownerType)).map(row => row.id));
  const featIds = new Set([...draft.levelChoices.flatMap(row => row.featId ? [row.featId] : []),
    ...chosen.filter(row => row.optionType === 'feat').map(row => row.id)]);
  const selected = [...featIds].map(id => feats.get(id));
  const classMap = new Map(rules.classes.map(row => [row.id, row]));
  const scores = draft.abilityScoresAreFinal ? draft.baseAbilityScores : computeFeatAwareAbilityScores(
    draft.baseAbilityScores, rules.racialBonuses, draft.levelChoices, selected.filter(feat => feat !== undefined),
    chosen.filter(row => row.ownerType === 'feat' && row.optionType === 'ability_score').map(row => row.id),
  );
  const spellcasting = hasClassSpellcastingCapability(draft.classes, classMap);
  const firstClass = draft.classes[0];
  const firstClassSpellcasting = Boolean(firstClass && hasClassSpellcastingCapability([{...firstClass, level:1}], classMap));
  const level = draft.classes.reduce((total, cls) => total + cls.level, 0);
  const racialSpellcasting = rules.race && (rules.groups.some(group =>
    group.choice_type === 'Spell' && RACE_CHOICE_OWNER_TYPES.includes(group.owner_type))
    || Boolean(queryOne(db, `
      SELECT 1 FROM feature_grants AS grant_row
      JOIN race_trait_links AS link ON grant_row.owner_id = link.trait_id
      WHERE grant_row.owner_type = 'race_trait' AND LOWER(grant_row.granted_type) = 'spell'
        AND (link.race_id = ? OR link.subrace_id = ?) AND grant_row.level <= ?
      LIMIT 1
    `, [draft.raceId, draft.subraceId, level])));
  const context = {
    abilityScores: scores,
    armorProficiencies: characterArmorProficiencies(draft.classes, classMap, [...featIds]),
    canCastSpell: Boolean(spellcasting || racialSpellcasting || draft.selectedSpells.length || chosen.some(row => row.optionType === 'spell')),
    hasSpellcastingFeature: spellcasting,
    raceIds: [draft.raceId, draft.subraceId],
    characterLevel: level,
    featIds: [...featIds, ...(backgroundCollege(draft.backgroundId) ? [STRIXHAVEN_INITIATE] : [])],
  };
  const blockers: Record<string, StepIssue> = {};
  for (const feat of catalogue) {
    const check = checkFeatPrerequisites(feat, context);
    if (!check.met) blockers[feat.id] = issue(check.reasons.join('；'),
      check.reasons.map(reason => featPrerequisiteMessage(reason, feat, 'en')).join(' '));
  }
  const racialBlockers: Record<string, StepIssue> = firstClassSpellcasting ? { ...blockers } : {
    ...blockers,
    'metamagic-adept': issue(
      '种族超魔专长要求首职业在1级已获得施法或契约魔法；后续等级或兼职不能补足',
      'A racial Metamagic Adept feat requires Spellcasting or Pact Magic from your first class at level 1; later levels or multiclassing do not qualify.'),
  };
  racialBlockers[STRIXHAVEN_MASCOT] = issue('需要角色达到 4 级', 'Requires character level 4.');
  const enabled = sources(draft);
  let selectionIssue: StepIssue | undefined;
  for (const feat of selected) {
    if (!feat || feat.source && !enabled.has(feat.source)) {
      selectionIssue = issue('所选专长不在启用的规则包中', 'A selected feat is outside the enabled rule sources.');
      break;
    }
    const blocker = (racialFeatIds.has(feat.id) ? racialBlockers : blockers)[feat.id];
    if (blocker) {
      selectionIssue = issue(`不满足专长前提：${feat.name_zh ?? feat.name_en}。 ${blocker.zh}`,
        `Feat prerequisites not met: ${feat.name_en}. ${blocker.en}`);
      break;
    }
  }
  return {scores, blockers, racialBlockers, featIds: [...featIds], classMap, selectionIssue};
}

function wizardFeatIssue(draft: WizardSnapshot, rules: WizardRules, state: ReturnType<typeof wizardFeatState>): StepIssue | undefined {
  if (state.selectionIssue) return state.selectionIssue;
  for (const cls of rules.sections) for (const opportunity of cls.asi) {
    const pick = draft.levelChoices.find(row => row.classId === cls.classId && row.level === opportunity.level);
    const increases = Object.values(pick?.abilityIncreases ?? {});
    if (pick?.type === 'feat' && pick.featId || pick?.type === 'asi' &&
        increases.every(value => Number.isInteger(value) && value >= 0) && increases.reduce((sum, value) => sum + value, 0) === 2) continue;
    return issue('请完成全部属性提升或专长选择', 'Complete all Ability Score Improvements or feat choices.');
  }
  return incompleteChoice(draft, rules.groups, 7);
}

function wizardAdeptPreview(draft: WizardSnapshot, featIds: string[], existing?: CharacterRecord | null) {
  if (!existing || !featIds.includes('metamagic-adept')) return undefined;
  const learning = readCombatState(existing.combat_state_json).classState.sorcerer.adeptLearning;
  if (!learning) return undefined;
  return adeptReplacementPreview(learning, draft.classes.map(cls => ({class_id: cls.classId, level: cls.level})),
    (draft.featureChoices[ADEPT_CHOICE] ?? []).map(row => row.id), hasMetamagicAdept(existing));
}

const adeptReplacementIssue = () => issue('超魔专长替换数量超过本次升级机会，请保留更多原选项。',
  'Too many Metamagic Adept replacements. Retain more original options.');

export function desktopWizardOptions(draft: NativeAbilityDraft, existing?: CharacterRecord | null) {
  const rules = buildChoices(draft, existing);
  const enabled = sources(draft);
  const race = rules.race;
  const subrace = race?.subraces.find(row => row.id === draft.subraceId && (!row.source || enabled.has(row.source)));
  const background = rules.background;
  const raceIssue = !race || race.source && !enabled.has(race.source) ? issue('请选择一个种族', 'Choose a race.')
    : (rules.raceNeedsSubrace || draft.subraceId) && !subrace ? issue('请选择该种族的一个子种族', 'Choose a subrace for the selected race.')
      : incompleteChoice(draft, rules.groups, 1);
  const backgroundIssue = draft.backgroundId === 'custom' ? wizardCustomBackgroundIssue(draft.customBackground)
    : !background || background.source && !enabled.has(String(background.source)) ? issue('请选择一个背景', 'Choose a background.')
    : incompleteChoice(draft, rules.groups, 3);
  const spellChoiceChanges = wizardSpellChoiceChanges(draft, rules);
  const normalized = {...draft, featureChoices: withSpellChoiceChanges(draft.featureChoices, spellChoiceChanges)};
  const selection = spellSelection(normalized, rules, existing);
  const feats = wizardFeatState(normalized, rules);
  const adeptPreview = wizardAdeptPreview(draft, feats.featIds, existing);
  const stepIssues = {
    1: raceIssue,
    2: wizardClassIssue(draft, rules),
    3: backgroundIssue,
    4: wizardAbilityIssue(draft, rules),
    5: rules.skillStepReady ? undefined : issue('请完成职业技能、工具、重复熟练替代和专精选择。',
      'Finish choosing class skills, tools, proficiency replacements, and expertise.'),
    6: wizardSubclassIssue(rules) ?? incompleteChoice(draft, rules.groups, 6),
    7: wizardFeatIssue(draft, rules, feats) ?? (adeptPreview?.valid === false ? adeptReplacementIssue() : undefined),
    8: incompleteChoice(normalized, rules.groups, 8) ?? selection.problem,
    9: existing ? undefined : wizardEquipmentIssue(draft, rules),
  };
  return {...rules, stepIssues, retainedSpellSources: selection.retained, assignedSpellSources: Object.fromEntries(selection.assigned), adeptPreview, spellChoiceChanges,
    inactiveCompanionChoices: inactiveCompanionChoices(draft, rules),
    featPrerequisites: {scores: feats.scores, blockers: feats.blockers, racialBlockers: feats.racialBlockers} };
}

type StartingItem = { equipment?: string; category?: string; quantity?: number; group?: StartingItem[] };
const startingBudgetCp = 10_000;
const shoppingCategories = ['weapon','armor','adventuring-gear','tools','artisans-tools','gaming-sets','musical-instruments','mounts-and-vehicles'];
type StartingGroup = {id?: string; items?: StartingItem[]; category?: string; choose?: number};
type StartingPack = {fixed?: StartingItem[]; options?: StartingGroup[]};

function startingCandidates<T extends EquipmentCategoryItem>(items: T[], category: string, source: unknown): T[] {
  const declared = new Set(parseJson<Array<string | {id: string}>>(source as string | undefined, []).map(row => typeof row === 'string' ? row : row.id));
  const matching = new Set(filterEquipmentByCategory(items, category).map(item => item.id));
  return items.filter(item => declared.has(item.id) || matching.has(item.id));
}

export function wizardEquipmentCatalogue() {
  const db = getDnd5eDb();
  const items = readEquipmentList() as unknown as Array<EquipmentCategoryItem & {name_en: string}>;
  const categories = new Map(queryAll(db, 'SELECT * FROM equipment_categories').map(row => [String(row.id), row]));
  const parts = (item: StartingItem): string[] => item.group?.flatMap(parts) ?? (item.category ? [item.category] : []);
  const classGroups = queryAll(db, 'SELECT starting_equipment_json FROM classes').flatMap(row =>
    parseJson<StartingPack>(row.starting_equipment_json as string | undefined, {})?.options ?? []);
  const backgroundGroups = queryAll(db, 'SELECT * FROM backgrounds').flatMap(row =>
    parseJson<StartingGroup[]>(row.equipment_options_json as string | undefined, []));
  const packageCategories = new Set([...classGroups, ...backgroundGroups].flatMap(
    group => [...(group.category ? [group.category] : []), ...(group.items ?? []).flatMap(parts)]));
  const options = (ids: Iterable<string>, packageChoice: boolean) => [...ids].map(id => {
    const row = categories.get(id);
    const matching = packageChoice ? startingCandidates(items, id, row?.equipment_json) : filterEquipmentByCategory(items, id);
    return {id, name_zh: equipmentCategoryLabel(id), name_en: row?.name_en ?? id.split('-').map(word =>
      word.charAt(0).toUpperCase() + word.slice(1)).join(' '), itemIds: matching.map(item => item.id)};
  });
  return {items, budgetCp: startingBudgetCp, shoppingCategories: options(shoppingCategories, false),
    packageCategories: options(packageCategories, true)};
}

type NativeEquipmentDraft = NativeAbilityDraft & { nativeEquipmentChoices?: Record<string, {
  option?: number; category?: Array<{equipment?: string}>;
}> };

function wizardEquipmentIssue(draft: NativeEquipmentDraft, rules: ReturnType<typeof buildChoices>): StepIssue | undefined {
  if (!draft.classes.length) return issue('无法找到首个职业的起始装备规则', 'Choose a class to load starting equipment.');
  if (draft.equipmentMode !== 'package') {
    const db = getDnd5eDb();
    let cost = 0;
    for (const item of draft.inventory) {
      const row = queryOne(db, "SELECT cost_cp FROM equipment WHERE id=? AND category<>'background-gear'", [item.equipmentId]);
      if (!row) return issue('装备列表中有无法读取的物品。', 'An item in the equipment list is unavailable.');
      cost += Number(row.cost_cp ?? 0) * item.quantity;
    }
    if (cost > startingBudgetCp) return issue('自由选购金额已超过初始资金', 'Equipment purchases exceed the 100 GP budget.');
    return;
  }
  return startingPackage(draft, rules).problem;
}

function startingPackage(draft: NativeEquipmentDraft, rules: ReturnType<typeof buildChoices>) {
  const db = getDnd5eDb();
  const cls = rules.classes.find(row => row.id === draft.classes[0]?.classId);
  const pack = parseJson<StartingPack>(cls?.starting_equipment_json, {});
  const background = draft.backgroundId === 'custom'
    ? queryOne(db, 'SELECT * FROM backgrounds WHERE id=?', [draft.customBackground?.equipmentBackgroundId ?? ''])
    : rules.background;
  const counts = new Map<string, number>();
  const add = (id: string, quantity: number) => counts.set(id, (counts.get(id) ?? 0) + quantity);
  for (const part of [...(pack?.fixed ?? []), ...parseJson<StartingItem[]>(background?.equipment_json as string | undefined, [])]) {
    if (part.equipment) add(part.equipment, part.quantity ?? 1);
  }
  const incomplete = {problem:issue('请完成起始装备包的全部选择', 'Complete all starting equipment package choices.')};
  const groups = [...(pack?.options ?? []), ...parseJson<StartingGroup[]>(background?.equipment_options_json as string | undefined, [])];
  for (const [index, group] of groups.entries()) {
    const chosen = draft.nativeEquipmentChoices?.[group.id ?? String(index)];
    const options = group.items?.length ? group.items : group.category ? [{category:group.category,quantity:group.choose ?? 1}] : [];
    const item = options[chosen?.option ?? -1];
    if (!item) return incomplete;
    let slot = 0;
    for (const part of item.group ?? [item]) {
      if (part.equipment) add(part.equipment, part.quantity ?? 1);
      if (!part.category) continue;
      for (let n = 0; n < (part.quantity ?? 1); n++) {
        const id = chosen?.category?.[slot++]?.equipment;
        if (!id) return incomplete;
        const gear = queryOne(db, 'SELECT id,category,subcategory FROM equipment WHERE id=?', [id]);
        if (!gear) return incomplete;
        const source = queryOne(db, 'SELECT equipment_json FROM equipment_categories WHERE id=?', [part.category]);
        const candidate = {id, category: String(gear.category), subcategory: gear.subcategory == null ? null : String(gear.subcategory)};
        if (!startingCandidates([candidate], part.category, source?.equipment_json).length) return incomplete;
        add(id, 1);
      }
    }
  }
  const inventory = [...counts].map(([equipmentId, quantity]) => {
    const category = queryOne(db, 'SELECT category FROM equipment WHERE id=?', [equipmentId])?.category;
    const equipped = draft.inventory.find(item => item.equipmentId === equipmentId)?.isEquipped;
    return {equipmentId, quantity, isEquipped: ['armor', 'weapon'].includes(String(category)) && (equipped ?? category === 'armor')};
  });
  return {problem:undefined, inventory};
}

function wizardCustomBackgroundIssue(background: WizardSnapshot['customBackground']): StepIssue | undefined {
  if (!background) return issue('请完成自设背景。', 'Complete the custom background.');
  const validation = validateCustomBackground(background);
  if (!validation.valid) return issue(validation.message!, validateCustomBackground(background, false).message!);
}

export function wizardCatalogue() {
  const db = getDnd5eDb();
  const tables = ['races', 'classes', 'backgrounds', 'skills', 'languages', 'feats', 'equipment_categories'] as const;
  return {
    sources: EXPANSION_RULE_SOURCES.map(id => ({ id, name_zh: RULE_SOURCE_LABELS[id], name_en: RULE_SOURCE_LABELS_EN[id] ?? id,
      ...EXPANSION_SOURCE_DETAILS[id] })),
    ...Object.fromEntries(tables.map(table => [table, queryAll(db, `SELECT * FROM ${table} ORDER BY name_en`)])),
    raceTraits: queryAll(db, 'SELECT id, name_zh, name_en FROM race_traits'),
    backgroundLanguages: (resolveChoiceOptions(db, 'choice--race--human--0--1')?.options ?? [])
      .map(option => ({id:option.option_id, name_zh:option.name_zh, name_en:option.name_en})),
    tools: [...queryAll(db, `SELECT id, name_zh, name_en FROM equipment WHERE category='tools'
      OR id IN (${TOOL_PROFICIENCY_GEAR_IDS.map(() => '?').join(', ')}) ORDER BY name_en`, [...TOOL_PROFICIENCY_GEAR_IDS]),
      ...VEHICLE_PROFICIENCIES],
  };
}

export async function prepareDesktopBuild(draft: NativeEquipmentDraft, id?: number, language: 'zh' | 'en' = 'zh') {
  const isZh = language === 'zh';
  const copy: Copy = (zh, en) => isZh ? zh : en;
  const existing = id === undefined ? undefined : loadCharacterRecord(getCharactersDb(), id);
  if (id !== undefined && !existing) throw new Error(copy('找不到角色', 'Character not found.'));
  const characterName = draft.characterName.trim();
  if (!characterName) throw new Error(copy('请输入角色姓名', 'Enter a character name.'));
  if (!validCharacterNameLength(characterName)) {
    throw new Error(copy('角色姓名过长，请缩短后保存。', 'The character name is too long. Shorten it before saving.'));
  }
  if (!validCharacterNameLength(draft.playerName.trim())) {
    throw new Error(copy('玩家姓名过长，请缩短后保存。', 'The player name is too long. Shorten it before saving.'));
  }
  if (!draft.raceId || !draft.backgroundId || !draft.classes.length || draft.classes.reduce((sum, it) => sum + it.level, 0) > 20) {
    throw new Error(copy('请检查种族、职业、背景和角色等级', 'Check the race, classes, background, and character level.'));
  }
  const rules = buildChoices(draft, existing);
  if (!rules.race || (rules.raceNeedsSubrace && !draft.subraceId)) throw new Error(copy('请选择亚种', 'Choose a subrace.'));
  const abilityError = wizardAbilityIssue(draft, rules);
  if (abilityError) throw new Error(abilityError[language]);
  if (draft.backgroundId === 'custom') {
    if (!draft.customBackground) throw new Error(copy('请完成自设背景。', 'Complete the custom background.'));
    const valid = validateCustomBackground(draft.customBackground, isZh);
    if (!valid.valid) throw new Error(valid.message);
  }
  const classError = wizardClassIssue(draft, rules) ?? wizardSubclassIssue(rules);
  if (classError) throw new Error(classError[language]);
  for (const plan of rules.proficiencyReplacements) {
    if (!plan.complete) {
      const progress = `${plan.validSelectedIds.length}/${plan.requiredCount}`;
      throw new Error(copy(`请在「技能」步骤完成${plan.kind === 'skill' ? '技能' : '工具'}熟练替代（${progress}）。`,
        `Finish choosing replacement ${plan.kind} proficiencies in the Skills step (${progress}).`));
    }
  }
  const prepared = await assembleDesktopBuild(draft, rules, existing, language);
  return buildCharacterDocument({ ...prepared, existing: existing ?? undefined });
}

async function assembleDesktopBuild(draft: NativeEquipmentDraft, rules: WizardRules, existing?: CharacterRecord | null, language?: 'zh' | 'en') {
  const db = getDnd5eDb();
  const requireChoice = (problem: StepIssue | undefined) => {
    if (language && problem) throw new Error(problem[language]);
  };
  const featureChoices = withoutManagedSorcererSpellChoices(
    withSpellChoiceChanges(draft.featureChoices, wizardSpellChoiceChanges(draft, rules)));

  for (const id of inactiveCompanionChoices(draft, rules)) delete featureChoices[id];
  if (language) requireChoice(incompleteChoice({...draft, featureChoices}, rules.groups.filter(group => group.choice_type === 'Companion'), 6));
  for (const [key, normalized] of Object.entries(rules.proficiencyChanges)) {
    if (normalized?.length) featureChoices[key] = normalized;
    else delete featureChoices[key];
  }
  // Existing Flutter drafts can use null for optional class references.
  const classes = draft.classes.map(cls => cls.subclassId === null ? {...cls, subclassId:undefined} : cls);
  for (const [id, picks] of Object.entries(featureChoices)) {
    featureChoices[id] = picks.map(pick => pick.classId === null ? {...pick, classId:undefined} : pick);
  }
  const skills = rules.skillProficiencies;
  const choices = Object.values(featureChoices).flat();
  const grants = choices.filter(row => row.optionType === 'spell').map(row => row.id);
  const {eligible, chosen: chosenSpells, retained, assigned, problem: spellError} = spellSelection({...draft, featureChoices}, rules, existing);
  requireChoice(spellError);
  const selectedSpells = [...new Set([...chosenSpells, ...grants])];
  const racialAbilityBonuses = racialBonuses(draft, rules.race);
  const fixedBackground = draft.backgroundId === 'custom' ? draft.customBackground : undefined;
  const loadout = !existing && draft.equipmentMode === 'package' && draft.nativeEquipmentChoices != null ? startingPackage(draft, rules) : undefined;
  requireChoice(loadout?.problem);
  const inventory = existing ? restoreCharacterDocument(existing).inventory
    : loadout && !loadout.problem ? loadout.inventory : draft.inventory;
  const provider = new SqlRuleDataProvider(db);
  const spending = !existing && draft.equipmentMode === 'free' ? (await Promise.all(inventory.map(async item =>
    item.quantity * (await provider.getEquipment(item.equipmentId)).cost_cp))).reduce((sum, amount) => sum + amount, 0) : 0;
  if (spending > startingBudgetCp) requireChoice(issue('自由选购花费超过 100 金币。', 'Equipment purchases exceed the 100 GP budget.'));
  const currency = existing ? { gold: existing.gold, silver: existing.silver, copper: existing.copper }
    : copperToCurrency(draft.equipmentMode === 'free' ? Math.max(0, startingBudgetCp - spending)
      : startingBackgroundCopper(draft.backgroundId === 'custom' ? fixedBackground?.equipmentBackgroundId : draft.backgroundId));
  const snapshot = { ...draft, classes, featureChoices, selectedSpells: chosenSpells, skillProficiencies: skills, inventory, characterName: draft.characterName.trim(), ...currency };
  const unique = (values: string[]) => [...new Set(values)];
  const featState = wizardFeatState({...draft, featureChoices}, rules);
  const {classMap, scores: actualScores, featIds: feats} = featState;
  if (language && draft.classes.length > 1) {
    const failures = checkAllMulticlassPrereqs(draft.classes, classMap, actualScores).filter(result => !result.passed);
    if (failures.length) {
      const classes = failures.map(({classId}) => classMap.get(classId)?.[language === 'zh' ? 'name_zh' : 'name_en'] ?? classId);
      requireChoice(issue(`兼职业属性不足：${classes.join('、')}`, `Ability scores do not meet multiclass prerequisites: ${classes.join(', ')}.`));
    }
  }
  requireChoice(featState.selectionIssue);
  if (language && wizardAdeptPreview({...draft, featureChoices}, feats, existing)?.valid === false) requireChoice(adeptReplacementIssue());
  const input: CharacterInput = {
    name: snapshot.characterName, playerName: draft.playerName || undefined,
    raceId: draft.raceId, subraceId: draft.subraceId || undefined, backgroundId: draft.backgroundId,
    customBackground: fixedBackground, classes, baseAbilityScores: draft.baseAbilityScores,
    abilityScoresAreFinal: draft.abilityScoresAreFinal, racialAbilityBonuses,
    levelChoices: draft.levelChoices,
    selectedFeatIds: feats,
    ruleChoices: choices.map(row => ({
      choiceId: row.choiceId, ownerType: row.ownerType, ownerId: row.ownerId, classId: row.classId,
      optionType: row.optionType, optionId: row.id, level: row.level, metadataJson: row.metadata_json,
    })),
    skillProficiencies: rules.proficientSkills.map(row => row.id),
    languages: unique([...parseJson<string[]>(rules.race?.languages_json, []), ...(fixedBackground?.languages ?? []),
      ...choices.filter(row => row.optionType === 'language').map(row => row.id)]),
    toolProficiencies: rules.proficientTools.map(row => row.id),
    spells: selectedSpells.map(spellId => ({ spellId, isPrepared: false })),
    inventory, gold: snapshot.gold, silver: snapshot.silver, copper: snapshot.copper,
  };
  const computed = await buildCharacter(input, provider);
  const spellcastingSources = new Map(selectedSpells.flatMap(id => {
    const source = assigned.get(id) ?? wizardSpellSource(eligible.get(id) ?? [], retained[id]);
    return source ? [[id, source] as const] : [];
  }));
  return {snapshot, computed, selectedSpells, spellcastingSources};
}

export async function desktopWizardReview(draft: NativeEquipmentDraft, rules: WizardRules, existing?: CharacterRecord | null) {
  if (!rules.race || !draft.classes.length || (!rules.background && !draft.customBackground)) return {};
  try {
    const {snapshot, computed, selectedSpells} = await assembleDesktopBuild(draft, rules, existing);
    return {
      computed: createComputedSnapshot(computed),
      spellCount: selectedSpells.length,
      equipmentCount: snapshot.inventory.length,
      equipmentQuantity: snapshot.inventory.reduce((sum, row) => sum + row.quantity, 0),
      currency: {gold: snapshot.gold, silver: snapshot.silver, copper: snapshot.copper},
    };
  } catch {
    return {problem: issue('战斗预览计算失败。请检查构筑选择或重试。', 'Could not calculate the combat preview. Review your build or retry.')};
  }
}
