import { useEffect, useMemo, useState } from 'react';
import { api, type RaceDetail, type RaceSummary } from '@/lib/api';
import {
  useWizardStore,
  type FeatureChoice,
} from '@/stores/character-creation';
import {
  activeRaceChoices,
  buildRaceChoiceGroups,
  RACE_CHOICE_OWNER_TYPES,
  type RaceChoiceGroup,
} from '@/lib/race-choice-groups';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const ABILITY_ZH: Record<string, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
};

/** Trait ID → Chinese name mapping */
const TRAIT_ZH: Record<string, string> = {
  'darkvision': '黑暗视觉',
  'dwarven-resilience': '矮人坚韧',
  'dwarven-combat-training': '矮人战斗训练',
  'dwarven-toughness': '矮人强健',
  'stonecunning': '岩石行家',
  'tool-proficiency': '工具熟练',
  'draconic-ancestry': '龙裔血统',
  'breath-weapon': '吐息武器',
  'damage-resistance': '伤害抗性',
  'fey-ancestry': '精类血统',
  'trance': '出神',
  'keen-senses': '敏锐感官',
  'elf-weapon-training': '精灵武器训练',
  'cantrip': '戏法',
  'extra-language': '额外语言',
  'gnome-cunning': '侏儒狡黠',
  'artificers-lore': '工匠学识',
  'tinker': '修补匠',
  'halfling-luck': '半身人幸运',
  'halfling-nimbleness': '半身人灵巧',
  'brave': '勇敢',
  'halfling-stealth': '半身人潜行',
  'infernal-legacy': '地狱遗产',
  'hellish-resistance': '地狱抗性',
  'relentless-endurance': '不屈不挠',
  'savage-attacks': '凶猛攻击',
  'menacing': '威吓',
  'natural-illusionist': '天生幻术师',
  'speak-with-small-beasts': '与小动物交谈',
  'artistic-naturals': '艺术天赋',
  'nimble': '灵巧',
  'skillful': '多才多艺',
  'shapechanger': '变形者',
  'amphibious': '两栖',
  'swim': '游泳',
  'natural-armor': '天生护甲',
  'claws': '利爪',
  'hungry-jaws': '饥饿之颚',
  'healing-hands': '治愈之手',
  'radiant-soul': '光辉灵魂',
  'radiant-consumption': '光辉吞噬',
  'celestial-legacy': '天界遗产',
  'celestial-resistance': '天界抗性',
  'arcane-firearm': '奥术火器',
  'spell-refugee': '法术难民',
  'firbolg-magic': '菲尔伯格魔法',
  'hidden-step': '隐匿步伐',
  'powerful-build': '强健体格',
  'beast-speech': '野兽之语',
  'natural-spellcaster': '天生施法者',
  'nimble-escape': '灵巧逃脱',
  'grove-guardian': '林地守卫',
  'skill-versatility': '技能多样',
  'lucky': '幸运',
  // === DB race_traits entries (subrace-specific) ===
  'draconic-ancestry-black': '龙脉血统（黑龙）',
  'draconic-ancestry-blue': '龙脉血统（蓝龙）',
  'draconic-ancestry-brass': '龙脉血统（黄铜龙）',
  'draconic-ancestry-bronze': '龙脉血统（青铜龙）',
  'draconic-ancestry-copper': '龙脉血统（赤铜龙）',
  'draconic-ancestry-gold': '龙脉血统（金龙）',
  'draconic-ancestry-green': '龙脉血统（绿龙）',
  'draconic-ancestry-red': '龙脉血统（红龙）',
  'draconic-ancestry-silver': '龙脉血统（银龙）',
  'draconic-ancestry-white': '龙脉血统（白龙）',
  'high-elf-cantrip': '高等精灵戏法',
  'naturally-stealthy': '天生隐匿',
};

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function formatAbilityBonuses(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    // DB format: array of {ability, bonus} objects
    if (Array.isArray(parsed)) {
      return parsed.map(
        (item: { ability: string; bonus: number }) =>
          `+${item.bonus} ${ABILITY_ZH[item.ability] ?? item.ability}`,
      );
    }
    // Fallback: flat object like {str: 2, dex: 1}
    if (typeof parsed === 'object' && parsed !== null) {
      return Object.entries(parsed).map(
        ([key, val]) => `+${val} ${ABILITY_ZH[key] ?? key}`,
      );
    }
  } catch {
    // ignore parse errors
  }
  return [];
}

function formatLanguages(raw: string | null): string[] {
  const langs = parseJson<string[]>(raw);
  return langs ?? [];
}

