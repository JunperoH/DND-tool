// ============================================================
// ConfirmStep — Final review & character save
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWizardStore } from '@/stores/character-creation';
import {
  api,
  type RaceSummary,
  type ClassSummary,
  type BackgroundSummary,
  type FeatSummary,
} from '@/lib/api';
import { ABILITY_KEYS, abilityModifier, parseJson } from '@/engine/types';
import type {
  AbilityKey,
  CharacterInput,
  ComputedCharacter,
  CharacterSpellEntry,
  ClassData,
} from '@/engine/types';
import { buildCharacter } from '@/engine';
import { ApiRuleDataProvider } from '@/lib/rule-data-provider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { fetchDefaultRacialBonuses } from '@/lib/racial';
import type { AbilityBonus } from '@/engine/types';
import {
  selectedChoicesByType,
  selectedOptionIdsByType,
} from '@/lib/rule-choice-selections';
import { RACE_CHOICE_OWNER_TYPES } from '@/lib/race-choice-groups';
import { fixedRacialSkillIds } from '@/lib/skill-choice-groups';
import {
  fixedBackgroundToolIds,
  fixedClassToolIds,
} from '@/lib/fixed-proficiencies';
import {
  characterArmorProficiencies,
  checkFeatPrerequisites,
  computeFeatAwareAbilityScores,
  hasClassSpellcastingCapability,
} from '@/lib/feat-prerequisites';

// ---- Constants ----

const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
};
const EMPTY_ABILITY_BONUSES: AbilityBonus[] = [];

