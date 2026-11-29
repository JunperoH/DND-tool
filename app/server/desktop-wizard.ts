import { getCharactersDb, getDnd5eDb, queryAll, queryOne } from './db.js';
import { loadCharacterRecord } from './character-store.js';
import { readCombatState } from '../shared/combat.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { SqlRuleDataProvider } from './character-derivation.js';
import { resolveChoiceOptions } from './choice-resolver.js';
import { attachRuleRelationsToAll } from './rule-relations.js';
import { readSpellList } from './routes/spells.js';
import { buildCharacter } from '../src/engine/character-builder.js';
import { abilityModifier, parseJson, type CharacterInput, type ClassData } from '../src/engine/types.js';
import { applyRacialBonuses, validatePointBuy } from '../src/engine/ability-scores.js';
import { checkAllMulticlassPrereqs } from '../src/engine/multiclass.js';
import { copperToCurrency } from '../src/engine/equipment.js';
import { getCantripCount, getSingleClassSlots, getSpellsKnownCount, getSpellcastingType, SPELLCASTING_ABILITY_MAP } from '../src/engine/spell-slots.js';
import { buildCharacterDocument, prepareLegacyCharacterForEditing, restoreCharacterDocument } from '../src/lib/character-document.js';
import { getDefaultRacialBonuses, getRacialBonusAmounts, raceRequiresSubrace, validateCustomRacialBonuses } from '../src/lib/racial.js';
import { fixedRacialSkillIds, buildClassProficiencyGroups } from '../src/lib/skill-choice-groups.js';
import { TOOL_PROFICIENCY_GEAR_IDS, VEHICLE_PROFICIENCIES } from '../src/lib/fixed-proficiencies.js';
import { EXPANSION_RULE_SOURCES, RULE_SOURCE_LABELS, RULE_SOURCE_LABELS_EN } from '../src/lib/source-labels.js';
import { savedWizardSpellSources, wizardSpellSource } from '../src/lib/wizard-spell-source.js';
import { isManagedSorcererSpellOwner, sorcererBonusSpells, withoutManagedSorcererSpellChoices } from '../src/lib/sorcerer-bonus-spells.js';
import { hitPointValidation } from '../src/lib/wizard-hit-points.js';
import type { ClassSummary, FeatSummary, FeatureSummary, RaceSummary } from '../src/lib/api.js';
import type { WizardSnapshot } from '../src/stores/character-creation.js';
import { abilityImprovementOpportunities, deriveActiveFeatureIds } from '../src/lib/feature-choice-groups.js';
import { characterArmorProficiencies, checkFeatPrerequisites, computeFeatAwareAbilityScores, hasClassSpellcastingCapability } from '../src/lib/feat-prerequisites.js';
import { validateCustomBackground } from '../src/lib/custom-background.js';
import { desktopProficiencyOptions } from './desktop-proficiencies.js';

