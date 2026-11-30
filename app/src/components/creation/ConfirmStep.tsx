import { clearWizardDraft } from '@/lib/wizard-draft';
import { ruleLabel, type RuleLabel } from '@/lib/rule-labels';
import { featPrerequisiteMessage } from '@/lib/feature-step-locale';
import { useWorkflowLocale } from '@/lib/workflow-locale';
import { savedWizardSpellSources, wizardSpellSource } from '@/lib/wizard-spell-source';
// ============================================================
// ConfirmStep — Final review & character save
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  createWizardSnapshot,
  useWizardStore,
} from '@/stores/character-creation';
import { buildCharacterDocument, restoreCharacterDocument } from '@/lib/character-document';
import { sorcererBonusSpells, withoutManagedSorcererSpellChoices } from '@/lib/sorcerer-bonus-spells';
import { hitPointValidation } from '@/lib/wizard-hit-points';
import {
  api,
  RuleValidationError,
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
import { validatePointBuy } from '@/engine/ability-scores';
import { backgroundCollege, STRIXHAVEN_INITIATE } from '@/engine/strixhaven';
import { getCantripCount, getSingleClassSlots } from '@/engine/spell-slots';
import { ApiRuleDataProvider } from '@/lib/rule-data-provider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { fetchDefaultRacialBonuses, racialAbilitySelectionKey } from '@/lib/racial';
import type { AbilityBonus } from '@/engine/types';
import {
  selectedChoicesByType,
  selectedOptionIdsByType,
} from '@/lib/rule-choice-selections';
import { fixedRacialSkillIds } from '@/lib/skill-choice-groups';
import { isToolProficiencyChoice } from '@/lib/proficiency-selection';
import {
  fixedBackgroundToolIds,
  fixedClassToolIds,
} from '@/lib/fixed-proficiencies';
import { CUSTOM_BACKGROUND_ID } from '@/lib/custom-background';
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
const DAMAGE_TYPE_ZH: Record<string, string> = {
  bludgeoning: '钝击',
  piercing: '穿刺',
  slashing: '挥砍',
};

/** Fallback: turn a snake-case id into a readable label. */
function formatId(id: string): string {
  return id
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function signed(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

// ---- Component ----

export default function ConfirmStep() {
  const { tx, isZh, ruleName, language } = useWorkflowLocale();
  const store = useWizardStore();
  const navigate = useNavigate();
  const { id: editingIdParam } = useParams<{ id: string }>();
  const editingId = editingIdParam ? Number(editingIdParam) : null;
  const [rulesLoadAttempt, setRulesLoadAttempt] = useState(0);
  const [rulesLoadError, setRulesLoadError] = useState<string | null>(null);
  const [featsLoaded, setFeatsLoaded] = useState(false);
  const [referencesLoaded, setReferencesLoaded] = useState(false);

  // ---- Default racial bonuses (fetched lazily for "default" mode) ----
  const racialAbilityChoiceKey = racialAbilitySelectionKey(store.featureChoices);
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
          setRulesLoadError('种族属性加值加载失败');
        }
      });
    return () => { cancelled = true; };
  }, [
    racialBonusKey,
    store.featureChoices,
    store.raceId,
    store.subraceId,
    rulesLoadAttempt,
  ]);

  const defaultRacialBonuses = racialBonusResult?.key === racialBonusKey
    ? racialBonusResult.bonuses
    : EMPTY_ABILITY_BONUSES;

  const [featMap, setFeatMap] = useState<Map<string, FeatSummary>>(new Map());

  useEffect(() => {
    let cancelled = false;
    api.getFeats()
      .then((feats) => {
        if (!cancelled) {
          setFeatMap(new Map(feats.map((feat) => [feat.id, feat])));
          setFeatsLoaded(true);
        }
      })
      .catch((loadError) => {
        if (!cancelled) {
          setRulesLoadError(
            loadError instanceof Error ? loadError.message : String(loadError),
          );
          setFeatsLoaded(true);
        }
      });
    return () => { cancelled = true; };
  }, [rulesLoadAttempt]);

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
  const finalScores = store.abilityScoresAreFinal
    ? { ...store.baseAbilityScores }
    : computeFeatAwareAbilityScores(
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
  const [labels, setLabels] = useState<RuleLabel[]>([]);

  // ---- Reference data for display names ----

  const [raceMap, setRaceMap] = useState<Map<string, RaceSummary>>(new Map());
  const [classMap, setClassMap] = useState<Map<string, ClassSummary>>(new Map());
  const [bgMap, setBgMap] = useState<Map<string, BackgroundSummary>>(new Map());

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getRaces(), api.getClasses(), api.getBackgrounds(), api.getRuleLabels()])
      .then(([races, classes, backgrounds, ruleLabels]) => {
        if (cancelled) return;
        setLabels(ruleLabels);
        setRaceMap(new Map(races.map((item) => [item.id, item])));
        setClassMap(new Map(classes.map((item) => [item.id, item])));
        setBgMap(new Map(backgrounds.map((item) => [item.id, item])));
        setReferencesLoaded(true);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setRulesLoadError(
            loadError instanceof Error ? loadError.message : String(loadError),
          );
          setReferencesLoaded(true);
        }
      });
    return () => { cancelled = true; };
  }, [rulesLoadAttempt]);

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
  const featureChoices = withoutManagedSorcererSpellChoices(store.featureChoices);
  const selectedChoiceSpells = selectedOptionIdsByType(featureChoices, 'spell');
  const selectedChoiceLanguages = selectedOptionIdsByType(
    store.featureChoices,
    'language',
  );
  const selectedChoiceTools = Object.values(store.featureChoices).flat()
    .filter(isToolProficiencyChoice)
    .map((choice) => choice.id);
  const chosenCompanions = selectedChoicesByType(
    store.featureChoices,
    'companion',
  );
  const fixedRaceSkills = fixedRacialSkillIds(
    race ?? null,
    store.subraceId,
  );
  const isCustomBackground = store.backgroundId === CUSTOM_BACKGROUND_ID;
  const fixedBackgroundSkills = isCustomBackground
    ? store.customBackground.skillProficiencies
    : background
      ? parseJson<string[]>(background.skill_prof_json, [])
      : [];
  const fixedRaceLanguages = race
    ? parseJson<string[]>(race.languages_json, [])
    : [];
  const fixedTools = [
    ...(isCustomBackground
      ? store.customBackground.toolProficiencies
      : fixedBackgroundToolIds(store.backgroundId)),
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
  const bonusSpells = sorcererBonusSpells(store.classes, store.editingSorcererBonuses);
  const chosenSpells = [...new Set([...store.selectedSpells, ...selectedChoiceSpells])]
    .filter(id => !bonusSpells?.ids.includes(id));
  const chosenLanguages = [
    ...new Set([
      ...fixedRaceLanguages,
      ...(isCustomBackground ? store.customBackground.languages : []),
      ...selectedChoiceLanguages,
    ]),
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
        hasSpellcastingFeature: hasClassSpellcastingCapability(store.classes, prerequisiteClassMap),
        raceIds: [store.raceId, store.subraceId],
        characterLevel: totalLevel,
        featIds: backgroundCollege(store.backgroundId) ? [...chosenFeatIds, STRIXHAVEN_INITIATE] : chosenFeatIds,
      }),
    }))
    .filter((item) => !item.check.met);

  const ruleChoiceInput = Object.values(featureChoices).flatMap(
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
  const makeCharacterInput = (spellIds = chosenSpells): CharacterInput => ({
    name: characterName || '未命名角色',
    playerName: playerName || undefined,
    raceId: store.raceId,
    subraceId: store.subraceId || undefined,
    backgroundId: store.backgroundId,
    customBackground: isCustomBackground ? store.customBackground : undefined,
    classes: store.classes.map((wc) => ({
      classId: wc.classId,
      subclassId: wc.subclassId || undefined,
      level: wc.level,
      hitDieRolls: wc.hitDieRolls ?? [],
    })),
    baseAbilityScores: { ...store.baseAbilityScores },
    abilityScoresAreFinal: store.abilityScoresAreFinal,
    racialAbilityBonuses: activeRacialBonuses,
    levelChoices: store.levelChoices,
    selectedFeatIds: chosenFeatIds,
    ruleChoices: ruleChoiceInput,
    skillProficiencies: chosenSkillProficiencies,
    toolProficiencies: chosenTools,
    languages: chosenLanguages,
    spells: spellIds.map((spellId): CharacterSpellEntry => ({
      spellId,
      isPrepared: false,
    })),
    inventory: store.inventory.map((item) => ({
      equipmentId: item.equipmentId,
      quantity: item.quantity,
      isEquipped: item.isEquipped,
    })),
    gold: store.gold,
    silver: store.silver,
    copper: store.copper,
  });

  const previewKey = JSON.stringify({
    raceId: store.raceId,
    subraceId: store.subraceId,
    backgroundId: store.backgroundId,
    classes: store.classes,
    baseAbilityScores: store.baseAbilityScores,
    abilityScoresAreFinal: store.abilityScoresAreFinal,
    activeRacialBonuses,
    levelChoices: store.levelChoices,
    chosenFeatIds,
    ruleChoiceInput,
    chosenSkillProficiencies,
    chosenTools,
    chosenLanguages,
    chosenSpells,
    inventory: store.inventory,
  });
  const racialBonusesReady = store.racialBonusMode !== 'default'
    || !racialBonusKey
    || racialBonusResult?.key === racialBonusKey;
  const previewEligible = referencesLoaded
    && featsLoaded
    && racialBonusesReady
    && !rulesLoadError
    && Boolean(store.raceId)
    && Boolean(store.backgroundId)
    && store.classes.length > 0;
  const [combatPreviewState, setCombatPreviewState] = useState<{
    key: string;
    result: ComputedCharacter | null;
    failed: boolean;
  } | null>(null);
  const combatPreview = combatPreviewState?.key === previewKey
    ? combatPreviewState.result
    : null;
  const combatPreviewLoading = previewEligible
    && combatPreviewState?.key !== previewKey;
  useEffect(() => {
    if (!previewEligible) return;
    let cancelled = false;
    buildCharacter(makeCharacterInput(), new ApiRuleDataProvider())
      .then((result) => {
        if (!cancelled) {
          setCombatPreviewState({ key: previewKey, result, failed: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCombatPreviewState({ key: previewKey, result: null, failed: true });
        }
      });
    return () => { cancelled = true; };
    // previewKey is the serialized rule input; names do not affect combat values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, previewEligible]);

  // ---- Save handler ----

  const handleSave = async () => {
    if (!characterName.trim()) {
      setError('请输入角色名称');
      return;
    }
    if (!featsLoaded || !referencesLoaded) {
      setError('规则摘要仍在加载，请稍后再保存');
      return;
    }
    if (rulesLoadError) {
      setError('规则摘要加载失败：');
      return;
    }
    const hitPointError = hitPointValidation(store.classes, new Map(
      [...classMap].map(([id, data]) => [id, data.hit_die]),
    ), isZh);
    if (hitPointError) {
      setError(hitPointError);
      return;
    }
    const incompleteSteps = [1, 2, 3, 5, 6, 7, 8, 9].filter(
      (step) => store.stepValidation[step]?.valid !== true,
    );
    const abilitiesValid = store.abilityMode === 'pointbuy'
      ? validatePointBuy(store.baseAbilityScores).valid
      : Object.values(store.baseAbilityScores).every((score) => score > 0);
    if (incompleteSteps.length > 0 || !abilitiesValid) {
      setError('创建步骤已发生变化，请返回并按顺序确认所有必选项后再保存');
      return;
    }
    const totalClassLevel = store.classes.reduce(
      (sum, item) => sum + item.level,
      0,
    );
    if (
      !store.raceId
      || !store.backgroundId
      || store.classes.length === 0
      || totalClassLevel < 1
      || totalClassLevel > 20
    ) {
      setError('种族、职业、背景或总等级无效，请返回对应步骤修正');
      return;
    }
    if (chosenFeatIds.length !== chosenFeats.length) {
      setError('专长数据仍在加载，请稍后再保存');
      return;
    }
    if (invalidFeats.length > 0) {
      setError('invalid-feats');
      return;
    }

    setSaving(true);
    setError(null);

    // ---- Engine-computed values (populated by buildCharacter) ----
    let computedResult: ComputedCharacter | null = null;
    let validatedChosenSpells = chosenSpells;
    const spellSources = new Map<string, string[]>();
    try {
      // Attempt to run the character engine before saving
      if (store.raceId && store.classes.length > 0 && store.backgroundId) {
        const provider = new ApiRuleDataProvider();
        const legalSpellIds = new Set(selectedChoiceSpells);
        const classSpellLists = await Promise.all(
          store.classes.map(async (wizardClass) => {
            const data = classMap.get(wizardClass.classId);
            if (!data) return [];
            const slots = getSingleClassSlots(
              data as unknown as ClassData,
              wizardClass.level,
              wizardClass.subclassId,
            );
            const maxSpellLevel = slots.reduce(
              (max, count, index) => count > 0 ? index + 1 : max,
              0,
            );
            const cantripCount = getCantripCount(
              wizardClass.classId,
              wizardClass.level,
              wizardClass.subclassId,
            );
            if (maxSpellLevel === 0 && cantripCount === 0) return [];
            const spells = await api.getSpells({ class: wizardClass.classId, subclass: wizardClass.subclassId, background: store.backgroundId });
            return spells
              .filter((spell) => spell.level === 0
                ? cantripCount > 0
                : spell.level <= maxSpellLevel)
              .map((spell) => spell.id);
          }),
        );
        classSpellLists.forEach((spellIds, index) => {
          for (const spellId of spellIds) {
            legalSpellIds.add(spellId);
            spellSources.set(spellId, [...(spellSources.get(spellId) ?? []), store.classes[index].classId]);
          }
        });
        validatedChosenSpells = chosenSpells.filter(
          (spellId) => legalSpellIds.has(spellId),
        );

        const result = await buildCharacter(
          makeCharacterInput(validatedChosenSpells),
          provider,
        );
        computedResult = result;
      }
    } catch (engineErr) {
      setError(
        `角色规则计算失败：${
          engineErr instanceof Error ? engineErr.message : String(engineErr)
        }`,
      );
      setSaving(false);
      return;
    }

    try {
      if (!computedResult) throw new Error('角色规则计算未产生结果');
      const existingCharacter = Number.isInteger(editingId)
        && editingId !== null
        && editingId > 0
        ? await api.getCharacter(editingId)
        : null;
      const snapshot = {
        ...createWizardSnapshot(store),
        characterName,
        playerName,
      };
      if (existingCharacter) {
        // Inventory is managed on the sheet while this wizard edits the build.
        // Refresh it at save too, in case another tab changed it during editing.
        const live = restoreCharacterDocument(existingCharacter);
        snapshot.inventory = live.inventory;
        snapshot.gold = live.gold;
        snapshot.silver = live.silver;
        snapshot.copper = live.copper;
        computedResult = await buildCharacter({
          ...makeCharacterInput(validatedChosenSpells),
          inventory: live.inventory,
          gold: live.gold, silver: live.silver, copper: live.copper,
        }, new ApiRuleDataProvider());
      }
      const spellcastingSources = new Map<string, string>();
      if (store.backgroundId.startsWith('scc2021-') || store.classes.length > 1 && store.classes.some(entry => entry.classId === 'sorcerer')) {
        const retainedSources = savedWizardSpellSources(existingCharacter?.spells);
        for (const id of validatedChosenSpells) {
          const source = wizardSpellSource(spellSources.get(id) ?? [], retainedSources[id]);
          if (source) spellcastingSources.set(id, source);
        }
      }
      const payload = buildCharacterDocument({
        snapshot,
        computed: computedResult,
        selectedSpells: validatedChosenSpells,
        spellcastingSources,
        existing: existingCharacter,
      });

      const result = Number.isInteger(editingId) && editingId !== null && editingId > 0
        ? await api.updateCharacter(editingId, payload, { revision: existingCharacter?.revision, buildRevision: store.editingBuildRevision ?? undefined })
        : await api.createCharacter(payload);

      if (result && result.id) {
        store.reset();
        clearWizardDraft(editingIdParam);
        navigate(`/characters/${result.id}`);
      } else {
        navigate('/characters');
      }
    } catch (err: unknown) {
      const message = err instanceof RuleValidationError ? err.message : err instanceof Error && err.message === 'character-conflict'
        ? '角色已在另一页面更新。请重新载入编辑页面，再应用本次修改。'
        : '保存角色失败，请检查连接后重试。';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  // ---- Reset handler ----

  const handleReset = () => {
    store.reset();
    clearWizardDraft(editingIdParam);
  };

  // ---- Render ----

  return (
    <div className="space-y-6">
      {/* Name inputs */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="character-name">{tx("角色名称")}</Label>
          <Input
            id="character-name"
            placeholder={tx("输入角色名称")}
            value={characterName}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setCharacterName(e.target.value)
            }
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="player-name">{tx("玩家名称")}</Label>
          <Input
            id="player-name"
            placeholder={tx("输入玩家名称")}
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
          <Section title={tx("种族")}>
            <p className="text-sm">
              {ruleName(race) || store.raceId || tx("未选择")}
              {isZh && race?.name_zh && (
                <span className="ml-1 text-muted-foreground">
                  ({race.name_en})
                </span>
              )}
              {store.subraceId && (
                <span className="ml-2 text-muted-foreground">
                  — {ruleLabel(store.subraceId, labels, language)}
                </span>
              )}
            </p>
          </Section>

          {/* ---- Classes ---- */}
          <Section title={tx("职业")}>
            {classEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tx("未选择职业")}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {classEntries.map((entry, idx) => (
                  <Badge key={idx} variant="secondary" className="text-xs">
                    {ruleName(entry.summary) ||
                      formatId(entry.classId)}{' '}
                    Lv.{entry.level}
                  </Badge>
                ))}
                <span className="flex items-center text-xs text-muted-foreground">
                  {tx("总等级:")}{totalLevel}
                </span>
              </div>
            )}
          </Section>

          {/* ---- Background ---- */}
          <Section title={tx("背景")}>
            <p className="text-sm">
              {(isCustomBackground ? store.customBackground.name : '') ||
                ruleName(background) ||
                store.backgroundId ||
                tx("未选择")}
              {isZh && background?.name_zh && background?.name_en && (
                <span className="ml-1 text-muted-foreground">
                  ({background.name_en})
                </span>
              )}
            </p>
          </Section>

          <Separator />

          {/* ---- Ability Scores ---- */}
          <Section title={tx("属性值")}>
            <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {ABILITY_KEYS.map((key) => {
                const base = store.baseAbilityScores[key];
                const score = finalScores[key];
                const mod = abilityModifier(score);
                const modStr = mod >= 0 ? `+${mod}` : `${mod}`;
                const racialDiff = score - base;
                return (
                  <div key={key} data-testid="confirm-ability-score" className="flex flex-wrap items-baseline gap-2 text-sm">
                    <span className="shrink-0 text-muted-foreground">
                      {tx(ABILITY_LABELS[key])}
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

          {/* ---- Automatic combat calculations ---- */}
          <Section title={tx("自动战斗数据")}>
            {combatPreviewLoading ? (
              <p className="text-sm text-muted-foreground">{tx("正在根据属性、熟练项和装备计算…")}</p>
            ) : combatPreview ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  <PreviewStat label={isZh ? '生命上限 HP' : 'Maximum HP'} value={combatPreview.maxHp} />
                  <PreviewStat label={tx("护甲等级 AC")} value={combatPreview.armorClass} />
                  <PreviewStat label={tx("先攻")} value={signed(combatPreview.initiative)} />
                  <PreviewStat label={tx("熟练加值")} value={signed(combatPreview.proficiencyBonus)} />
                  <PreviewStat label={tx("速度")} value={`${combatPreview.speed} ft`} />
                </div>
                {combatPreview.weaponAttacks.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {combatPreview.weaponAttacks.map((weapon) => (
                      <div key={weapon.equipmentId} className="border border-border bg-muted/20 p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <strong>{isZh ? weapon.name : weapon.nameEn || weapon.name}</strong>
                          {weapon.isEquipped && <Badge variant="secondary">{tx("已装备")}</Badge>}
                        </div>
                        <p className="mt-2 font-medium tabular-nums">
                          {tx("命中 d20")}{signed(weapon.attackBonus)} {tx("· 伤害")}{weapon.damageDice}{weapon.damageBonus === 0 ? '' : ` ${signed(weapon.damageBonus)}`} {weapon.damageType ? tx(DAMAGE_TYPE_ZH[weapon.damageType] ?? formatId(weapon.damageType)) : ''}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {tx(ABILITY_LABELS[weapon.ability])} · {weapon.proficient ? tx("拥有熟练") : tx("未熟练")}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">{tx("当前装备中没有可计算的武器。")}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{tx("完成规则选择后会在这里显示自动计算结果。")}</p>
            )}
          </Section>

          {/* ---- Skills ---- */}
          <Section title={tx("技能熟练")}>
            {chosenSkillProficiencies.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tx("未选择技能")}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenSkillProficiencies.map((skill) => (
                  <Badge key={skill} variant="outline" className="text-xs">
                    {ruleLabel(skill, labels, language)}
                  </Badge>
                ))}
              </div>
            )}
          </Section>

          <Section title={tx("语言")}>
            {chosenLanguages.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tx("无语言记录")}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenLanguages.map((languageId) => (
                  <Badge key={languageId} variant="outline" className="text-xs">
                    {ruleLabel(languageId, labels, language)}
                  </Badge>
                ))}
              </div>
            )}
          </Section>

          <Section title={tx("工具熟练")}>
            {chosenTools.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tx("无工具熟练")}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenTools.map((tool) => (
                  <Badge key={tool} variant="outline" className="text-xs">
                    {ruleLabel(tool, labels, language)}
                  </Badge>
                ))}
              </div>
            )}
          </Section>

          {chosenCompanions.length > 0 && (
            <Section title={tx("伙伴")}>
              <div className="flex flex-wrap gap-1.5">
                {chosenCompanions.map((companion) => (
                  <Badge
                    key={`${companion.choiceId}:${companion.id}`}
                    variant="outline"
                    className="text-xs"
                  >
                    {ruleName(companion) || formatId(companion.id)}
                  </Badge>
                ))}
              </div>
            </Section>
          )}

          <Section title={tx("专长")}>
            {chosenFeatIds.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tx("未选择专长")}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {chosenFeatIds.map((featId) => {
                  const feat = featMap.get(featId);
                  return (
                    <Badge key={featId} variant="outline" className="text-xs">
                      {ruleName(feat) || formatId(featId)}
                    </Badge>
                  );
                })}
              </div>
            )}
          </Section>

          {/* ---- Spells ---- */}
          <Section title={tx("法术")}>
            <p className="text-sm">
              {spellCount > 0 ? (
                <>{tx("已选择")}{spellCount} {tx("个法术")}</>
              ) : (
                <span className="text-muted-foreground">{tx("无法术")}</span>
              )}
            </p>
          </Section>

          {/* ---- Equipment ---- */}
          <Section title={tx("装备")}>
            <p className="text-sm">
              {store.inventory.length > 0 ? (
                <>
                  {store.inventory.length} {tx("件装备")}{store.inventory.some((i) => i.quantity > 1) && (
                    <span className="text-muted-foreground">
                      {' '}{tx("(共")}{' '}
                      {store.inventory.reduce((s, i) => s + i.quantity, 0)} {tx("件)")}</span>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground">{tx("无装备")}</span>
              )}
            </p>
          </Section>

          {/* ---- Currency ---- */}
          <Section title={tx("货币")}>
            <div className="flex gap-3 text-sm">
              <span>
                <span className="text-muted-foreground">{tx("金:")}</span>
                <span className="font-medium">{store.gold} gp</span>
              </span>
              <span>
                <span className="text-muted-foreground">{tx("银:")}</span>
                <span className="font-medium">{store.silver} sp</span>
              </span>
              <span>
                <span className="text-muted-foreground">{tx("铜:")}</span>
                <span className="font-medium">{store.copper} cp</span>
              </span>
            </div>
          </Section>
        </div>
      </ScrollArea>

      {/* Error message */}
      {error && (
        <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error === 'invalid-feats' ? invalidFeats.map(({ feat, check }) => `${ruleName(feat)}: ${check.reasons.map((reason) => featPrerequisiteMessage(reason, feat, language)).join('; ')}`).join('; ') : tx(error)}
        </div>
      )}

      {rulesLoadError && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <p>{tx("规则摘要加载失败：")}{tx("请重试；如果问题持续，请刷新页面。")}</p>
          <Button
            className="mt-3"
            size="sm"
            variant="outline"
            onClick={() => {
              setRulesLoadError(null);
              setFeatsLoaded(false);
              setReferencesLoaded(false);
              setRacialBonusResult(null);
              setRulesLoadAttempt((attempt) => attempt + 1);
            }}
          >
            {tx("重新加载")}</Button>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <Button onClick={store.prevStep} variant="outline" disabled={saving}>
            {tx("上一步")}</Button>
          {!editingId && <Button
            onClick={handleReset}
            variant="destructive"
            disabled={saving}
          >
            {tx("重新开始")}</Button>}
        </div>
        <Button
          onClick={handleSave}
          disabled={
            saving
            || !characterName.trim()
            || !featsLoaded
            || !referencesLoaded
            || Boolean(rulesLoadError)
          }
          className="sm:min-w-[120px]"
        >
          {saving ? tx("保存中...") : tx("保存角色")}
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

function PreviewStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="border border-border bg-muted/20 px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}
