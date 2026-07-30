// ============================================================
// SpellStep — Spell selection with D&D 5e spell slot & budget
// ============================================================
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useWizardStore } from '@/stores/character-creation';
import { api, type ClassSummary, type SpellSummary } from '@/lib/api';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  getSingleClassSlots,
  calculateMulticlassSpellSlots,
  calculateEffectiveCasterLevel,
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

// ---- Constants ----

const SCHOOL_ZH: Record<string, string> = {
  abjuration: '防护系',
  conjuration: '咒法系',
  divination: '预言系',
  enchantment: '惑控系',
  evocation: '塑能系',
  illusion: '幻术系',
  necromancy: '死灵系',
  transmutation: '变化系',
};


const CASTER_LABEL: Record<string, string> = {
  full: '完整施法者',
  half: '半施法者',
  third: '三分之一施法者',
  pact: '契约魔法',
};

const KNOWN_CASTERS = new Set(['bard', 'sorcerer', 'warlock', 'ranger']);
const EMPTY_ABILITY_BONUSES: AbilityBonus[] = [];
const EMPTY_SPELLS: SpellSummary[] = [];

function isKnownCaster(classId: string): boolean {
  return KNOWN_CASTERS.has(classId);
}

function levelLabel(level: number): string {
  return level === 0 ? '戏法' : `${level}环`;
}

function levelSlotLabel(idx: number): string {
  return `${idx + 1}环`;
}

// ---- Per-class spell info ----

interface CasterInfo {
  classId: string;
  className: string;
  level: number;
  spellcastingType: string;
  slots: number[];          // [1st..9th] slot counts
  maxSpellLevel: number;   // highest spell level with slots > 0
  spellsBudget: number;    // how many spells this class knows/prepares
  cantripBudget: number;   // how many cantrips this class knows
  noSpellcastingYet: boolean;  // half/tertiary casters before they unlock spellcasting
}

// ---- Component ----