function formatTraits(
  raw: string | null,
  /** Optional API-fetched trait ID → name_zh cache (for selected race detail) */
  nameCache?: Record<string, string>,
): string[] {
  if (!raw) return [];
  try {
    const traits = JSON.parse(raw);
    if (!Array.isArray(traits)) return [];
    return traits.map((t: unknown) => {
      if (typeof t === 'string') {
        // Priority: API cache > hardcoded map > raw ID fallback
        return nameCache?.[t] ?? TRAIT_ZH[t] ?? t;
      }
      if (typeof t === 'object' && t !== null) {
        const obj = t as Record<string, unknown>;
        const id = obj.id as string | undefined;
        return (obj.name_zh as string)
          ?? (id ? nameCache?.[id] ?? TRAIT_ZH[id] : null)
          ?? (obj.name as string)
          ?? '未知特性';
      }
      return String(t);
    });
  } catch {
    return [];
  }
}

const SIZE_ZH: Record<string, string> = {
  Tiny: '超小型',
  Small: '小型',
  Medium: '中型',
  Large: '大型',
  Huge: '超大型',
  Gargantuan: '巨型',
};

interface RaceChoiceLoadResult {
  key: string;
  groups: RaceChoiceGroup[];
  warnings: string[];
  error: string | null;
}

