import { useEffect, useState } from 'react';
import { api, type RaceSummary } from '@/lib/api';
import { useWizardStore } from '@/stores/character-creation';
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

export default function RaceStep() {
  const [races, setRaces] = useState<RaceSummary[]>([]);
  const [loading, setLoading] = useState(true);

  /** Trait ID → name_zh cache populated from /api/races/:id detail endpoint */
  const [traitNameResult, setTraitNameResult] = useState<{
    raceId: string;
    cache: Record<string, string>;
  } | null>(null);

  const raceId = useWizardStore((s) => s.raceId);
  const subraceId = useWizardStore((s) => s.subraceId);
  const setRace = useWizardStore((s) => s.setRace);

  useEffect(() => {
    let cancelled = false;
    api.getRaces().then((data) => {
      if (!cancelled) {
        setRaces(data);
        setLoading(false);
      }
    }).catch(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  // Fetch full race detail (with expanded traits) when selected race changes
  useEffect(() => {
    if (!raceId) return;
    let cancelled = false;
    api.getRace(raceId).then((data) => {
      if (cancelled) return;
      const cache: Record<string, string> = {};
      if (Array.isArray(data.traits)) {
        for (const t of data.traits) {
          const id = t.id;
          const nameZh = t.name_zh ?? '';
          if (id && nameZh) cache[id] = nameZh;
        }
      }
      setTraitNameResult({ raceId, cache });
    }).catch(() => {
      if (!cancelled) setTraitNameResult({ raceId, cache: {} });
    });
    return () => { cancelled = true; };
  }, [raceId]);

  const traitNameCache = traitNameResult?.raceId === raceId
    ? traitNameResult.cache
    : {};

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        加载中...
      </div>
    );
  }

  const selectedRace = races.find((r) => r.id === raceId);
  const hasSubraces = selectedRace && selectedRace.subraces.length > 0;
  // Validate stored subraceId actually belongs to the selected race (B-20)
  const subraceValid = hasSubraces && selectedRace!.subraces.some((s) => s.id === subraceId);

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
            <Card
              key={race.id}
              className={[
                'cursor-pointer transition-colors',
                isSelected
                  ? 'ring-2 ring-primary'
                  : 'hover:ring-foreground/25',
              ].join(' ')}
              onClick={() => setRace(race.id, undefined)}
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
          );
        })}
      </div>

      {/* Subrace selection */}
      {hasSubraces && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-medium">
            选择{selectedRace!.name_zh || selectedRace!.name_en}的子种族
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {selectedRace!.subraces.map((sub) => {
              const isSubSelected = sub.id === subraceId && subraceValid;
              const subBonuses = formatAbilityBonuses(sub.ability_bonuses_json);
              const subTraits = formatTraits(sub.traits_json, traitNameCache);

              return (
                <Card
                  key={sub.id}
                  className={[
                    'cursor-pointer transition-colors',
                    isSubSelected
                      ? 'ring-2 ring-primary'
                      : 'hover:ring-foreground/25',
                  ].join(' ')}
                  size="sm"
                  onClick={() => setRace(raceId, sub.id)}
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
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