export default function SpellStep() {
  const {
    classes,
    selectedSpells,
    toggleSpell,
    baseAbilityScores,
    customRacialBonuses,
    racialBonusMode,
    raceId,
    subraceId,
    featureChoices,
  } = useWizardStore();

  const [allClasses, setAllClasses] = useState<ClassSummary[]>([]);
  const [spellResult, setSpellResult] = useState<{
    key: string;
    spells: SpellSummary[];
  } | null>(null);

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
    api.getClasses().then(setAllClasses).catch(console.error);
  }, []);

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
      const budget = getSpellsKnownCount(cls.id, wc.level, mod);
      const cantrips = getCantripCount(cls.id, wc.level, wc.subclassId || undefined);

      // Half-casters at Lv1 (Ranger, Paladin) have no spellcasting yet.
      // Also covers tertiary casters before they unlock (Fighter/Rogue below Lv3).
      const noSpellcastingYet = budget === 0 && cantrips === 0 && maxSpellLevel === 0;

      results.push({
        classId: cls.id,
        className: cls.name_zh || cls.name_en,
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
    () => casterInfos.map((c) => c.classId).join(','),
    [casterInfos],
  );
  const spells = spellResult?.key === casterClassIds
    ? spellResult.spells
    : EMPTY_SPELLS;
  const loading = casterClassIds.length > 0 && spellResult?.key !== casterClassIds;

  useEffect(() => {
    if (!casterClassIds) return;
    const ids = casterClassIds.split(',');
    let cancelled = false;

    Promise.all(
      ids.map((id) =>
        api.getSpells({ class: id }).catch(() => [] as SpellSummary[]),
      ),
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
        setSpellResult({ key: casterClassIds, spells: unique });
      })
      .catch(console.error);

    return () => { cancelled = true; };
  }, [casterClassIds]);

  const hasSpellcaster = casterInfos.length > 0;

  // ---- Budget label (Known vs Prepared caster) ----
  const budgetLabel = useMemo(() => {
    if (casterInfos.length === 0) return '法术';
    const allKnown = casterInfos.every((ci) => isKnownCaster(ci.classId));
    const allPrepared = casterInfos.every((ci) => !isKnownCaster(ci.classId));
    if (allKnown) return '已知法术';
    if (allPrepared) return '准备法术';
    return '已知/准备法术';
  }, [casterInfos]);

  // ---- Global max spell level across all casters ----
  const globalMaxSpellLevel = useMemo(
    () => casterInfos.reduce((max, c) => Math.max(max, c.maxSpellLevel), 0),
    [casterInfos],
  );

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
      .map((wc) => ({ classId: wc.classId, level: wc.level }));
    const effectiveLevel = calculateEffectiveCasterLevel(charClasses, classDataMap);
    return calculateMulticlassSpellSlots(effectiveLevel);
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

  // ---- Cantrip budget enforcement ----
  const selectedCantrips = selectedSpells.filter((id) => {
    const s = spells.find((sp) => sp.id === id);
    return s && s.level === 0;
  }).length;
  const selectedLeveled = selectedSpells.length - selectedCantrips;
  const cantripFull = selectedCantrips >= totalCantripBudget;

  const handleToggleSpell = useCallback(
    (spellId: string) => {
      const spell = spells.find((s) => s.id === spellId);
      if (!spell) return;

      const isSelected = selectedSpells.includes(spellId);
      if (isSelected) {
        // Always allow deselecting
        toggleSpell(spellId);
        return;
      }

      // Check budget: cantrips vs leveled spells
      if (spell.level === 0) {
        // Cantrip: enforce cantrip budget
        if (selectedCantrips >= totalCantripBudget) return;
      } else {
        // Leveled spell: enforce overall spell budget
        if (selectedLeveled >= totalBudget) return;
      }

      toggleSpell(spellId);
    },
    [spells, selectedSpells, selectedCantrips, selectedLeveled, totalBudget, totalCantripBudget, toggleSpell],
  );

  // ---- Filter spells: only show levels the character can access (plus cantrips) ----

  const availableSpells = useMemo(() => {
    return spells.filter((s) => s.level === 0 || s.level <= globalMaxSpellLevel);
  }, [spells, globalMaxSpellLevel]);

  // ---- Group by spell level (cantrips first, then 1-maxLevel) ----

  const grouped = useMemo(() => {
    const map = new Map<number, SpellSummary[]>();
    for (const spell of availableSpells) {
      const arr = map.get(spell.level) || [];
      arr.push(spell);
      map.set(spell.level, arr);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [availableSpells]);

  // ---- Skip view for non-spellcasters ----

  if (!hasSpellcaster && allClasses.length > 0) {
    if (pendingCasterInfos.length > 0) {
      const pendingNames = pendingCasterInfos.map((c) => c.className).join('、');
      return (
        <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
          <p className="text-muted-foreground">
            {pendingNames} 在 Lv2 解锁施法能力，当前等级无法选择法术
          </p>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
        <p className="text-muted-foreground">
          该角色配置没有施法职业，跳过此步骤
        </p>
      </div>
    );
  }

  // ---- Spellcaster view ----

  const budgetFull = selectedLeveled >= totalBudget;

  return (
    <div className="space-y-5">
      {/* ===== Header: caster info + budget ===== */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">法术选择</h3>
          <div className="flex gap-2">
            {totalCantripBudget > 0 && (
              <Badge
                variant={cantripFull ? 'destructive' : selectedCantrips === 0 ? 'outline' : 'default'}
                className="tabular-nums"
              >
                戏法 {selectedCantrips}/{totalCantripBudget}
              </Badge>
            )}
            <Badge
              variant={budgetFull ? 'destructive' : selectedLeveled === 0 ? 'outline' : 'default'}
              className="tabular-nums"
            >
               {budgetLabel} {selectedLeveled}/{totalBudget}
            </Badge>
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
                <span className="text-sm font-medium">{info.className}</span>
                <span className="ml-1.5 text-xs text-muted-foreground">
                  Lv.{info.level} · {CASTER_LABEL[info.spellcastingType] ?? info.spellcastingType}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {info.cantripBudget > 0 && (
                  <Badge variant="outline" className="text-[11px] tabular-nums">
                    戏法 {info.cantripBudget}
                  </Badge>
                )}
                <Badge variant="secondary" className="text-[11px] tabular-nums">
                   {isKnownCaster(info.classId) ? '已知' : '可准备'} {info.spellsBudget} 个
                </Badge>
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
              <span className="text-sm font-medium">{info.className}</span>
              <span className="ml-1.5 text-xs text-muted-foreground">
                Lv.{info.level}
              </span>
            </div>
            <Badge variant="outline" className="text-[11px] text-muted-foreground">
              Lv2 解锁施法能力
            </Badge>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          「{budgetLabel}」是你学会的法术总量，可在各环位中自由分配；「法术位」是每日施法次数
        </p>
      </div>

      {/* ===== Spell slot tables (regular + pact, kept separate) ===== */}
      {(hasRegularSlots || hasPactSlots) && (
        <div className="space-y-3 rounded-lg border border-border/50 p-3">
          <p className="text-xs font-medium text-muted-foreground">
            法术位（施法次数参考，不影响可选法术数量）
          </p>

          {/* Regular spell slots — restore on long rest */}
          {hasRegularSlots && (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="inline-block size-1.5 rounded-full bg-primary" />
                常规法术位（长休恢复）
              </p>
              <div className="flex flex-wrap gap-1.5">
                {slotPools.regular.map((count, idx) => (
                  count > 0 && (
                    <Badge key={idx} variant="outline" className="text-[11px] tabular-nums">
                      {levelSlotLabel(idx)}: {count} 个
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
                契约法术位（短休恢复，固定环位 {levelSlotLabel(slotPools.pact.slotLevel - 1)}）
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Badge
                  variant="secondary"
                  className="text-[11px] tabular-nums border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                >
                  {levelSlotLabel(slotPools.pact.slotLevel - 1)}: {slotPools.pact.slots} 个
                </Badge>
              </div>
            </div>
          )}
        </div>
      )}

      <Separator />

      {/* ===== Spell list ===== */}
      <ScrollArea className="h-[500px]">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            加载法术列表中...
          </div>
        ) : grouped.length === 0 ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            没有可选择的法术（请确认已选择施法职业且等级足够）
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map(([level, levelSpells]) => (
              <div key={level} className="space-y-2">
                <h3 className="sticky top-0 z-10 bg-card py-1.5 text-sm font-semibold text-muted-foreground">
                  {levelLabel(level)} ({levelSpells.length})
                </h3>
                <div className="grid gap-2">
                  {levelSpells.map((spell) => {
                    const isSelected = selectedSpells.includes(spell.id);
                    const canSelect = isSelected
                      || (spell.level === 0 ? !cantripFull : !budgetFull);

                    return (
                      <Card
                        key={spell.id}
                        className={[
                          'cursor-pointer transition-colors hover:bg-accent/50',
                          isSelected ? 'ring-2 ring-primary' : 'ring-1 ring-border',
                          !canSelect && 'opacity-50 cursor-not-allowed',
                        ].filter(Boolean).join(' ')}
                        size="sm"
                        onClick={() => canSelect && handleToggleSpell(spell.id)}
                      >
                        <CardHeader className="pb-1">
                          <CardTitle className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className="block truncate">
                                {spell.name_zh || spell.name_en}
                              </span>
                              {spell.name_zh && (
                                <span className="block truncate text-xs font-normal text-muted-foreground">
                                  {spell.name_en}
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {spell.concentration === 1 && (
                                <Badge variant="outline" className="text-[10px]">
                                  专注
                                </Badge>
                              )}
                              {spell.ritual === 1 && (
                                <Badge variant="secondary" className="text-[10px]">
                                  仪式
                                </Badge>
                              )}
                              <Badge
                                variant={isSelected ? 'default' : 'secondary'}
                                className="text-[10px]"
                              >
                                {isSelected ? '已选' : canSelect ? '选择' : spell.level === 0 ? '戏法已满' : '已满'}
                              </Badge>
                            </div>
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                            <span>
                              学派:{' '}
                              {SCHOOL_ZH[spell.school_id || ''] ||
                                spell.school_name_zh ||
                                spell.school_id ||
                                '未知'}
                            </span>
                            <span>施法时间: {spell.casting_time}</span>
                            <span>距离: {spell.range}</span>
                            <span>持续: {spell.duration}</span>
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
