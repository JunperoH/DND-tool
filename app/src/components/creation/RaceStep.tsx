import { useEarlyStepLocale } from './early-step-locale';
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
  skillAbilityIdForOption,
  type RaceChoiceGroup,
} from '@/lib/race-choice-groups';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ruleSourceLabel } from '@/lib/source-labels';
import { raceRequiresSubrace } from '@/lib/racial';
import { selectedAncestrySize, subraceOverrides } from '@/engine/ancestry';
import { choiceOptionsForSelections } from '@/engine/choice-conditions';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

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
  'flight': '飞行',
  'talons': '利爪',
  'wind-caller': '唤风者',
  'light-bearer': '光明使者',
  'celestial-revelation': '天界启示',
  'long-limbed': '长臂',
  'sneaky': '潜行好手',
  'surprise-attack': '突袭',
};

const LANGUAGE_ZH: Record<string, string> = {
  abyssal: '深渊语',
  aquan: '水族语',
  auran: '风族语',
  celestial: '天界语',
  common: '通用语',
  'deep-speech': '深潜语',
  draconic: '龙语',
  dwarvish: '矮人语',
  elvish: '精灵语',
  giant: '巨人语',
  gith: '吉斯语',
  gnomish: '侏儒语',
  goblin: '地精语',
  halfling: '半身人语',
  infernal: '炼狱语',
  orc: '兽人语',
  primordial: '原初语',
  sylvan: '木族语',
  undercommon: '地底通用语',
};

const SOURCE_PREFIX = /^(?:phb2014|xgte2017|tcoe2020|mtof2018|vgm2016|motm2022|ftod2021|gotg2023)-/;

function readableTraitName(
  id: string,
  nameEn?: string | null,
  nameZh?: string | null,
  isZh = true,
): string {
  const baseId = id.replace(SOURCE_PREFIX, '');
  if (!isZh) return nameEn || nameZh || baseId.split('-').map((part) => part ? `${part[0].toUpperCase()}${part.slice(1)}` : part).join(' ') || id;
  return nameZh
    ?? TRAIT_ZH[id]
    ?? TRAIT_ZH[baseId]
    ?? nameEn
    ?? baseId.split('-').map((part) =>
      part ? `${part[0].toUpperCase()}${part.slice(1)}` : part).join(' ');
}

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function formatAbilityBonuses(raw: string | null, isZh: boolean): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    // DB format: array of {ability, bonus} objects
    if (Array.isArray(parsed)) {
      return parsed.map(
        (item: { ability: string; bonus: number }) =>
          `+${item.bonus} ${isZh ? ABILITY_ZH[item.ability] ?? item.ability : item.ability.toUpperCase()}`,
      );
    }
    // Fallback: flat object like {str: 2, dex: 1}
    if (typeof parsed === 'object' && parsed !== null) {
      return Object.entries(parsed).map(
        ([key, val]) => `+${val} ${isZh ? ABILITY_ZH[key] ?? key : key.toUpperCase()}`,
      );
    }
  } catch {
    // ignore parse errors
  }
  return [];
}

function formatLanguages(raw: string | null, isZh: boolean): string[] {
  const langs = parseJson<string[]>(raw);
  return (langs ?? []).map((language) => isZh ? LANGUAGE_ZH[language] ?? language : language.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join(' '));
}