function ruleRace(raceId: string): RaceSummary | null {
  const db = getDnd5eDb();
  const row = queryOne(db, 'SELECT * FROM races WHERE id=?', [raceId]);
  if (!row) return null;
  return { ...row, subraces: queryAll(db, 'SELECT * FROM subraces WHERE race_id=?', [raceId]) } as unknown as RaceSummary;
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
    const spells = readSpellList({ classId, subclassId }).filter(row =>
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
  const sections = draft.classes.map(cls => {
    const subclassList = queryAll(db, 'SELECT * FROM subclasses WHERE class_id=? ORDER BY unlock_level, name_en', [cls.classId]).filter(active);
    const features = attachRuleRelationsToAll(db, queryAll(db, `
      SELECT * FROM class_features WHERE class_id=? AND level <= ? AND
        (subclass_id IS NULL OR subclass_id='' OR subclass_id=?) ORDER BY level, name_en
    `, [cls.classId, cls.level, cls.subclassId ?? '']), 'class_feature').filter(active);
    const abilityLevels = abilityImprovementOpportunities(features as unknown as FeatureSummary[], cls.level);
    return { ...cls, subclasses: subclassList, features, asi: abilityLevels,
      hitDie: byClass.get(cls.classId)?.hit_die ?? 8 };
  });
  const owners = new Map<string, { classId?: string; level: number }>();
  if (draft.raceId) owners.set(draft.raceId, { level: 0 });
  if (draft.subraceId) owners.set(draft.subraceId, { level: 0 });
  if (draft.backgroundId) owners.set(draft.backgroundId, { level: 0 });
  const traits = [
    ...parseJson<string[]>(race?.traits_json, []),
    ...parseJson<string[]>((race?.subraces.find(sub => sub.id === draft.subraceId) as { traits_json?: string } | undefined)?.traits_json, []),
  ];
  for (const traitId of traits) owners.set(traitId, { level: 0 });
  for (const group of sections) {
    owners.set(group.classId, { classId: group.classId, level: group.level });
    if (group.subclassId) owners.set(group.subclassId, { classId: group.classId, level: group.level });
    const activeFeatures = deriveActiveFeatureIds(group.features as unknown as FeatureSummary[], draft.featureChoices);
    for (const feature of group.features) {
      if (activeFeatures.has(String(feature.id))) owners.set(String(feature.id), { classId: group.classId, level: Number(feature.level) });
    }
  }
  for (const choice of draft.levelChoices) if (choice.featId) owners.set(choice.featId, { classId: choice.classId, level: choice.level });
  const groups = [...owners].flatMap(([ownerId, owner]) => queryAll(db, `
    SELECT * FROM feature_choices WHERE owner_id=? AND choice_type NOT IN ('Race Variant', 'Sub Race') ORDER BY id
  `, [ownerId])
    .flatMap(item => {
      if (item.choice_type === 'Spell' && isManagedSorcererSpellOwner(ownerId)) return [];
      const result = resolveChoiceOptions(db, String(item.id), { enabledSources: [...enabled] });
      return result?.options.length ? [{ ...result.choice, ...owner, id:String(item.id), owner_type:String(item.owner_type),
        owner_id:String(item.owner_id), choice_type:String(item.choice_type), choose_count:Number(item.choose_count), options: result.options }] : [];
    }));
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
  const casters = spellChoices(draft, byClass, race, bonusIds, shadowDarkness);
  const automaticSpellIds = [...bonusIds];
  if (shadowDarkness && !casters.some(caster => caster.spells.some(spell => spell.id === 'darkness'))) automaticSpellIds.push('darkness');
  const grants = [...(bonus?.ids ?? []), ...(shadowDarkness ? ['darkness'] : [])];
  return {
    race, raceNeedsSubrace: race ? raceRequiresSubrace(race) : false, classes, sections, groups, background,
    racialBonuses: racialBonuses(draft, race),
    racialAmounts: race ? getRacialBonusAmounts(race, draft.subraceId, draft.featureChoices) : [],
    skillGroups, proficiencyReplacements: proficiency.replacements,
    expertiseGroups:proficiency.expertiseGroups, proficiencyChanges:proficiency.changes,
    proficiencySources:proficiency.sources,
    skillStepReady:proficiency.ready, proficientSkills:proficiency.proficientSkills, proficientTools:proficiency.proficientTools,
    skillProficiencies:proficiency.skillProficiencies,
    automaticSpellIds,
    bonusSpells: grants.map(id => ({...(queryOne(db, 'SELECT id, name_zh, name_en, level FROM spells WHERE id=?', [id]) ?? { id }), replaceable: bonusIds.has(id)})),
    casters };
}

type Copy = (zh: string, en: string) => string;

function checkSpellBudget(spells: string[], casters: ReturnType<typeof spellChoices>, cantrip: boolean, copy: Copy) {
  const slots = casters.flatMap(caster => Array.from({ length: cantrip ? caster.cantrips : caster.known }, () =>
    new Set(caster.spells.filter(row => (row.level === 0) === cantrip).map(row => String(row.id)))));
  if (!slots.length && !spells.length) return;
  const zh = cantrip ? '戏法' : '已知/准备法术';
  const en = cantrip ? 'cantrips' : 'known or prepared spells';
  if (spells.length !== slots.length) throw new Error(copy(
    `请选择 ${slots.length} 个${zh}，当前选择 ${spells.length} 个。`,
    `Choose ${slots.length} ${en}. You selected ${spells.length}.`,
  ));
  const assigned = new Map<number, string>();
  const place = (spell: string, visited: Set<number>): boolean => slots.some((allowed, index) => {
    if (!allowed.has(spell) || visited.has(index)) return false;
    visited.add(index);
    const previous = assigned.get(index);
    if (previous !== undefined && !place(previous, visited)) return false;
    assigned.set(index, spell);
    return true;
  });
  if (!spells.every(spell => place(spell, new Set()))) throw new Error(copy(
    `部分${zh}超出对应职业名额，请检查已选项。`,
    `Some ${en} exceed the allowance for their class. Review your selections.`,
  ));
}

export function wizardCatalogue() {
  const db = getDnd5eDb();
  const tables = ['races', 'classes', 'backgrounds', 'skills', 'languages', 'feats', 'equipment_categories'] as const;
  return {
    sources: EXPANSION_RULE_SOURCES.map(id => ({ id, name_zh: RULE_SOURCE_LABELS[id], name_en: RULE_SOURCE_LABELS_EN[id] ?? id })),
    ...Object.fromEntries(tables.map(table => [table, queryAll(db, `SELECT * FROM ${table} ORDER BY name_en`)])),
    tools: [...queryAll(db, `SELECT id, name_zh, name_en FROM equipment WHERE category='tools'
      OR id IN (${TOOL_PROFICIENCY_GEAR_IDS.map(() => '?').join(', ')}) ORDER BY name_en`, [...TOOL_PROFICIENCY_GEAR_IDS]),
      ...VEHICLE_PROFICIENCIES],
  };
}

export async function prepareDesktopBuild(draft: WizardSnapshot, id?: number, language: 'zh' | 'en' = 'zh') {
  const isZh = language === 'zh';
  const copy: Copy = (zh, en) => isZh ? zh : en;
  const db = getDnd5eDb();
  const existing = id === undefined ? undefined : loadCharacterRecord(getCharactersDb(), id);
  if (id !== undefined && !existing) throw new Error(copy('找不到角色', 'Character not found.'));
  if (!draft.characterName.trim()) throw new Error(copy('请输入角色姓名', 'Enter a character name.'));
  if (!draft.raceId || !draft.backgroundId || !draft.classes.length || draft.classes.reduce((sum, it) => sum + it.level, 0) > 20) {
    throw new Error(copy('请检查种族、职业、背景和角色等级', 'Check the race, classes, background, and character level.'));
  }
  if (draft.abilityMode === 'pointbuy' && !validatePointBuy(draft.baseAbilityScores).valid) throw new Error(copy('请用完 27 点购点额度', 'Spend all 27 point-buy points.'));
  const rules = buildChoices(draft, existing);
  if (!rules.race || (rules.raceNeedsSubrace && !draft.subraceId)) throw new Error(copy('请选择亚种', 'Choose a subrace.'));
  if (draft.racialBonusMode === 'tasha' && !draft.abilityScoresAreFinal) {
    const valid = validateCustomRacialBonuses(rules.racialAmounts, draft.customRacialBonuses, draft.baseAbilityScores, isZh);
    if (!valid.valid) throw new Error(valid.message);
  }
  if (draft.backgroundId === 'custom') {
    if (!draft.customBackground) throw new Error(copy('请完成自设背景。', 'Complete the custom background.'));
    const valid = validateCustomBackground(draft.customBackground, isZh);
    if (!valid.valid) throw new Error(valid.message);
  }
  const classError = hitPointValidation(draft.classes, new Map(rules.sections.map(cls => [cls.classId, cls.hitDie])), isZh);
  if (classError) throw new Error(classError);
  for (const cls of rules.sections) {
    const legal = cls.subclasses.filter(row => Number(row.unlock_level) <= cls.level);
    if (legal.length && !cls.subclassId) {
      throw new Error(copy('当前等级已有子职可选，请在职业步骤选择', 'Your class level unlocks a subclass. Choose one in the Class step.'));
    }
    if (cls.subclassId && !legal.some(row => row.id === cls.subclassId)) {
      throw new Error(copy('所选子职不属于当前职业、等级或启用的规则包。', 'The subclass is unavailable for your class, level, or enabled sources.'));
    }
  }
  for (const plan of rules.proficiencyReplacements) {
    if (!plan.complete) {
      const progress = `${plan.validSelectedIds.length}/${plan.requiredCount}`;
      throw new Error(copy(`请在「技能」步骤完成${plan.kind === 'skill' ? '技能' : '工具'}熟练替代（${progress}）。`,
        `Finish choosing replacement ${plan.kind} proficiencies in the Skills step (${progress}).`));
    }
  }
  const featureChoices = withoutManagedSorcererSpellChoices({...draft.featureChoices});
  for (const [key, normalized] of Object.entries(rules.proficiencyChanges)) {
    if (normalized?.length) featureChoices[key] = normalized;
    else delete featureChoices[key];
  }
  const skills = rules.skillProficiencies;
  const choices = Object.values(featureChoices).flat();
  const grants = choices.filter(row => row.optionType === 'spell').map(row => row.id);
  const eligible = new Map<string, string[]>();
  for (const cls of rules.casters) {
    for (const spell of cls.spells) {
      const id = String(spell.id);
      eligible.set(id, [...(eligible.get(id) ?? []), cls.classId]);
    }
  }
  const bonusIds = new Set(rules.automaticSpellIds);
  const chosenSpells = draft.selectedSpells.filter(spell => !bonusIds.has(spell));
  const invalid = chosenSpells.filter(spellId => !eligible.has(spellId) && !grants.includes(spellId));
  if (invalid.length) throw new Error(copy(`部分法术超出职业或环位限制：${invalid.join('、')}`,
    `These spells exceed class or spell-level restrictions: ${invalid.join(', ')}.`));
  const selectedSpells = [...new Set([...chosenSpells, ...grants])];
  const listed = new Map(rules.casters.flatMap(caster => caster.spells.map(row => [row.id, row.level])));
  const selectedRegular = [...new Set(chosenSpells)].filter(id => listed.has(id));
  checkSpellBudget(selectedRegular.filter(id => listed.get(id) === 0), rules.casters, true, copy);
  checkSpellBudget(selectedRegular.filter(id => listed.get(id) !== 0), rules.casters, false, copy);
  const racialAbilityBonuses = racialBonuses(draft, rules.race);
  const fixedBackground = draft.backgroundId === 'custom' ? draft.customBackground : undefined;
  const inventory = existing ? restoreCharacterDocument(existing).inventory : draft.inventory;
  const provider = new SqlRuleDataProvider(db);
  const spending = !existing && draft.equipmentMode === 'free' ? (await Promise.all(inventory.map(async item =>
    item.quantity * (await provider.getEquipment(item.equipmentId)).cost_cp))).reduce((sum, amount) => sum + amount, 0) : 0;
  if (spending > 10_000) throw new Error(copy('自由选购花费超过 100 金币。', 'Equipment purchases exceed the 100 GP budget.'));
  const currency = existing ? { gold: existing.gold, silver: existing.silver, copper: existing.copper }
    : copperToCurrency(draft.equipmentMode === 'free' ? 10_000 - spending : 0);
  const snapshot = { ...draft, featureChoices, selectedSpells: chosenSpells, skillProficiencies: skills, inventory, characterName: draft.characterName.trim(), ...currency };
  const unique = (values: string[]) => [...new Set(values)];
  const feats = unique([...draft.levelChoices.flatMap(entry => entry.featId ? [entry.featId] : []),
    ...choices.filter(row => row.optionType === 'feat').map(row => row.id)]);
  const featRows = feats.map(id => queryOne(db, 'SELECT * FROM feats WHERE id=?', [id]) as unknown as FeatSummary | null);
  if (featRows.some(row => !row)) throw new Error(copy('专长资料缺失，请返回专长步骤。', 'A feat is unavailable. Return to the Feats step.'));
  const classMap = new Map(rules.classes.map(row => [row.id, row]));
  const actualScores = draft.abilityScoresAreFinal ? draft.baseAbilityScores : computeFeatAwareAbilityScores(
    draft.baseAbilityScores, racialAbilityBonuses, draft.levelChoices,
    featRows.flatMap(row => row ? [row] : []),
    choices.filter(row => row.ownerType === 'feat' && row.optionType === 'ability_score').map(row => row.id),
  );
  if (draft.classes.length > 1) {
    const failures = checkAllMulticlassPrereqs(draft.classes, classMap, actualScores).filter(result => !result.passed);
    if (failures.length) {
      const classes = failures.map(({classId}) => classMap.get(classId)?.[isZh ? 'name_zh' : 'name_en'] ?? classId);
      throw new Error(copy(`兼职业属性不足：${classes.join('、')}`, `Ability scores do not meet multiclass prerequisites: ${classes.join(', ')}.`));
    }
  }
  const spellcastingFeature = hasClassSpellcastingCapability(draft.classes, classMap);
  const armorProficiencies = characterArmorProficiencies(draft.classes, classMap, feats);
  for (const feat of featRows) {
    if (feat && !checkFeatPrerequisites(feat, { abilityScores: actualScores, armorProficiencies,
      canCastSpell: selectedSpells.length > 0 || spellcastingFeature, hasSpellcastingFeature: spellcastingFeature,
      raceIds: [draft.raceId, draft.subraceId],
    }).met) throw new Error(copy(`不满足专长前提：${feat.name_zh ?? feat.name_en}`, `Feat prerequisites not met: ${feat.name_en}.`));
  }
  const input: CharacterInput = {
    name: snapshot.characterName, playerName: draft.playerName || undefined,
    raceId: draft.raceId, subraceId: draft.subraceId || undefined, backgroundId: draft.backgroundId,
    customBackground: fixedBackground, classes: draft.classes, baseAbilityScores: draft.baseAbilityScores,
    abilityScoresAreFinal: draft.abilityScoresAreFinal, racialAbilityBonuses,
    levelChoices: draft.levelChoices,
    selectedFeatIds: feats,
    ruleChoices: choices.map(row => ({
      choiceId: row.choiceId, ownerType: row.ownerType, ownerId: row.ownerId, classId: row.classId,
      optionType: row.optionType, optionId: row.id, level: row.level, metadataJson: row.metadata_json,
    })),
    skillProficiencies: rules.proficientSkills.map(row => row.id),
    languages: unique([...parseJson<string[]>(rules.race.languages_json, []), ...(fixedBackground?.languages ?? []),
      ...choices.filter(row => row.optionType === 'language').map(row => row.id)]),
    toolProficiencies: rules.proficientTools.map(row => row.id),
    spells: selectedSpells.map(spellId => ({ spellId, isPrepared: false })),
    inventory, gold: snapshot.gold, silver: snapshot.silver, copper: snapshot.copper,
  };
  const computed = await buildCharacter(input, provider);
  const retained = savedWizardSpellSources(existing?.spells);
  const spellcastingSources = new Map(selectedSpells.flatMap(id => {
    const source = wizardSpellSource(eligible.get(id) ?? [], retained[id]);
    return source ? [[id, source] as const] : [];
  }));
  return buildCharacterDocument({ snapshot, computed, selectedSpells, spellcastingSources, existing: existing ?? undefined });
}
