// ============================================================
// SpellStep — Spell selection with D&D 5e spell slot & budget
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import {
  useWizardStore,
  type FeatureChoice,
} from '@/stores/character-creation';
import {
  api,
  type ClassSummary,
  type FeatureSummary,
  type RuleChoiceOptionSummary,
  type RuleChoiceSummary,
  type SpellSummary,
} from '@/lib/api';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SearchIcon, XIcon } from 'lucide-react';
import {
  getSingleClassSlots,
  calculateRegularSpellSlots,
  calculatePactSlots,
  getSpellsKnownCount,
  getCantripCount,
  splitSpellSlotPools,
  SPELLCASTING_ABILITY_MAP,
  getSpellcastingType,
} from '@/engine/spell-slots';
import { applyRacialBonuses } from '@/engine/ability-scores';
import { abilityModifier } from '@/engine/types';
import type { AbilityBonus, AbilityScores, ClassData } from '@/engine/types';
import { fetchDefaultRacialBonuses } from '@/lib/racial';
import { selectedOptionIdsByType } from '@/lib/rule-choice-selections';
import { RACE_CHOICE_OWNER_TYPES } from '@/lib/race-choice-groups';
import { activeRaceChoices } from '@/lib/race-choice-groups';
import {
  matchesSpellSearch,
  SPELL_SCHOOL_ZH,
} from '@/lib/spell-search';
import { ruleSourceLabel } from '@/lib/source-labels';
import { localizeSpellCastingTime, localizeSpellDuration, localizeSpellRange } from '@/lib/spell-presentation';
import { useSpellEquipmentLocale } from './spell-equipment-locale';
import { divineAffinityOwner } from '../../../shared/sorcerer-origin';

// ---- Constants ----

const CASTER_LABEL: Record<string, string> = {
  full: '完整施法者',
  half: '半施法者',
  artificer: '奇械师施法（向上取半）',
  third: '三分之一施法者',
  tertiary: '三分之一施法者',
  pact: '契约魔法',
};

const SPELL_CHOICE_LABELS: Record<string, string> = {
  'Spell, Divine Magic': '神圣魔法额外法术',
  'Additional Magic Secrets': '额外魔法秘密',
  'Acolyte of Nature': '自然侍僧戏法',
  'Bonus Cantrip (Druid)': '额外德鲁伊戏法',
  'Cantrip (Arcane Trickster)': '诡术师戏法',
  'Cantrip (Eldritch Knight)': '奥法骑士戏法',
  'Improved Minor Illusion': '强化次级幻影',
  'Spell (Arcane Trickster)': '诡术师法术',
  'Spellcasting (Eldritch Knight)': '奥法骑士法术',
  'Spell Sniper': '法术射手戏法',
  'Wizard Cantrip (High Elf)': '高等精灵戏法',
};

const KNOWN_CASTERS = new Set(['bard', 'sorcerer', 'warlock', 'ranger']);
const EMPTY_ABILITY_BONUSES: AbilityBonus[] = [];
const EMPTY_SPELLS: SpellSummary[] = [];

function isKnownCaster(classId: string): boolean {
  return KNOWN_CASTERS.has(classId);
}

function levelLabel(level: number, isZh: boolean): string {
  return level === 0 ? (isZh ? '戏法' : 'Cantrips') : (isZh ? `${level}环` : `Level ${level}`);
}

function levelSlotLabel(idx: number, isZh: boolean): string {
  return isZh ? `${idx + 1}环` : `Level ${idx + 1}`;
}