function formatTraits(
  raw: string | null,
  /** Optional API-fetched trait ID → name_zh cache (for selected race detail) */
  nameCache: Record<string, string>,
  isZh: boolean,
  excluded: readonly string[] = [],
): string[] {
  if (!raw) return [];
  try {
    const traits = JSON.parse(raw);
    if (!Array.isArray(traits)) return [];
    return traits.map((t: unknown) => {
      if (typeof t === 'string') {
        return excluded.includes(t) ? null : nameCache?.[t] ?? readableTraitName(t, null, null, isZh);
      }
      if (typeof t === 'object' && t !== null) {
        const obj = t as Record<string, unknown>;
        const id = obj.id as string | undefined;
        if (id && excluded.includes(id)) return null;
        return (id ? nameCache?.[id] : null)
          ?? (id
            ? readableTraitName(
                id,
                (obj.name_en as string | undefined)
                  ?? (obj.name as string | undefined),
                obj.name_zh as string | undefined,
                isZh,
              )
            : null)
          ?? (isZh ? obj.name_zh as string : obj.name_en as string)
          ?? (isZh ? obj.name_en as string : obj.name_zh as string)
          ?? (obj.name as string)
          ?? (isZh ? '未知特性' : 'Unknown trait');
      }
      return String(t);
    }).filter((trait): trait is string => trait !== null);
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
  const { tx, isZh, ruleName } = useEarlyStepLocale();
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
  const enabledSourcesKey = useWizardStore(
    (s) => s.enabledExpansionSources.join(','),
  );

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
  }, [enabledSourcesKey, loadAttempt]);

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
      if (trait.id) {
        cache[trait.id] = readableTraitName(
          trait.id,
          trait.name_en,
          trait.name_zh,
          isZh,
        );
      }
    }
    return cache;
  }, [raceDetail, isZh]);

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
  const choiceGroups = useMemo(() => (currentChoiceResult?.groups ?? []).flatMap(group => {
    const options = choiceOptionsForSelections(group.options, group.conditionJson, featureChoices);
    return options === null ? [] : [{ ...group, options }];
  }), [currentChoiceResult, featureChoices]);
  useEffect(() => {
    for (const group of currentChoiceResult?.groups ?? []) {
      if (!group.conditionJson) continue;
      const active = choiceGroups.find(choice => choice.choiceId === group.choiceId);
      const selected = featureChoices[group.choiceId] ?? [];
      if (selected.some(pick => !active?.options.some(option => option.option_id === pick.id))) {
        clearFeatureGroup(group.choiceId);
      }
    }
  }, [choiceGroups, clearFeatureGroup, currentChoiceResult, featureChoices]);
  const raceChoiceLoading = Boolean(raceDetail) && currentChoiceResult === null;
  const selectedRace = races.find((race) => race.id === raceId);
  const hasSelectedRace = Boolean(selectedRace);
  const selectedSubrace = selectedRace?.subraces.find(
    (subrace) => subrace.id === subraceId,
  );
  const racesBySource = useMemo(() => {
    const groups = new Map<string, RaceSummary[]>();
    for (const race of races) {
      const source = race.source ?? 'unknown';
      groups.set(source, [...(groups.get(source) ?? []), race]);
    }
    return [...groups.entries()].sort(([left], [right]) => {
      if (left === 'phb2014') return -1;
      if (right === 'phb2014') return 1;
      return ruleSourceLabel(left).localeCompare(ruleSourceLabel(right), 'zh-CN');
    });
  }, [races]);
  const hasSubraces = Boolean(selectedRace && selectedRace.subraces.length > 0);
  const subraceValid = Boolean(
    selectedRace?.subraces.some((subrace) => subrace.id === subraceId),
  );
  const subraceRequired = Boolean(
    selectedRace && raceRequiresSubrace(selectedRace),
  );
  const detailError = raceDetailError?.raceId === raceId
    ? raceDetailError.message
    : null;
  const choicesComplete = Boolean(
    currentChoiceResult
    && currentChoiceResult.error === null
    && choiceGroups.every((group) => {
      const picks = featureChoices[group.choiceId] ?? [];
      return picks.length === group.maxPicks
        && picks.every(pick => group.options.some(option => option.option_id === pick.id && option.option_type === pick.optionType));
    }),
  );

  const stepValidation = useMemo(() => {
    if (loading) return { valid: false, message: '正在加载种族数据…' };
    if (loadError) return { valid: false, message: '种族数据加载失败，请重新加载' };
    if (!hasSelectedRace) return { valid: false, message: '请选择一个种族' };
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
    hasSelectedRace,
    subraceRequired,
    subraceValid,
  ]);

  useEffect(() => {
    setStepValidation(1, stepValidation);
  }, [setStepValidation, stepValidation]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">{tx("加载中...")}</div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <h2 className="text-lg font-semibold text-destructive">{tx("种族数据加载失败")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{tx("无法连接规则数据库，请确认本地规则服务正在运行后重试。")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{loadError}</p>
        <button
          type="button"
          className="mt-4 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:opacity-90"
          onClick={() => {
            setLoading(true);
            setLoadError(null);
            setLoadAttempt((attempt) => attempt + 1);
          }}
        >{tx("重新加载")}</button>
      </div>
    );
  }

  const replacement = subraceOverrides(selectedSubrace);
  const selectedSize = raceDetail ? selectedAncestrySize(raceDetail, featureChoices) : selectedRace?.size ?? '';
  const selectedBonuses = selectedRace
    ? [
        ...formatAbilityBonuses(replacement.replaceAbilityBonuses ? null : selectedRace.ability_bonuses_json, isZh),
        ...formatAbilityBonuses(selectedSubrace?.ability_bonuses_json ?? null, isZh),
      ]
    : [];
  const selectedLanguages = selectedRace
    ? formatLanguages(selectedRace.languages_json, isZh)
    : [];
  const selectedTraits = selectedRace
    ? [...new Set([
        ...formatTraits(selectedRace.traits_json, traitNameCache, isZh, replacement.replaceTraits),
        ...formatTraits(selectedSubrace?.traits_json ?? null, traitNameCache, isZh),
      ])]
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold">{tx("选择种族")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{tx("从规则来源分组的菜单中选择，详细能力只显示当前种族。")}</p>
      </div>

      <div className="grid gap-4 rounded-xl border border-border bg-card/60 p-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{tx("种族")}</label>
          <Select
            value={raceId || null}
            onValueChange={(value: string | null) => {
              if (value) setRace(value, undefined);
            }}
          >
            <SelectTrigger className="h-11 w-full bg-background/70 px-3">
              <SelectValue placeholder={isZh ? `选择种族（${races.length} 项）` : `Choose a race (${races.length} options)`}>
                {selectedRace
                  ? ruleName(selectedRace)
                  : null}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-96">
              {racesBySource.map(([source, sourceRaces]) => (
                <SelectGroup key={source}>
                  <SelectLabel>{tx(ruleSourceLabel(source))}</SelectLabel>
                  {sourceRaces.map((race) => (
                    <SelectItem key={race.id} value={race.id}>
                      <span className="font-medium">
                        {ruleName(race)}
                      </span>
                      {isZh && race.name_zh && (
                        <span className="text-xs text-muted-foreground">
                          {race.name_en}
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{tx("子种族 / 变体")}</label>
          <Select
            disabled={!selectedRace || !hasSubraces}
            value={subraceValid
              ? subraceId
              : selectedRace && !subraceRequired
                ? '__base__'
                : null}
            onValueChange={(value: string | null) => {
              if (!selectedRace || !value) return;
              setRace(selectedRace.id, value === '__base__' ? undefined : value);
            }}
          >
            <SelectTrigger className="h-11 w-full bg-background/70 px-3">
              <SelectValue placeholder={
                selectedRace
                  ? hasSubraces ? tx('请选择子种族') : tx('该种族没有子种族')
                  : tx('请先选择种族')
              }>
                {selectedSubrace
                  ? ruleName(selectedSubrace)
                  : selectedRace && !subraceRequired
                    ? tx('基础种族（不使用变体）')
                    : null}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-80">
              {!subraceRequired && (
                <SelectItem value="__base__">{tx("基础种族（不使用变体）")}</SelectItem>
              )}
              {selectedRace?.subraces.map((subrace) => (
                <SelectItem key={subrace.id} value={subrace.id}>
                  <span className="font-medium">
                    {ruleName(subrace)}
                  </span>
                  {isZh && subrace.name_zh && (
                    <span className="text-xs text-muted-foreground">
                      {subrace.name_en}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {tx(ruleSourceLabel(subrace.source))}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {races.length === 0 && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{isZh ? '当前规则来源没有可选种族，请返回规则设定检查来源。' : 'No races are available from these sources. Check the rule sources in the first step.'}</p>}

      {selectedRace ? (
        <Card className="overflow-hidden border-border/80 bg-card/80">
          <CardHeader className="border-b border-border/70 bg-muted/20">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-xl">
                  {ruleName(selectedSubrace ?? selectedRace)}
                </CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  {selectedSubrace
                    ? `${ruleName(selectedRace)} · ${selectedSubrace.name_en}`
                    : selectedRace.name_en}
                </p>
              </div>
              <Badge variant="outline">
                {tx(ruleSourceLabel(selectedSubrace?.source ?? selectedRace.source))}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5 pt-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border/70 bg-background/40 p-3">
                <p className="text-xs text-muted-foreground">{tx("速度")}</p>
                <p className="mt-1 font-semibold">{selectedRace.speed} {tx('尺')}</p>
              </div>
              <div className="rounded-lg border border-border/70 bg-background/40 p-3">
                <p className="text-xs text-muted-foreground">{tx("体型")}</p>
                <p className="mt-1 font-semibold">
                  {tx(SIZE_ZH[selectedSize] ?? selectedSize)}
                </p>
              </div>
              <div className="col-span-2 rounded-lg border border-border/70 bg-background/40 p-3">
                <p className="text-xs text-muted-foreground">{tx("属性加值")}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedBonuses.length > 0
                    ? selectedBonuses.map((bonus, index) => (
                        <Badge key={`${bonus}-${index}`} variant="secondary">
                          {bonus}
                        </Badge>
                      ))
                    : <span className="text-sm text-muted-foreground">{tx("无固定加值")}</span>}
                </div>
              </div>
            </div>

            {selectedLanguages.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{tx("语言")}</p>
                <p className="mt-2 text-sm">{selectedLanguages.join(isZh ? '、' : ', ')}</p>
              </div>
            )}

            {selectedTraits.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{tx("种族特性")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {selectedTraits.map((trait, index) => (
                    <Badge key={`${trait}-${index}`} variant="outline">
                      {trait}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card/30 px-6 py-12 text-center">
          <p className="text-sm font-medium">{tx("尚未选择种族")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{tx("选择后将在这里显示属性、语言与种族特性。")}</p>
        </div>
      )}

      {raceChoiceLoading && (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{tx("正在加载种族规则选择...")}</div>
      )}

      {detailError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <p>{tx("种族详细规则加载失败：")}{tx('无法连接规则数据库，请确认本地规则服务正在运行后重试。')}</p>
          <button
            type="button"
            className="mt-3 rounded-md border border-destructive/40 px-3 py-1.5 text-xs hover:bg-destructive/10"
            onClick={() => {
              setRaceDetailError(null);
              setDetailLoadAttempt((attempt) => attempt + 1);
            }}
          >{tx("重新加载")}</button>
        </div>
      )}

      {currentChoiceResult?.error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <p>{tx("种族规则选择加载失败：")}{tx('无法连接规则数据库，请确认本地规则服务正在运行后重试。')}</p>
          <button
            type="button"
            className="mt-3 rounded-md border border-destructive/40 px-3 py-1.5 text-xs hover:bg-destructive/10"
            onClick={() => {
              setChoiceLoadResult(null);
              setChoiceLoadAttempt((attempt) => attempt + 1);
            }}
          >{tx("重新加载")}</button>
        </div>
      )}

      {(currentChoiceResult?.warnings.length ?? 0) > 0 && (
        <div className="rounded-md border border-warning-edge bg-warning-surface px-4 py-3 text-sm text-warning">
          {isZh ? '部分规则选项无法解析，请核对规则来源后重试。' : 'Some rule options could not be resolved. Check your rule sources and retry.'}
        </div>
      )}

      {choiceGroups.length > 0 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-medium">{tx("种族规则选择")}</h3>
            <p className="text-sm text-muted-foreground">{tx("以下候选项直接来自 PHB 2014 规则数据库")}</p>
          </div>
          {choiceGroups.map((group) => {
            const selected = featureChoices[group.choiceId] ?? [];
            return (
              <Card key={group.choiceId}>
                <CardHeader className="px-4 pb-2 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-sm">{ruleName(group)}</CardTitle>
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
                      >{tx("清除")}</button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-2 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.options.map((option) => {
                    const isSelected = selected.some(
                      (choice) => choice.id === option.option_id,
                    );
                    const atMax = !isSelected && selected.length >= group.maxPicks;
                    const skillAbility = skillAbilityIdForOption(option);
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
                          <span className="min-w-0 flex-1 text-sm font-medium">
                            {ruleName(option)}
                          </span>
                          {skillAbility && (
                            <span className="ml-auto shrink-0 text-xs font-medium text-muted-foreground">
                              {tx(ABILITY_ZH[skillAbility])} {tx('属性')}</span>
                          )}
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