/** Fallback: turn a snake-case id into a readable label. */
function formatId(id: string): string {
  return id
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// ---- Component ----

export default function ConfirmStep() {
  const store = useWizardStore();
  const navigate = useNavigate();

  // ---- Default racial bonuses (fetched lazily for "default" mode) ----
  const racialAbilityChoiceKey = selectedOptionIdsByType(
    store.featureChoices,
    'ability_score',
    RACE_CHOICE_OWNER_TYPES,
  ).sort().join(',');
  const racialBonusKey = store.racialBonusMode === 'default' && store.raceId
    ? `${store.raceId}:${store.subraceId ?? ''}:${racialAbilityChoiceKey}`
    : null;
  const [racialBonusResult, setRacialBonusResult] = useState<{
    key: string;
    bonuses: AbilityBonus[];
  } | null>(null);

  useEffect(() => {
    if (!racialBonusKey || !store.raceId) return;
    let cancelled = false;
    fetchDefaultRacialBonuses(
      store.raceId,
      store.subraceId,
      store.featureChoices,
    )
      .then((b) => {
        if (!cancelled) setRacialBonusResult({ key: racialBonusKey, bonuses: b });
      })
      .catch(() => {
        if (!cancelled) {
          setRacialBonusResult({ key: racialBonusKey, bonuses: EMPTY_ABILITY_BONUSES });
        }
      });
    return () => { cancelled = true; };
  }, [
    racialBonusKey,
    store.featureChoices,
    store.raceId,
    store.subraceId,
  ]);

  const defaultRacialBonuses = racialBonusResult?.key === racialBonusKey
    ? racialBonusResult.bonuses
    : EMPTY_ABILITY_BONUSES;

  const [featMap, setFeatMap] = useState<Map<string, FeatSummary>>(new Map());

  useEffect(() => {
    api.getFeats()
      .then((feats) => setFeatMap(new Map(feats.map((feat) => [feat.id, feat]))))
      .catch(console.error);
  }, []);

  // ---- Compute final ability scores (race + ASI + feats) ----
  const activeRacialBonuses = store.racialBonusMode === 'tasha'
      ? store.customRacialBonuses
      : defaultRacialBonuses;
  const chosenFeatIds = [
    ...new Set([
      ...store.levelChoices
        .filter((choice) => choice.type === 'feat' && choice.featId)
        .map((choice) => choice.featId!),
      ...selectedOptionIdsByType(store.featureChoices, 'feat'),
    ]),
  ];
  const chosenFeats = chosenFeatIds
    .map((id) => featMap.get(id))
    .filter((feat): feat is FeatSummary => Boolean(feat));
  const selectedFeatAbilityIds = selectedOptionIdsByType(
    store.featureChoices,
    'ability_score',
    ['feat'],
  );
  const finalScores = computeFeatAwareAbilityScores(
    store.baseAbilityScores,
    activeRacialBonuses,
    store.levelChoices,
    chosenFeats,
    selectedFeatAbilityIds,
  );

  // ---- Local state ----

  const [characterName, setCharacterName] = useState(store.characterName);
  const [playerName, setPlayerName] = useState(store.playerName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ---- Reference data for display names ----

  const [raceMap, setRaceMap] = useState<Map<string, RaceSummary>>(new Map());
  const [classMap, setClassMap] = useState<Map<string, ClassSummary>>(new Map());
  const [bgMap, setBgMap] = useState<Map<string, BackgroundSummary>>(new Map());

  useEffect(() => {
    api.getRaces().then((r) => setRaceMap(new Map(r.map((x) => [x.id, x])))).catch(console.error);
    api.getClasses().then((c) => setClassMap(new Map(c.map((x) => [x.id, x])))).catch(console.error);
    api.getBackgrounds().then((b) => setBgMap(new Map(b.map((x) => [x.id, x])))).catch(console.error);
  }, []);

  // Persist names to store on change
  useEffect(() => {
    store.setName(characterName, playerName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterName, playerName]);

  // ---- Resolved display names ----

  const race = raceMap.get(store.raceId);
  const background = bgMap.get(store.backgroundId);

  const classEntries = useMemo(
    () =>
      store.classes.map((wc) => ({
        ...wc,
        summary: classMap.get(wc.classId),
      })),
    [store.classes, classMap],
  );

  // ---- Derived data ----

  const totalLevel = store.getTotalLevel();
  const selectedChoiceSkills = selectedOptionIdsByType(
    store.featureChoices,
    'skill',
  );
  const selectedChoiceSpells = selectedOptionIdsByType(
    store.featureChoices,
    'spell',
  );
  const selectedChoiceLanguages = selectedOptionIdsByType(
    store.featureChoices,
    'language',
  );
  const selectedChoiceTools = selectedChoicesByType(
    store.featureChoices,
    'equipment',
  )
    .filter((choice) => {
      try {
        const metadata = JSON.parse(choice.metadata_json ?? '{}') as {
          category?: string
        };
        return metadata.category === 'tools';
      } catch {
        return false;
      }
    })
    .map((choice) => choice.id);
  const fixedRaceSkills = fixedRacialSkillIds(
    race ?? null,
    store.subraceId,
  );
  const fixedBackgroundSkills = background
    ? parseJson<string[]>(background.skill_prof_json, [])
    : [];
  const fixedRaceLanguages = race
    ? parseJson<string[]>(race.languages_json, [])
    : [];
  const fixedTools = [
    ...fixedBackgroundToolIds(store.backgroundId),
    ...fixedClassToolIds(store.classes.map((item) => item.classId)),
  ];
  const chosenSkillProficiencies = [
    ...new Set([
      ...store.skillProficiencies,
      ...fixedRaceSkills,
      ...fixedBackgroundSkills,
      ...selectedChoiceSkills,
    ]),
  ];
  const chosenSpells = [
    ...new Set([...store.selectedSpells, ...selectedChoiceSpells]),
  ];
  const chosenLanguages = [
    ...new Set([...fixedRaceLanguages, ...selectedChoiceLanguages]),
  ];
  const chosenTools = [
    ...new Set([...fixedTools, ...selectedChoiceTools]),
  ];
  const spellCount = chosenSpells.length;
  const prerequisiteClassMap = new Map(
    [...classMap.entries()].map(([id, value]) => [
      id,
      value as unknown as ClassData,
    ]),
  );
  const armorProficiencies = characterArmorProficiencies(
    store.classes,
    prerequisiteClassMap,
    chosenFeatIds,
  );
  const canCastSpell = chosenSpells.length > 0
    || hasClassSpellcastingCapability(store.classes, prerequisiteClassMap);
  const invalidFeats = chosenFeats
    .map((feat) => ({
      feat,
      check: checkFeatPrerequisites(feat, {
        abilityScores: finalScores,
        armorProficiencies,
        canCastSpell,
      }),
    }))
    .filter((item) => !item.check.met);

  // ---- Save handler ----

  const handleSave = async () => {
    if (!characterName.trim()) {
      setError('请输入角色名称');
      return;
    }
    if (chosenFeatIds.length !== chosenFeats.length) {
      setError('专长数据仍在加载，请稍后再保存');
      return;
    }
    if (invalidFeats.length > 0) {
      setError(
        invalidFeats.map(({ feat, check }) =>
          `${feat.name_zh || feat.name_en}：${check.reasons.join('；')}`,
        ).join('；'),
      );
      return;
    }

    setSaving(true);
    setError(null);

    // ---- Engine-computed values (populated by buildCharacter) ----
    let computedHp = 0;
    let computedProficiency = 0;
    let computedSpellSlots: number[] = [];
    let computedHitDieRolls: Record<string, number[]> | null = null;
    let computedResult: ComputedCharacter | null = null;
    const ruleChoiceInput = Object.values(store.featureChoices).flatMap(
      (choices) => choices.map((choice) => ({
        choiceId: choice.choiceId,
        optionType: choice.optionType,
        optionId: choice.id,
        ownerType: choice.ownerType,
        ownerId: choice.ownerId,
        classId: choice.classId,
        level: choice.level,
        metadataJson: choice.metadata_json,
      })),
    );

    try {
      // Attempt to run the character engine before saving
      if (store.raceId && store.classes.length > 0 && store.backgroundId) {
        const provider = new ApiRuleDataProvider();

        const input: CharacterInput = {
          name: characterName,
          playerName: playerName || undefined,
          raceId: store.raceId,
          subraceId: store.subraceId || undefined,
          backgroundId: store.backgroundId,
          classes: store.classes.map((wc) => ({
            classId: wc.classId,
            subclassId: wc.subclassId || undefined,
            level: wc.level,
            hitDieRolls: [],
          })),
          baseAbilityScores: { ...store.baseAbilityScores },
          racialAbilityBonuses: activeRacialBonuses,
          levelChoices: store.levelChoices,
          selectedFeatIds: chosenFeatIds,
          ruleChoices: ruleChoiceInput,
          skillProficiencies: chosenSkillProficiencies,
          toolProficiencies: chosenTools,
          languages: chosenLanguages,
          spells: chosenSpells.map(
            (spellId): CharacterSpellEntry => ({
              spellId,
              isPrepared: false,
            }),
          ),
          inventory: store.inventory.map((item) => ({
            equipmentId: item.equipmentId,
            quantity: item.quantity,
            isEquipped: item.isEquipped,
          })),
          gold: store.gold,
          silver: store.silver,
          copper: store.copper,
        };

        const result = await buildCharacter(input, provider);
        computedResult = result;

        computedHp = result.maxHp;
        computedProficiency = result.proficiencyBonus;
        computedSpellSlots = result.spellSlots;

        // Collect hit die rolls per class (level 1 = max die, higher = average)
        const hitDieMap = new Map<string, number[]>();
        for (const cls of result.input.classes) {
          if (cls.classId && cls.level > 0) {
            const rolls: number[] = [];
            // Level 1 gets max die (stored as the die value itself)
            // Subsequent levels get average rounded up
            for (let lv = 1; lv <= cls.level; lv++) {
              rolls.push(lv === 1 ? 0 : 0); // placeholder; engine doesn't compute actual rolls
            }
            hitDieMap.set(cls.classId, rolls);
          }
        }
        if (hitDieMap.size > 0) {
          computedHitDieRolls = Object.fromEntries(hitDieMap);
        }
      }
    } catch (engineErr) {
      // Engine computation failed — proceed with raw store data (graceful degradation)
      console.warn('buildCharacter() failed, saving raw store state:', engineErr);
    }

    try {
      // Map wizard store to server-expected field names
      const primaryClass = store.classes[0];
      // Total level across all classes (for multiclass characters)
      const totalLevel = store.classes.reduce((sum, c) => sum + c.level, 0) || 1;
      const persistedScores = computedResult?.abilityScores ?? finalScores;
      const persistedSkills = computedResult
        ? [...computedResult.skillProfs]
        : chosenSkillProficiencies;
      const persistedTools = computedResult?.toolProfs ?? chosenTools;
      const persistedLanguages = computedResult?.languages ?? chosenLanguages;
      const persistedSpells = new Map(
        chosenSpells.map((spellId) => [
          spellId,
          {
            spell_id: spellId,
            is_prepared: 0,
            is_always_prepared: 0,
          },
        ]),
      );
      for (const spell of computedResult?.grantedSpells ?? []) {
        persistedSpells.set(spell.id, {
          spell_id: spell.id,
          is_prepared: spell.prepared ? 1 : 0,
          is_always_prepared: spell.prepared ? 1 : 0,
        });
      }
      const persistedFeatures = computedResult
        ? computedResult.features.map((feature) => ({
            feature_id: feature.id,
            name: feature.name,
            description: feature.description,
            source_type: feature.source,
            level_gained: feature.level,
          }))
        : [
            ...Object.entries(store.featureChoices).flatMap(([key, choices]) =>
              choices
                .filter((choice) => choice.optionType === 'class_feature')
                .map((choice) => ({
                  feature_id: choice.id,
                  name: choice.name_zh || choice.name_en || key,
                  source_type: 'choice',
                })),
            ),
            ...chosenFeatIds.map((featId) => {
              const feat = featMap.get(featId);
              return {
                feature_id: featId,
                name: feat?.name_zh || feat?.name_en || featId,
                source_type: 'feat',
              };
            }),
          ];
      const payload: Record<string, unknown> = {
        name: characterName,
        player_name: playerName || undefined,
        race_id: store.raceId || undefined,
        subrace_id: store.subraceId || undefined,
        background_id: store.backgroundId || undefined,
        class_id: primaryClass?.classId || undefined,
        subclass_id: primaryClass?.subclassId || undefined,
        level: totalLevel,
        ability_scores_json: JSON.stringify(persistedScores),
        skill_prof_json: JSON.stringify(persistedSkills),
        saving_throw_prof_json: computedResult
          ? JSON.stringify([...computedResult.savingThrowProfs])
          : undefined,
        armor_prof_json: computedResult
          ? JSON.stringify(computedResult.armorProfs)
          : undefined,
        weapon_prof_json: computedResult
          ? JSON.stringify(computedResult.weaponProfs)
          : undefined,
        tool_prof_json: JSON.stringify(persistedTools),
        language_json: JSON.stringify(persistedLanguages),
        spellcasting_ability_id: computedResult?.spellcastingAbility ?? undefined,
        custom_traits_json: computedResult
          ? JSON.stringify({
              resistances: computedResult.resistances,
              visions: computedResult.visions,
              capabilities: computedResult.capabilities,
              stats: computedResult.ruleInterpretation.stats,
              diagnostics: computedResult.ruleInterpretation.diagnostics,
            })
          : undefined,
        gold: store.gold,
        silver: store.silver,
        copper: store.copper,
        // Engine-computed fields
        max_hp: computedHp,
        proficiency_bonus: computedProficiency,
        spell_slots_total_json: computedSpellSlots.length > 0
          ? JSON.stringify(computedSpellSlots)
          : undefined,
        // Extended data for related tables
        _classes: store.classes.map((wc) => ({
          class_id: wc.classId,
          subclass_id: wc.subclassId || null,
          level: wc.level,
        })),
        _level_choices: store.levelChoices.map((choice) => ({
          class_id: choice.classId,
          level: choice.level,
          choice_type: choice.type,
          ability_scores_json: choice.abilityIncreases
            ? JSON.stringify(choice.abilityIncreases)
            : null,
          feat_id: choice.featId || null,
        })),
        _spells: [...persistedSpells.values()],
        _inventory: store.inventory.map((item) => ({
          equipment_id: item.equipmentId,
          quantity: item.quantity,
          is_equipped: item.isEquipped ? 1 : 0,
        })),
        _features: persistedFeatures,
        _rule_choices: Object.values(store.featureChoices).flatMap((choices) =>
          choices.map((choice) => ({
            choice_id: choice.choiceId,
            option_type: choice.optionType,
            option_id: choice.id,
            owner_type: choice.ownerType,
            owner_id: choice.ownerId,
            class_id: choice.classId || null,
            level: choice.level,
            name: choice.name_zh || choice.name_en,
            metadata_json: choice.metadata_json,
          })),
        ),
      };

      // Attach hit die rolls if populated
      if (computedHitDieRolls) {
        payload.hit_die_rolls_json = JSON.stringify(computedHitDieRolls);
      }

      const result = await api.createCharacter(payload) as { id?: number } | null;

      if (result && result.id) {
        navigate(`/characters/${result.id}`);
      } else {
        navigate('/characters');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '保存角色时发生未知错误';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  // ---- Reset handler ----

  const handleReset = () => {
    store.reset();
  };

  // ---- Render ----

  return (
    <div className="space-y-6">
      {/* Name inputs */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="character-name">角色名称</Label>
          <Input
            id="character-name"
            placeholder="输入角色名称"
            value={characterName}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setCharacterName(e.target.value)
            }
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="player-name">玩家名称</Label>
          <Input
            id="player-name"
            placeholder="输入玩家名称"
            value={playerName}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setPlayerName(e.target.value)
            }
          />
        </div>
      </div>

      <Separator />

      {/* Summary */}
      <ScrollArea className="h-[420px]">
        <div className="space-y-6 pr-3">
          {/* ---- Race ---- */}
          <Section title="种族">
            <p className="text-sm">
              {race?.name_zh || race?.name_en || store.raceId || '未选择'}
              {race?.name_zh && (
                <span className="ml-1 text-muted-foreground">
                  ({race.name_en})
                </span>
              )}
              {store.subraceId && (
                <span className="ml-2 text-muted-foreground">
                  — {store.subraceId}
                </span>
              )}
            </p>
          </Section>

          {/* ---- Classes ---- */}
          <Section title="职业">
            {classEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">未选择职业</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {classEntries.map((entry, idx) => (
                  <Badge key={idx} variant="secondary" className="text-xs">
                    {entry.summary?.name_zh ||
                      entry.summary?.name_en ||
                      formatId(entry.classId)}{' '}
                    Lv.{entry.level}
                  </Badge>
                ))}
                <span className="flex items-center text-xs text-muted-foreground">
                  总等级: {totalLevel}
                </span>
              </div>
            )}
          </Section>

          {/* ---- Background ---- */}
          <Section title="背景">
            <p className="text-sm">
              {background?.name_zh ||
                background?.name_en ||
                store.backgroundId ||
                '未选择'}
              {background?.name_zh && background?.name_en && (
                <span className="ml-1 text-muted-foreground">
                  ({background.name_en})
                </span>
              )}
            </p>
          </Section>

          <Separator />

          {/* ---- Ability Scores ---- */}
          <Section title="属性值">
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
              {ABILITY_KEYS.map((key) => {
                const base = store.baseAbilityScores[key];
                const score = finalScores[key];
                const mod = abilityModifier(score);
                const modStr = mod >= 0 ? `+${mod}` : `${mod}`;
                const racialDiff = score - base;
                return (
                  <div key={key} className="flex items-baseline gap-2 text-sm">
                    <span className="w-8 text-muted-foreground">
                      {ABILITY_LABELS[key]}
                    </span>
                    <span className="font-mono font-medium">{score}</span>
                    {racialDiff !== 0 && (
                      <span className="text-xs text-primary">
                        ({base}{racialDiff > 0 ? '+' : ''}{racialDiff})
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      ({modStr})
                    </span>
                  </div>
                );
              })}
            </div>
          </Section>

          <Separator />

          {/* ---- Skills ---- */}
          <Section title="技能熟练">
            {chosenSkillProficiencies.length === 0 ? (
              <p className="text-sm text-muted-foreground">未选择技能</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenSkillProficiencies.map((skill) => (
                  <Badge key={skill} variant="outline" className="text-xs">
                    {formatId(skill)}
                  </Badge>
                ))}
              </div>
            )}
          </Section>

          <Section title="语言">
            {chosenLanguages.length === 0 ? (
              <p className="text-sm text-muted-foreground">无语言记录</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenLanguages.map((language) => (
                  <Badge key={language} variant="outline" className="text-xs">
                    {formatId(language)}
                  </Badge>
                ))}
              </div>
            )}
          </Section>

          <Section title="工具熟练">
            {chosenTools.length === 0 ? (
              <p className="text-sm text-muted-foreground">无工具熟练</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenTools.map((tool) => (
                  <Badge key={tool} variant="outline" className="text-xs">
                    {formatId(tool)}
                  </Badge>
                ))}
              </div>
            )}
          </Section>

          <Section title="专长">
            {chosenFeatIds.length === 0 ? (
              <p className="text-sm text-muted-foreground">未选择专长</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenFeatIds.map((featId) => {
                  const feat = featMap.get(featId);
                  return (
                    <Badge key={featId} variant="outline" className="text-xs">
                      {feat?.name_zh || feat?.name_en || formatId(featId)}
                    </Badge>
                  );
                })}
              </div>
            )}
          </Section>

          {/* ---- Spells ---- */}
          <Section title="法术">
            <p className="text-sm">
              {spellCount > 0 ? (
                <>已选择 {spellCount} 个法术</>
              ) : (
                <span className="text-muted-foreground">无法术</span>
              )}
            </p>
          </Section>

          {/* ---- Equipment ---- */}
          <Section title="装备">
            <p className="text-sm">
              {store.inventory.length > 0 ? (
                <>
                  {store.inventory.length} 件装备
                  {store.inventory.some((i) => i.quantity > 1) && (
                    <span className="text-muted-foreground">
                      {' '}(共{' '}
                      {store.inventory.reduce((s, i) => s + i.quantity, 0)} 件)
                    </span>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground">无装备</span>
              )}
            </p>
          </Section>

          {/* ---- Currency ---- */}
          <Section title="货币">
            <div className="flex gap-3 text-sm">
              <span>
                <span className="text-muted-foreground">金: </span>
                <span className="font-medium">{store.gold} gp</span>
              </span>
              <span>
                <span className="text-muted-foreground">银: </span>
                <span className="font-medium">{store.silver} sp</span>
              </span>
              <span>
                <span className="text-muted-foreground">铜: </span>
                <span className="font-medium">{store.copper} cp</span>
              </span>
            </div>
          </Section>
        </div>
      </ScrollArea>

      {/* Error message */}
      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <Button onClick={store.prevStep} variant="outline" disabled={saving}>
            上一步
          </Button>
          <Button
            onClick={handleReset}
            variant="destructive"
            disabled={saving}
          >
            重新开始
          </Button>
        </div>
        <Button
          onClick={handleSave}
          disabled={saving || !characterName.trim()}
          className="sm:min-w-[120px]"
        >
          {saving ? '保存中...' : '保存角色'}
        </Button>
      </div>
    </div>
  );
}

// ---- Sub-components ----

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}