function spellOptionLevel(option: RuleChoiceOptionSummary): number | null {
  try {
    const value = Number(
      (JSON.parse(option.metadata_json ?? '{}') as { level?: unknown }).level,
    );
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

// ---- Per-class spell info ----

interface CasterInfo {
  classId: string;
  subclassId?: string;
  name_zh: string | null;
  name_en: string;
  level: number;
  spellcastingType: string;
  slots: number[];          // [1st..9th] slot counts
  maxSpellLevel: number;   // highest spell level with slots > 0
  spellsBudget: number;    // how many spells this class knows/prepares
  cantripBudget: number;   // how many cantrips this class knows
  noSpellcastingYet: boolean;  // half/tertiary casters before they unlock spellcasting
}

interface DatabaseSpellChoiceGroup {
  choice: RuleChoiceSummary;
  classId?: string;
  options: RuleChoiceOptionSummary[];
  warnings: string[];
}

// ---- Component ----

export default function SpellStep() {
  const { tx, isZh, ruleName } = useSpellEquipmentLocale();
  const locale = isZh ? 'zh' : 'en';
  const {
    classes,
    selectedSpells,
    toggleSpell,
    setSpells,
    baseAbilityScores,
    customRacialBonuses,
    racialBonusMode,
    raceId,
    subraceId,
    featureChoices,
    levelChoices,
    toggleFeatureChoice,
    setFeatureGroup,
    clearFeatureGroup,
    pruneChoicesByOptionType,
    setStepValidation,
  } = useWizardStore();

  const [allClasses, setAllClasses] = useState<ClassSummary[]>([]);
  const [classesLoaded, setClassesLoaded] = useState(false);
  const [classesError, setClassesError] = useState<string | null>(null);
  const [classesLoadAttempt, setClassesLoadAttempt] = useState(0);
  const [spellLoadAttempt, setSpellLoadAttempt] = useState(0);
  const [databaseLoadAttempt, setDatabaseLoadAttempt] = useState(0);
  const [spellResult, setSpellResult] = useState<{
    key: string;
    spells: SpellSummary[];
    classSpellIds: Record<string, string[]>;
    error: string | null;
  } | null>(null);
  const [databaseChoiceResult, setDatabaseChoiceResult] = useState<{
    key: string;
    groups: DatabaseSpellChoiceGroup[];
    error: string | null;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // ---- Default racial bonuses (fetched lazily for "default" mode) ----
  const racialAbilityChoiceKey = selectedOptionIdsByType(
    featureChoices,
    'ability_score',
    RACE_CHOICE_OWNER_TYPES,
  ).sort().join(',');
  const racialBonusKey = racialBonusMode === 'default' && raceId
    ? `${raceId}:${subraceId ?? ''}:${racialAbilityChoiceKey}`
    : null;
  const [racialBonusResult, setRacialBonusResult] = useState<{
    key: string;
    bonuses: AbilityBonus[];
  } | null>(null);

  useEffect(() => {
    if (!racialBonusKey || !raceId) return;
    let cancelled = false;
    fetchDefaultRacialBonuses(raceId, subraceId, featureChoices)
      .then((b) => {
        if (!cancelled) setRacialBonusResult({ key: racialBonusKey, bonuses: b });
      })
      .catch(() => {
        if (!cancelled) {
          setRacialBonusResult({ key: racialBonusKey, bonuses: EMPTY_ABILITY_BONUSES });
        }
      });
    return () => { cancelled = true; };
  }, [featureChoices, raceId, subraceId, racialBonusKey]);

  const defaultRacialBonuses = racialBonusResult?.key === racialBonusKey
    ? racialBonusResult.bonuses
    : EMPTY_ABILITY_BONUSES;

  // ---- Compute final ability scores (base + racial) ----

  const finalScores = useMemo<AbilityScores>(() => {
    const bonuses =
      racialBonusMode === 'tasha' ? customRacialBonuses : defaultRacialBonuses;
    return applyRacialBonuses(baseAbilityScores, bonuses);
  }, [baseAbilityScores, customRacialBonuses, defaultRacialBonuses, racialBonusMode]);

  // ---- Fetch all classes once ----

  useEffect(() => {
    let cancelled = false;
    api.getClasses()
      .then((data) => {
        if (!cancelled) {
          setAllClasses(data);
          setClassesLoaded(true);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setClassesError(error instanceof Error ? error.message : String(error));
          setClassesLoaded(true);
        }
      });
    return () => { cancelled = true; };
  }, [classesLoadAttempt]);

  // ---- Identify spellcasting classes and compute their info ----

  const { casterInfos, pendingCasterInfos } = useMemo(() => {
    if (allClasses.length === 0 || classes.length === 0) {
      return { casterInfos: [] as CasterInfo[], pendingCasterInfos: [] as CasterInfo[] };
    }

    const results: CasterInfo[] = [];

    for (const wc of classes) {
      const cls = allClasses.find((c) => c.id === wc.classId);
      if (!cls) continue;
      const spellcastingType = getSpellcastingType(wc, cls as unknown as ClassData);
      if (!spellcastingType || spellcastingType === 'none') continue;

      const classData = {
        ...cls,
        spellcasting_type: spellcastingType,
        spellcasting_ability_id: spellcastingType === 'tertiary'
          ? 'int'
          : cls.spellcasting_ability_id,
      } as unknown as ClassData;
      const slots = getSingleClassSlots(classData, wc.level, wc.subclassId || undefined);
      const maxSpellLevel = slots.reduce(
        (max, count, idx) => (count > 0 ? idx + 1 : max),
        0,
      );

      // Compute spellcasting ability modifier for budget
      const ability = SPELLCASTING_ABILITY_MAP[cls.id] ?? 'wis';
      const mod = abilityModifier(finalScores[ability] ?? 10);
      // Eldritch Knight / Arcane Trickster selections are represented by
      // level-specific database choice groups, including school restrictions.
      const databaseDrivenTertiary = spellcastingType === 'tertiary';
      const budget = databaseDrivenTertiary
        ? 0
        : getSpellsKnownCount(cls.id, wc.level, mod);
      const cantrips = databaseDrivenTertiary
        ? 0
        : getCantripCount(cls.id, wc.level, wc.subclassId || undefined);

      // Half-casters at Lv1 (Ranger, Paladin) have no spellcasting yet.
      // Also covers tertiary casters before they unlock (Fighter/Rogue below Lv3).
      const noSpellcastingYet = budget === 0 && cantrips === 0 && maxSpellLevel === 0;

      results.push({
        classId: cls.id,
        subclassId: wc.subclassId,
        name_zh: cls.name_zh,
        name_en: cls.name_en,
        level: wc.level,
        spellcastingType,
        slots,
        maxSpellLevel,
        spellsBudget: budget,
        cantripBudget: cantrips,
        noSpellcastingYet,
      });
    }

    return {
      casterInfos: results.filter((ci) => !ci.noSpellcastingYet),
      pendingCasterInfos: results.filter((ci) => ci.noSpellcastingYet),
    };
  }, [allClasses, classes, finalScores]);

  const casterClassIds = useMemo(
    () => casterInfos
      .map((c) => `${c.classId}:${c.subclassId ?? ''}`)
      .sort()
      .join(','),
    [casterInfos],
  );
  const spellLoadKey = `${casterClassIds}|${spellLoadAttempt}`;
  const spells = spellResult?.key === spellLoadKey
    ? spellResult.spells
    : EMPTY_SPELLS;
  const spellError = spellResult?.key === spellLoadKey
    ? spellResult.error
    : null;
  const loading = casterClassIds.length > 0 && spellResult?.key !== spellLoadKey;

  useEffect(() => {
    if (!casterClassIds) return;
    const casters = casterInfos;
    let cancelled = false;

    Promise.all(
      casters.map((caster) => api.getSpells({
        class: caster.classId,
        subclass: caster.subclassId,
      })),
    )
      .then((results) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const unique: SpellSummary[] = [];
        for (const list of results) {
          for (const spell of list) {
            if (!seen.has(spell.id)) {
              seen.add(spell.id);
              unique.push(spell);
            }
          }
        }
        setSpellResult({
          key: spellLoadKey,
          spells: unique,
          classSpellIds: Object.fromEntries(
            casters.map((caster, index) => [
              caster.classId,
              results[index].map((spell) => spell.id),
            ]),
          ),
          error: null,
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setSpellResult({
            key: spellLoadKey,
            spells: [],
            classSpellIds: {},
            error: error instanceof Error ? error.message : String(error),
          });
        }
      });

    return () => { cancelled = true; };
  }, [casterClassIds, casterInfos, spellLoadAttempt, spellLoadKey]);

  const selectedFeatIds = useMemo(
    () => [...new Set([
      ...levelChoices
        .filter((choice) => choice.type === 'feat' && choice.featId)
        .map((choice) => choice.featId!),
      ...selectedOptionIdsByType(featureChoices, 'feat'),
    ])].sort(),
    [featureChoices, levelChoices],
  );
  const databaseChoiceKey = [
    raceId,
    subraceId,
    ...classes.map(
      (item) => `${item.classId}:${item.level}:${item.subclassId ?? ''}`,
    ),
    ...selectedFeatIds,
    ...casterInfos.map(caster => `${caster.classId}:spell-level:${caster.maxSpellLevel}`),
    ...selectedOptionIdsByType(featureChoices, 'class_feature').filter(divineAffinityOwner).sort(),
    databaseLoadAttempt,
  ].join('|');

  useEffect(() => {
    let cancelled = false;
    const loadDatabaseChoices = async () => {
      const entries: Array<{
        choice: RuleChoiceSummary;
        classId?: string;
      }> = [];

      const featureLists = await Promise.all(
        classes.map((item) => api.getFeatures(item.classId, item.level)),
      );
      classes.forEach((wizardClass, index) => {
        const visible = (featureLists[index] as FeatureSummary[]).filter(
          (feature) =>
            (!feature.subclass_id || feature.subclass_id === wizardClass.subclassId)
            && (!divineAffinityOwner(feature.id) || selectedOptionIdsByType(featureChoices, 'class_feature').includes(feature.id)),
        );
        for (const feature of visible) {
          for (const choice of feature.choices ?? []) {
            if (
              choice.choice_type === 'Spell'
              && choice.level <= wizardClass.level
            ) {
              entries.push({ choice, classId: wizardClass.classId });
            }
          }
        }
      });

      if (raceId) {
        const race = await api.getRace(raceId);
        for (const choice of activeRaceChoices(race, subraceId)) {
          if (choice.choice_type === 'Spell') entries.push({ choice });
        }
      }

      const featDetails = await Promise.all(
        selectedFeatIds.map((featId) => api.getFeat(featId)),
      );
      for (const feat of featDetails) {
        for (const choice of feat.choices ?? []) {
          if (choice.choice_type === 'Spell') entries.push({ choice });
        }
      }

      const uniqueEntries = [...new Map(
        entries.map((entry) => [entry.choice.id, entry]),
      ).values()];
      const groups = await Promise.all(uniqueEntries.map(async (entry) => {
        if ((entry.choice.options?.length ?? 0) > 0 && !divineAffinityOwner(entry.choice.owner_id)) {
          return {
            ...entry,
            options: entry.choice.options ?? [],
            warnings: [],
          };
        }
        const divine = divineAffinityOwner(entry.choice.owner_id);
        const caster = casterInfos.find(item => item.classId === entry.classId);
        const result = await api.resolveRuleChoice(entry.choice.id, divine ? { maxSpellLevel: caster?.maxSpellLevel ?? 1 } : undefined);
        return {
          ...entry,
          options: result.resolution.status === 'resolved'
            ? result.options.filter((option) => option.option_type === 'spell'
              && (!divine || (caster?.level ?? 1) > 1 || option.is_default === 1))
            : [],
          warnings: result.resolution.warnings,
        };
      }));

      if (cancelled) return;
      pruneChoicesByOptionType(
        'spell',
        uniqueEntries.map((entry) => entry.choice.id),
        ['class_feature', 'race', 'subrace', 'race_trait', 'feat'],
      );

      for (const group of groups) {
        const defaults = group.options.filter((option) => option.is_default === 1);
        if (defaults.length === 0) continue;
        const currentSelections =
          useWizardStore.getState().featureChoices[group.choice.id] ?? [];
        if (divineAffinityOwner(group.choice.owner_id) && currentSelections.length === group.choice.choose_count
          && currentSelections.every(selected => group.options.some(option => option.option_id === selected.id))) continue;
        if (defaults.every((option) =>
          currentSelections.some((selected) => selected.id === option.option_id))) {
          continue;
        }
        setFeatureGroup(
          group.choice.id,
          defaults.slice(0, group.choice.choose_count).map((option) => ({
            id: option.option_id,
            choiceId: group.choice.id,
            ownerType: group.choice.owner_type,
            ownerId: group.choice.owner_id,
            optionType: option.option_type,
            classId: group.classId,
            level: group.choice.level,
            name_zh: option.name_zh,
            name_en: option.name_en ?? option.option_id,
            metadata_json: option.metadata_json,
          })),
        );
      }

      setDatabaseChoiceResult({
        key: databaseChoiceKey,
        groups,
        error: null,
      });
    };

    loadDatabaseChoices().catch((error) => {
      if (!cancelled) {
        setDatabaseChoiceResult({
          key: databaseChoiceKey,
          groups: [],
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });

    return () => { cancelled = true; };
  }, [databaseChoiceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentDatabaseChoices =
    databaseChoiceResult?.key === databaseChoiceKey
      ? databaseChoiceResult
      : null;
  const databaseGroups = currentDatabaseChoices?.groups ?? [];
  const databaseChoiceLoading = currentDatabaseChoices === null;
  const hasDatabaseSpellChoices = databaseGroups.length > 0;
  const activeDatabaseChoiceIds = new Set(
    databaseGroups.map((group) => group.choice.id),
  );
  const databaseSelectedSpellIds = [
    ...new Set(
      Object.entries(featureChoices)
        .filter(([choiceId]) => activeDatabaseChoiceIds.has(choiceId))
        .flatMap(([, choices]) => choices)
        .filter((choice) => choice.optionType === 'spell')
        .map((choice) => choice.id),
    ),
  ];

  const hasSpellcaster = casterInfos.length > 0 || hasDatabaseSpellChoices;

  // ---- Budget label (Known vs Prepared caster) ----
  const budgetLabel = useMemo(() => {
    if (casterInfos.length === 0) return '法术';
    const allKnown = casterInfos.every((ci) => isKnownCaster(ci.classId));
    const allPrepared = casterInfos.every((ci) => !isKnownCaster(ci.classId));
    if (allKnown) return '已知法术';
    if (allPrepared) return '准备法术';
    return '已知/准备法术';
  }, [casterInfos]);

  // ---- Total spell budget (sum across classes) ----
  const totalBudget = useMemo(
    () => casterInfos.reduce((sum, c) => sum + c.spellsBudget, 0),
    [casterInfos],
  );

  // ---- Total cantrip budget (sum across classes) ----
  const totalCantripBudget = useMemo(
    () => casterInfos.reduce((sum, c) => sum + c.cantripBudget, 0),
    [casterInfos],
  );

  // ---- Combined spell slot table for display ----
  // Regular spellcasting slots (multiclass combined, excluding pact magic)
  const regularSlots = useMemo(() => {
    const nonPactCasters = casterInfos.filter((c) => c.spellcastingType !== 'pact');
    if (nonPactCasters.length === 0) return [0, 0, 0, 0, 0, 0, 0, 0, 0];
    if (nonPactCasters.length === 1) return nonPactCasters[0].slots;
    // Multi-class: combine using effective caster level (pact excluded)
    const classDataMap = new Map<string, ClassData>();
    for (const cls of allClasses) {
      classDataMap.set(cls.id, cls as unknown as ClassData);
    }
    const charClasses = classes
      .filter((wc) => {
        const ci = casterInfos.find((c) => c.classId === wc.classId);
        return ci && ci.spellcastingType !== 'pact';
      })
      .map((wc) => ({ classId: wc.classId, level: wc.level, subclassId: wc.subclassId || undefined }));
    return calculateRegularSpellSlots(charClasses, classDataMap);
  }, [casterInfos, classes, allClasses]);

  // Pact magic slots (warlock only, always separate per D&D 5e rules)
  const pactInfo = useMemo(() => {
    const warlock = casterInfos.find((c) => c.spellcastingType === 'pact');
    if (!warlock) return null;
    return calculatePactSlots(warlock.level);
  }, [casterInfos]);

  // Display flags — regular and pact slots are rendered as SEPARATE pools:
  // - regular slots restore on Long Rest
  // - pact slots (warlock) restore on Short Rest, with a fixed max spell level
  // splitSpellSlotPools() ensures the UI never accidentally merges them.
  const slotPools = useMemo(
    () => splitSpellSlotPools(regularSlots, pactInfo),
    [regularSlots, pactInfo],
  );
  const hasRegularSlots = slotPools.regular.some((s) => s > 0);
  const hasPactSlots = slotPools.pact != null && slotPools.pact.slots > 0;

  // A multiclass character may only choose a spell when the specific class
  // offering that spell can cast that level. A shared global slot ceiling is
  // not sufficient (for example, Wizard 1 / Cleric 5 cannot learn a 3rd-level
  // wizard spell just because the cleric levels provide 3rd-level slots).
  const shadowBonus=classes.some(c=>c.classId==='sorcerer'&&c.subclassId==='shadow-magic'&&c.level>=3);
  const availableSpells = useMemo(() => {
    const classSpellIds = spellResult?.key === spellLoadKey
      ? spellResult.classSpellIds
      : {};
    return spells.filter((spell) => casterInfos.some((caster) =>
      !(shadowBonus&&caster.classId==='sorcerer'&&spell.id==='darkness') && (classSpellIds[caster.classId] ?? []).includes(spell.id)
      && (spell.level === 0 || spell.level <= caster.maxSpellLevel)));
  }, [casterInfos, spellLoadKey, spellResult, spells, shadowBonus]);
  const availableSpellMap = useMemo(
    () => new Map(availableSpells.map((spell) => [spell.id, spell])),
    [availableSpells],
  );

  useEffect(() => {
    if (!classesLoaded || loading || spellError) return;
    const next = selectedSpells.filter((id) => availableSpellMap.has(id));
    if (
      next.length !== selectedSpells.length
      || next.some((id, index) => id !== selectedSpells[index])
    ) {
      setSpells(next);
    }
  }, [
    availableSpellMap,
    classesLoaded,
    loading,
    selectedSpells,
    setSpells,
    spellError,
  ]);

  // ---- Cantrip budget enforcement ----
  const selectedCantrips = selectedSpells.filter((id) => {
    const s = availableSpellMap.get(id);
    return s && s.level === 0;
  }).length;
  const selectedLeveled = selectedSpells.filter(
    (id) => (availableSpellMap.get(id)?.level ?? 0) > 0,
  ).length;
  const cantripFull = selectedCantrips >= totalCantripBudget;

  const handleToggleSpell = (spellId: string) => {
      const spell = availableSpellMap.get(spellId);
      if (!spell) return;

      const isSelected = selectedSpells.includes(spellId);
      if (isSelected) {
        // Always allow deselecting
        toggleSpell(spellId);
        return;
      }
      if (databaseSelectedSpellIds.includes(spellId)) return;

      // Check budget: cantrips vs leveled spells
      if (spell.level === 0) {
        // Cantrip: enforce cantrip budget
        if (selectedCantrips >= totalCantripBudget) return;
      } else {
        // Leveled spell: enforce overall spell budget
        if (selectedLeveled >= totalBudget) return;
      }

      toggleSpell(spellId);
    };

  // ---- Filter spells: only show levels the character can access (plus cantrips) ----

  // ---- Group by spell level (cantrips first, then 1-maxLevel) ----

  const filteredSpells = useMemo(
    () => availableSpells.filter((spell) =>
      matchesSpellSearch(spell, searchQuery)),
    [availableSpells, searchQuery],
  );

  const grouped = useMemo(() => {
    const map = new Map<number, SpellSummary[]>();
    for (const spell of filteredSpells) {
      const arr = map.get(spell.level) || [];
      arr.push(spell);
      map.set(spell.level, arr);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [filteredSpells]);

  const databaseChoicesComplete = Boolean(
    currentDatabaseChoices
    && currentDatabaseChoices.error === null
    && databaseGroups.every((group) =>
      (featureChoices[group.choice.id] ?? []).length
        === group.choice.choose_count),
  );
  const spellBudgetsComplete = casterInfos.length === 0 || (
    selectedCantrips === totalCantripBudget
    && selectedLeveled === totalBudget
  );
  const stepValidation = useMemo(() => {
    if (!classesLoaded) return { valid: false, message: '正在加载职业施法数据…' };
    if (classesError) return { valid: false, message: '职业施法数据加载失败，请重新加载' };
    if (databaseChoiceLoading) return { valid: false, message: '正在加载数据库法术选择…' };
    if (currentDatabaseChoices?.error) {
      return { valid: false, message: '数据库法术选择加载失败，请重新加载' };
    }
    if (!databaseChoicesComplete) return { valid: false, message: '请完成全部数据库法术选择' };
    if (loading) return { valid: false, message: '正在加载职业法术列表…' };
    if (spellError) return { valid: false, message: '职业法术列表加载失败，请重新加载' };
    if (!spellBudgetsComplete) {
      return { valid: false, message: '请按额度选满戏法与已知/准备法术' };
    }
    return { valid: true };
  }, [
    classesError,
    classesLoaded,
    currentDatabaseChoices?.error,
    databaseChoiceLoading,
    databaseChoicesComplete,
    loading,
    spellBudgetsComplete,
    spellError,
  ]);

  useEffect(() => {
    setStepValidation(8, stepValidation);
  }, [setStepValidation, stepValidation]);

  // ---- Skip view for non-spellcasters ----

  if (!classesLoaded) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        {tx("正在加载职业施法数据...")}
      </div>
    );
  }

  if (classesError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-sm text-destructive">{tx("职业施法数据加载失败，请重新加载")}</p>
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setClassesLoaded(false);
            setClassesError(null);
            setClassesLoadAttempt((attempt) => attempt + 1);
          }}
        >
          {tx("重新加载")}
        </Button>
      </div>
    );
  }

  if (databaseChoiceLoading && casterInfos.length === 0) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        {tx("正在加载数据库法术选择...")}
      </div>
    );
  }

  if (currentDatabaseChoices?.error && casterInfos.length === 0) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-sm text-destructive">
          {tx("数据库法术选择加载失败，请重新加载")}
        </p>
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setDatabaseChoiceResult(null);
            setDatabaseLoadAttempt((attempt) => attempt + 1);
          }}
        >
          {tx("重新加载")}
        </Button>
      </div>
    );
  }

  if (!hasSpellcaster && allClasses.length > 0 && !databaseChoiceLoading) {
    if (pendingCasterInfos.length > 0) {
      const pendingNames = pendingCasterInfos.map(ruleName).join(isZh ? '、' : ', ');
      return (
        <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
          <p className="text-muted-foreground">
            {isZh ? `${pendingNames} 在 Lv2 解锁施法能力，当前等级无法选择法术` : `${pendingNames} unlock spellcasting at level 2. No spells can be selected at this level.`}
          </p>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
        <p className="text-muted-foreground">
          {tx("该角色配置没有施法职业，跳过此步骤")}
        </p>
      </div>
    );
  }

  // ---- Spellcaster view ----

  const budgetFull = selectedLeveled >= totalBudget;

  return (
    <div className="space-y-5">
      {shadowBonus&&<p data-testid="shadow-darkness-grant" className="text-sm">{isZh?'幽暗之瞳赠送黑暗术，不占下方术士已知法术名额；无需重复选择。':'Eyes of the Dark grants Darkness in addition to your sorcerer spells known; no separate selection is needed.'}</p>}
      {/* ===== Header: caster info + budget ===== */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">{tx("法术选择")}</h3>
          <div className="flex gap-2">
            {totalCantripBudget > 0 && (
              <Badge
                variant={cantripFull ? 'destructive' : selectedCantrips === 0 ? 'outline' : 'default'}
                className="tabular-nums"
              >
                {tx("戏法")} {selectedCantrips}/{totalCantripBudget}
              </Badge>
            )}
            {totalBudget > 0 && (
              <Badge
                variant={budgetFull ? 'destructive' : selectedLeveled === 0 ? 'outline' : 'default'}
                className="tabular-nums"
              >
                 {tx(budgetLabel)} {selectedLeveled}/{totalBudget}
              </Badge>
            )}
          </div>
        </div>

        {/* Per-class summary */}
        <div className="grid gap-2 sm:grid-cols-2">
          {casterInfos.map((info) => (
            <div
              key={info.classId}
              className="flex items-center justify-between rounded-lg border border-border/50 p-2.5"
            >
              <div>
                <span className="text-sm font-medium">{ruleName(info)}</span>
                <span className="ml-1.5 text-xs text-muted-foreground">
                  Lv.{info.level} · {tx(CASTER_LABEL[info.spellcastingType] ?? info.spellcastingType)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {info.cantripBudget > 0 && (
                  <Badge variant="outline" className="text-[11px] tabular-nums">
                    {tx("戏法")} {info.cantripBudget}
                  </Badge>
                )}
                {info.spellsBudget > 0 && (
                  <Badge variant="secondary" className="text-[11px] tabular-nums">
                     {tx(isKnownCaster(info.classId) ? '已知' : '可准备')} {info.spellsBudget}{isZh ? ' 个' : ''}
                  </Badge>
                )}
                {info.spellcastingType === 'tertiary' && (
                  <Badge variant="secondary" className="text-[11px]">
                    {tx("按等级规则组选择")}
                  </Badge>
                )}
              </div>
            </div>
          ))}
        </div>
        {pendingCasterInfos.length > 0 && pendingCasterInfos.map((info) => (
          <div
            key={info.classId}
            className="flex items-center justify-between rounded-lg border border-border/50 p-2.5 bg-muted/30"
          >
            <div>
              <span className="text-sm font-medium">{ruleName(info)}</span>
              <span className="ml-1.5 text-xs text-muted-foreground">
                Lv.{info.level}
              </span>
            </div>
            <Badge variant="outline" className="text-[11px] text-muted-foreground">
              {tx("Lv2 解锁施法能力")}
            </Badge>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          {isZh ? `「${budgetLabel}」是你学会的法术总量，可在各环位中自由分配；「法术位」是每日施法次数` : `“${tx(budgetLabel)}” is the number of spells you can select across eligible spell levels. Spell slots are the uses available for casting.`}
        </p>
      </div>

      {currentDatabaseChoices?.error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <p>{tx("数据库法术选择加载失败，请重新加载")}</p>
          <Button
            className="mt-3"
            size="sm"
            variant="outline"
            onClick={() => {
              setDatabaseChoiceResult(null);
              setDatabaseLoadAttempt((attempt) => attempt + 1);
            }}
          >
            {tx("重新加载")}
          </Button>
        </div>
      )}

      {databaseGroups.length > 0 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-medium">{tx("规则授予的法术选择")}</h3>
            <p className="text-sm text-muted-foreground">
              {tx("种族、子职业和专长的法术候选由数据库 choice 组解析，并按来源分别限制数量")}
            </p>
          </div>
          {databaseGroups.map((group) => {
            const selected = featureChoices[group.choice.id] ?? [];
            const forced = (!divineAffinityOwner(group.choice.owner_id) || (casterInfos.find(caster => caster.classId === group.classId)?.level ?? 1) === 1) && group.options.some(
              (option) => option.is_default === 1,
            );
            const selectedElsewhere = new Set([
              ...selectedSpells,
              ...Object.entries(featureChoices)
                .filter(([choiceId]) =>
                  choiceId !== group.choice.id
                  && activeDatabaseChoiceIds.has(choiceId))
                .flatMap(([, choices]) => choices)
                .filter((choice) => choice.optionType === 'spell')
                .map((choice) => choice.id),
            ]);
            return (
              <Card key={group.choice.id} data-testid={divineAffinityOwner(group.choice.owner_id) ? 'divine-magic-choice' : undefined}>
                <CardHeader className="pb-2">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                    {ruleName({ ...group.choice, name_zh: group.choice.name_zh || SPELL_CHOICE_LABELS[group.choice.name_en] })}
                    <Badge variant="outline">Lv.{group.choice.level}</Badge>
                    <Badge
                      variant={
                        selected.length >= group.choice.choose_count
                          ? 'default'
                          : 'secondary'
                      }
                    >
                      {selected.length}/{group.choice.choose_count}
                    </Badge>
                    {forced && <Badge variant="secondary">{tx("自动获得")}</Badge>}
                    {selected.length > 0 && !forced && (
                      <button
                        type="button"
                        onClick={() => clearFeatureGroup(group.choice.id)}
                        className="ml-auto text-xs text-muted-foreground hover:text-destructive"
                      >
                        {tx("清除")}
                      </button>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {group.options.length === 0 ? (
                    <p className="text-sm text-amber-700">
                      {group.warnings.length ? group.warnings.map(tx).join(isZh ? '；' : '; ') : tx('当前规则组没有可用法术')}
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {group.options.map((option) => {
                        const isSelected = selected.some(
                          (choice) => choice.id === option.option_id,
                        );
                        const isForced = forced && option.is_default === 1;
                        const duplicate = !isSelected
                          && selectedElsewhere.has(option.option_id);
                        const atMax = !isSelected
                          && selected.length >= group.choice.choose_count;
                        const disabled = isForced || duplicate || atMax;
                        const optionLevel = spellOptionLevel(option);
                        const storedChoice: FeatureChoice = {
                          id: option.option_id,
                          choiceId: group.choice.id,
                          ownerType: group.choice.owner_type,
                          ownerId: group.choice.owner_id,
                          optionType: 'spell',
                          classId: group.classId,
                          level: group.choice.level,
                          name_zh: option.name_zh,
                          name_en: option.name_en ?? option.option_id,
                          metadata_json: option.metadata_json,
                        };
                        return (
                          <button
                            type="button"
                            key={option.option_id}
                            data-testid={`choice-spell-${option.option_id}`}
                            disabled={disabled}
                            onClick={() =>
                              toggleFeatureChoice(
                                group.choice.id,
                                storedChoice,
                              )}
                            className={[
                              'rounded-lg border p-2.5 text-left transition-colors',
                              isSelected
                                ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                : disabled
                                  ? 'cursor-not-allowed opacity-40'
                                  : 'hover:border-primary/50 hover:bg-muted/50',
                            ].join(' ')}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-sm font-medium">
                                {ruleName(option)}
                              </span>
                              {optionLevel != null && (
                                <Badge variant="outline" className="shrink-0 text-xs">
                                  {levelLabel(optionLevel, isZh)}
                                </Badge>
                              )}
                            </div>
                            {duplicate && (
                              <p className="mt-1 text-xs text-amber-700">
                                {tx("已从其他来源选择")}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ===== Spell slot tables (regular + pact, kept separate) ===== */}
      {(hasRegularSlots || hasPactSlots) && (
        <div className="space-y-3 rounded-lg border border-border/50 p-3">
          <p className="text-xs font-medium text-muted-foreground">
            {tx("法术位（施法次数参考，不影响可选法术数量）")}
          </p>

          {/* Regular spell slots — restore on long rest */}
          {hasRegularSlots && (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="inline-block size-1.5 rounded-full bg-primary" />
                {tx("常规法术位（长休恢复）")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {slotPools.regular.map((count, idx) => (
                  count > 0 && (
                    <Badge key={idx} variant="outline" className="text-[11px] tabular-nums">
                      {levelSlotLabel(idx, isZh)}: {count}{isZh ? ' 个' : ''}
                    </Badge>
                  )
                ))}
              </div>
            </div>
          )}

          {/* Pact magic slots (warlock) — restore on short rest */}
          {hasPactSlots && slotPools.pact && (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="inline-block size-1.5 rounded-full bg-amber-500" />
                {isZh ? `契约法术位（短休恢复，固定环位 ${levelSlotLabel(slotPools.pact.slotLevel - 1, isZh)}）` : `Pact Magic slots (recover on a short rest; fixed at ${levelSlotLabel(slotPools.pact.slotLevel - 1, isZh)})`}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Badge
                  variant="secondary"
                  className="text-[11px] tabular-nums border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                >
                  {levelSlotLabel(slotPools.pact.slotLevel - 1, isZh)}: {slotPools.pact.slots}{isZh ? ' 个' : ''}
                </Badge>
              </div>
            </div>
          )}
        </div>
      )}

      <Separator />

      {/* ===== Spell list ===== */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-md">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={tx("搜索法术")}
            placeholder={tx("搜索中文名、英文名、法术 ID 或学派…")}
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSearchQuery('');
            }}
            className="h-10 pl-9 pr-10 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label={tx("清空法术搜索")}
              title={tx("清空搜索")}
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <XIcon aria-hidden="true" className="size-4" />
            </button>
          )}
        </label>
        <p className="shrink-0 text-xs tabular-nums text-muted-foreground" aria-live="polite">
          {searchQuery.trim()
            ? (isZh ? `找到 ${filteredSpells.length} / ${availableSpells.length} 个法术` : `${filteredSpells.length} / ${availableSpells.length} spells found`)
            : (isZh ? `共 ${availableSpells.length} 个可选法术` : `${availableSpells.length} spells available`)}
        </p>
      </div>
      <ScrollArea className="h-[500px]">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            {tx("加载法术列表中...")}
          </div>
        ) : spellError ? (
          <div className="py-16 text-center text-sm text-destructive">
            <p>{tx("职业法术列表加载失败，请重新加载")}</p>
            <Button
              className="mt-4"
              variant="outline"
              onClick={() => {
                setSpellResult(null);
                setSpellLoadAttempt((attempt) => attempt + 1);
              }}
            >
              {tx("重新加载")}
            </Button>
          </div>
        ) : grouped.length === 0 && searchQuery.trim() ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-muted-foreground">
            <SearchIcon aria-hidden="true" className="size-7 opacity-40" />
            <p className="text-sm">{isZh ? `没有找到匹配“${searchQuery.trim()}”的法术` : `No spells match “${searchQuery.trim()}”`}</p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs text-primary hover:underline"
            >
              {tx("清空搜索")}
            </button>
          </div>
        ) : grouped.length === 0 ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            {tx("没有可选择的法术（请确认已选择施法职业且等级足够）")}
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map(([level, levelSpells]) => (
              <div key={level} className="space-y-2">
                <h3 className="sticky top-0 z-10 bg-card py-1.5 text-sm font-semibold text-muted-foreground">
                  {levelLabel(level, isZh)} ({levelSpells.length})
                </h3>
                <div className="grid gap-2">
                  {levelSpells.map((spell) => {
                    const isSelected = selectedSpells.includes(spell.id);
                    const selectedByRule = databaseSelectedSpellIds.includes(
                      spell.id,
                    );
                    const canSelect = isSelected
                      || (!selectedByRule
                        && (spell.level === 0 ? !cantripFull : !budgetFull));

                    return (
                      <Card
                        key={spell.id}
                        data-testid={`creation-spell-${spell.id}`}
                        role="button"
                        tabIndex={canSelect ? 0 : -1}
                        aria-label={`${ruleName(spell)} · ${levelLabel(spell.level, isZh)}`}
                        aria-pressed={isSelected}
                        aria-disabled={!canSelect}
                        className={[
                          'cursor-pointer transition-colors hover:bg-accent/50',
                          isSelected ? 'ring-2 ring-primary' : 'ring-1 ring-border',
                          !canSelect && 'opacity-50 cursor-not-allowed',
                        ].filter(Boolean).join(' ')}
                        size="sm"
                        onClick={() => canSelect && handleToggleSpell(spell.id)}
                        onKeyDown={(event) => {
                          if (!canSelect || (event.key !== 'Enter' && event.key !== ' ')) {
                            return;
                          }
                          event.preventDefault();
                          handleToggleSpell(spell.id);
                        }}
                      >
                        <CardHeader className="pb-1">
                          <CardTitle className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className="block truncate">
                                {ruleName(spell)}
                              </span>
                              {isZh && spell.name_zh && spell.name_en && (
                                <span className="block truncate text-xs font-normal text-muted-foreground">
                                  {spell.name_en}
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {spell.source && spell.source !== 'phb2014' && (
                                <Badge variant="outline" className="text-xs">
                                  {tx(ruleSourceLabel(spell.source))}
                                </Badge>
                              )}
                              {spell.concentration === 1 && (
                                <Badge variant="outline" className="text-xs">
                                  {tx("专注")}
                                </Badge>
                              )}
                              {spell.ritual === 1 && (
                                <Badge variant="secondary" className="text-xs">
                                  {tx("仪式")}
                                </Badge>
                              )}
                              <Badge
                                variant={isSelected ? 'default' : 'secondary'}
                                className="text-xs"
                              >
                                {tx(isSelected
                                  ? '已选'
                                  : selectedByRule
                                    ? '规则已授予'
                                    : canSelect
                                      ? '选择'
                                      : spell.level === 0
                                        ? '戏法已满'
                                        : '已满')}
                              </Badge>
                            </div>
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                            <span>
                              {tx("学派:")}{' '}
                              {isZh ? SPELL_SCHOOL_ZH[spell.school_id || ''] || spell.school_name_zh || spell.school_id || tx('未知') : spell.school_id || spell.school_name_zh || tx('未知')}
                            </span>
                            <span>{tx('施法时间:')} {localizeSpellCastingTime(spell.casting_time, locale)}</span>
                            <span>{tx('距离:')} {localizeSpellRange(spell.range, locale)}</span>
                            <span>{tx('持续:')} {localizeSpellDuration(spell.duration, locale)}</span>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