export default function RaceStep() {
  const [races, setRaces] = useState<RaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [detailLoadAttempt, setDetailLoadAttempt] = useState(0);
  const [choiceLoadAttempt, setChoiceLoadAttempt] = useState(0);

  const [raceDetailResult, setRaceDetailResult] = useState<{
    raceId: string;
    data: RaceDetail;
  } | null>(null);
  const [raceDetailError, setRaceDetailError] = useState<{
    raceId: string;
    message: string;
  } | null>(null);
  const [choiceLoadResult, setChoiceLoadResult] =
    useState<RaceChoiceLoadResult | null>(null);

  const raceId = useWizardStore((s) => s.raceId);
  const subraceId = useWizardStore((s) => s.subraceId);
  const featureChoices = useWizardStore((s) => s.featureChoices);
  const setRace = useWizardStore((s) => s.setRace);
  const toggleFeatureChoice = useWizardStore((s) => s.toggleFeatureChoice);
  const clearFeatureGroup = useWizardStore((s) => s.clearFeatureGroup);
  const pruneRuleChoices = useWizardStore((s) => s.pruneRuleChoices);
  const setStepValidation = useWizardStore((s) => s.setStepValidation);

  useEffect(() => {
    let cancelled = false;
    api.getRaces().then((data) => {
      if (!cancelled) {
        setRaces(data);
        setLoading(false);
      }
    }).catch((error) => {
      if (!cancelled) {
        setLoadError(error instanceof Error ? error.message : String(error));
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  // Fetch full race detail (with expanded traits) when selected race changes
  useEffect(() => {
    if (!raceId) return;
    let cancelled = false;
    api.getRace(raceId).then((data) => {
      if (cancelled) return;
      setRaceDetailResult({ raceId, data });
      setRaceDetailError(null);
    }).catch((error) => {
      if (!cancelled) {
        setRaceDetailError({
          raceId,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    });
    return () => { cancelled = true; };
  }, [detailLoadAttempt, raceId]);

  const raceDetail = raceDetailResult?.raceId === raceId
    ? raceDetailResult.data
    : null;
  const traitNameCache = useMemo(() => {
    const cache: Record<string, string> = {};
    if (!raceDetail) return cache;
    const traits = [
      ...raceDetail.traits,
      ...raceDetail.subraces.flatMap((subrace) => subrace.traits ?? []),
    ];
    for (const trait of traits) {
      if (trait.id && trait.name_zh) cache[trait.id] = trait.name_zh;
    }
    return cache;
  }, [raceDetail]);

  const raceChoiceKey = raceDetail
    ? `${raceDetail.id}:${subraceId}`
    : '';

  useEffect(() => {
    if (!raceDetail || !raceChoiceKey) return;
    let cancelled = false;
    const choices = activeRaceChoices(raceDetail, subraceId);
    // Feat and spell choices are presented later, after the wizard has enough
    // character context to validate prerequisites and spell restrictions.
    const inlineChoices = choices.filter(
      (choice) => choice.choice_type !== 'Feat' && choice.choice_type !== 'Spell',
    );

    Promise.all(inlineChoices.map(async (choice) => {
      if ((choice.options?.length ?? 0) > 0) {
        return { choiceId: choice.id, options: choice.options ?? [], warnings: [] };
      }
      const result = await api.resolveRuleChoice(choice.id);
      return {
        choiceId: choice.id,
        options: result.resolution.status === 'resolved' ? result.options : [],
        warnings: result.resolution.warnings,
      };
    }))
      .then((results) => {
        if (cancelled) return;
        const optionMap = new Map(
          results.map((result) => [result.choiceId, result.options]),
        );
        const groups = buildRaceChoiceGroups(inlineChoices, optionMap);
        pruneRuleChoices(
          RACE_CHOICE_OWNER_TYPES,
          choices.map((choice) => choice.id),
        );
        setChoiceLoadResult({
          key: raceChoiceKey,
          groups,
          warnings: [...new Set(results.flatMap((result) => result.warnings))],
          error: null,
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setChoiceLoadResult({
            key: raceChoiceKey,
            groups: [],
            warnings: [],
            error: error instanceof Error ? error.message : String(error),
          });
        }
      });

    return () => { cancelled = true; };
  }, [choiceLoadAttempt, pruneRuleChoices, raceChoiceKey, raceDetail, subraceId]);

  const currentChoiceResult = choiceLoadResult?.key === raceChoiceKey
    ? choiceLoadResult
    : null;
  const raceChoiceLoading = Boolean(raceDetail) && currentChoiceResult === null;
  const selectedRace = races.find((race) => race.id === raceId);
  const hasSubraces = Boolean(selectedRace && selectedRace.subraces.length > 0);
  const subraceValid = Boolean(
    selectedRace?.subraces.some((subrace) => subrace.id === subraceId),
  );
  const subraceRequired = Boolean(
    hasSubraces && selectedRace?.id !== 'human',
  );
  const detailError = raceDetailError?.raceId === raceId
    ? raceDetailError.message
    : null;
  const choicesComplete = Boolean(
    currentChoiceResult
    && currentChoiceResult.error === null
    && currentChoiceResult.groups.every((group) =>
      (featureChoices[group.choiceId] ?? []).length === group.maxPicks),
  );

  const stepValidation = useMemo(() => {
    if (loading) return { valid: false, message: '正在加载种族数据…' };
    if (loadError) return { valid: false, message: '种族数据加载失败，请重新加载' };
    if (!selectedRace) return { valid: false, message: '请选择一个种族' };
    if (subraceRequired && !subraceValid) {
      return { valid: false, message: '请选择该种族的一个子种族' };
    }
    if (detailError) return { valid: false, message: '种族详细规则加载失败' };
    if (!raceDetail || raceChoiceLoading) {
      return { valid: false, message: '正在加载种族规则选择…' };
    }
    if (currentChoiceResult?.error) {
      return { valid: false, message: '种族规则选择加载失败' };
    }
    if (!choicesComplete) return { valid: false, message: '请完成全部种族规则选择' };
    return { valid: true };
  }, [
    choicesComplete,
    currentChoiceResult?.error,
    detailError,
    loadError,
    loading,
    raceChoiceLoading,
    raceDetail,
    selectedRace,
    subraceRequired,
    subraceValid,
  ]);

  useEffect(() => {
    setStepValidation(0, stepValidation);
  }, [setStepValidation, stepValidation]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        加载中...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <h2 className="text-lg font-semibold text-destructive">种族数据加载失败</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          无法连接规则数据库，请确认本地规则服务正在运行后重试。
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{loadError}</p>
        <button
          type="button"
          className="mt-4 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:opacity-90"
          onClick={() => {
            setLoading(true);
            setLoadError(null);
            setLoadAttempt((attempt) => attempt + 1);
          }}
        >
          重新加载
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold">选择种族</h2>

      {/* Race card grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {races.map((race) => {
          const isSelected = race.id === raceId;
          const bonuses = formatAbilityBonuses(race.ability_bonuses_json);
          const traits = formatTraits(race.traits_json, traitNameCache);

          return (
            <button
              key={race.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setRace(race.id, undefined)}
              className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card
                className={[
                  'h-full cursor-pointer transition-colors',
                  isSelected
                    ? 'ring-2 ring-primary'
                    : 'hover:ring-foreground/25',
                ].join(' ')}
              >
              <CardHeader>
                <CardTitle>{race.name_zh || race.name_en}</CardTitle>
                <CardDescription>{race.name_en}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {/* Speed & Size */}
                <div className="flex gap-3 text-sm text-muted-foreground">
                  <span>速度: {race.speed}尺</span>
                  <span>体型: {SIZE_ZH[race.size] ?? race.size}</span>
                </div>

                {/* Ability bonuses */}
                {bonuses.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {bonuses.map((b) => (
                      <Badge key={b} variant="secondary">{b}</Badge>
                    ))}
                  </div>
                )}

                {/* Languages */}
                {formatLanguages(race.languages_json).length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    语言: {formatLanguages(race.languages_json).join(', ')}
                  </p>
                )}

                {/* Traits */}
                {traits.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {traits.map((t) => (
                      <Badge key={t} variant="outline">{t}</Badge>
                    ))}
                  </div>
                )}
              </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      {/* Subrace selection */}
      {hasSubraces && selectedRace && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-medium">
            选择{selectedRace.name_zh || selectedRace.name_en}的子种族
            {!subraceRequired && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">（可选）</span>
            )}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {selectedRace.subraces.map((sub) => {
              const isSubSelected = sub.id === subraceId && subraceValid;
              const subBonuses = formatAbilityBonuses(sub.ability_bonuses_json);
              const subTraits = formatTraits(sub.traits_json, traitNameCache);

              return (
                <button
                  key={sub.id}
                  type="button"
                  aria-pressed={isSubSelected}
                  onClick={() => setRace(raceId, sub.id)}
                  className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card
                    className={[
                      'h-full cursor-pointer transition-colors',
                      isSubSelected
                        ? 'ring-2 ring-primary'
                        : 'hover:ring-foreground/25',
                    ].join(' ')}
                    size="sm"
                  >
                  <CardHeader>
                    <CardTitle>{sub.name_zh || sub.name_en}</CardTitle>
                    <CardDescription>{sub.name_en}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    {subBonuses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {subBonuses.map((b) => (
                          <Badge key={b} variant="secondary">{b}</Badge>
                        ))}
                      </div>
                    )}
                    {subTraits.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {subTraits.map((t) => (
                          <Badge key={t} variant="outline">{t}</Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {raceChoiceLoading && (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          正在加载种族规则选择...
        </div>
      )}

      {detailError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <p>种族详细规则加载失败：{detailError}</p>
          <button
            type="button"
            className="mt-3 rounded-md border border-destructive/40 px-3 py-1.5 text-xs hover:bg-destructive/10"
            onClick={() => {
              setRaceDetailError(null);
              setDetailLoadAttempt((attempt) => attempt + 1);
            }}
          >
            重新加载
          </button>
        </div>
      )}

      {currentChoiceResult?.error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <p>种族规则选择加载失败：{currentChoiceResult.error}</p>
          <button
            type="button"
            className="mt-3 rounded-md border border-destructive/40 px-3 py-1.5 text-xs hover:bg-destructive/10"
            onClick={() => {
              setChoiceLoadResult(null);
              setChoiceLoadAttempt((attempt) => attempt + 1);
            }}
          >
            重新加载
          </button>
        </div>
      )}

      {(currentChoiceResult?.warnings.length ?? 0) > 0 && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700">
          {currentChoiceResult?.warnings.join('；')}
        </div>
      )}

      {(currentChoiceResult?.groups.length ?? 0) > 0 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-medium">种族规则选择</h3>
            <p className="text-sm text-muted-foreground">
              以下候选项直接来自 PHB 2014 规则数据库
            </p>
          </div>
          {currentChoiceResult!.groups.map((group) => {
            const selected = featureChoices[group.choiceId] ?? [];
            return (
              <Card key={group.choiceId}>
                <CardHeader className="px-4 pb-2 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-sm">{group.name_zh}</CardTitle>
                    <Badge
                      variant={
                        selected.length >= group.maxPicks
                          ? 'default'
                          : 'secondary'
                      }
                    >
                      {selected.length}/{group.maxPicks}
                    </Badge>
                    {selected.length > 0 && (
                      <button
                        type="button"
                        onClick={() => clearFeatureGroup(group.choiceId)}
                        className="ml-auto text-xs text-muted-foreground hover:text-destructive"
                      >
                        清除
                      </button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-2 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.options.map((option) => {
                    const isSelected = selected.some(
                      (choice) => choice.id === option.option_id,
                    );
                    const atMax = !isSelected && selected.length >= group.maxPicks;
                    const storedChoice: FeatureChoice = {
                      id: option.option_id,
                      choiceId: group.choiceId,
                      ownerType: group.ownerType,
                      ownerId: group.ownerId,
                      optionType: option.option_type,
                      level: 0,
                      name_zh: option.name_zh,
                      name_en: option.name_en ?? option.option_id,
                      metadata_json: option.metadata_json,
                    };
                    return (
                      <button
                        type="button"
                        key={`${option.option_type}:${option.option_id}`}
                        disabled={atMax}
                        onClick={() =>
                          toggleFeatureChoice(group.choiceId, storedChoice)}
                        className={[
                          'rounded-lg border p-2.5 text-left transition-colors',
                          isSelected
                            ? 'border-primary bg-primary/5 ring-1 ring-primary'
                            : atMax
                              ? 'cursor-not-allowed border-border/40 opacity-40'
                              : 'border-border hover:border-primary/50 hover:bg-muted/50',
                        ].join(' ')}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={[
                              'flex size-4 shrink-0 items-center justify-center rounded-sm border',
                              isSelected
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-muted-foreground/30',
                            ].join(' ')}
                          >
                            {isSelected && (
                              <svg
                                viewBox="0 0 16 16"
                                fill="none"
                                className="size-3 stroke-current"
                                strokeWidth={3}
                              >
                                <path
                                  d="M3 8.5L6.5 12L13 4"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </span>
                          <span className="text-sm font-medium">
                            {option.name_zh ?? option.name_en ?? option.option_id}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
