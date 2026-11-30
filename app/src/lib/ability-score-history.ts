import { applyFeatBonuses, applyLevelChoiceBonuses, applyRacialBonuses } from '../engine/ability-scores.js'
import { ABILITY_KEYS, parseJson, type AbilityKey, type AbilityScores, type LevelChoice } from '../engine/types.js'
import { api, type CharacterRecord, type FeatSummary, type RaceSummary } from './api.js'
import { restoreCharacterDocument } from './character-document.js'
import { featAbilityIncreases } from './feat-prerequisites.js'
import { getDefaultRacialBonuses } from './racial.js'

type Advancement = { classId: string; level: number }
type AbilityScoreSource =
  | { kind: 'ancestry' }
  | ({ kind: 'asi' } & Advancement)
  | { kind: 'feat'; name: { zh: string; en: string }; advancement?: Advancement }
export type AbilityScoreChange = AbilityScoreSource & { amounts: AbilityScores }

export function readAbilityScoreHistory(character: CharacterRecord) {
  const draft = restoreCharacterDocument(character)
  const { baseAbilityScores, abilityScoresAreFinal } = draft
  const initial = !abilityScoresAreFinal && ABILITY_KEYS.every(key => Number.isInteger(baseAbilityScores[key]))
    ? baseAbilityScores : null
  return { draft, initial }
}

interface AbilityHistoryRules {
  race(id: string): Promise<RaceSummary | null>
  feat(id: string): Promise<FeatSummary | null>
}

const webHistoryRules: AbilityHistoryRules = {
  race: (id) => api.getRace(id, { allSources: true }),
  feat: (id) => api.getFeat(id, { allSources: true }),
}

export async function loadAbilityScoreHistory(character: CharacterRecord, build: ReturnType<typeof readAbilityScoreHistory>, rules = webHistoryRules) {
  const { draft, initial } = build
  const choices: LevelChoice[] = character.levelChoices.map(row => ({
    classId: row.class_id,
    level: row.level,
    type: row.choice_type,
    featId: row.feat_id ?? undefined,
    abilityIncreases: parseJson<LevelChoice['abilityIncreases']>(row.ability_scores_json, undefined),
  }))
  choices.sort((left, right) => left.level - right.level)

  const featChoices = new Map<string, Advancement>()
  for (const choice of choices) {
    if (choice.type === 'feat' && choice.featId && !featChoices.has(choice.featId)) {
      featChoices.set(choice.featId, { classId: choice.classId, level: choice.level })
    }
  }
  const featIds = new Set([
    ...featChoices.keys(),
    ...character.ruleChoices.filter(row => row.option_type === 'feat').map(row => row.option_id),
    ...character.features.flatMap(row => row.source_type === 'feat' && row.feature_id ? [row.feature_id] : []),
  ])
  const raceRequest = initial && character.race_id && draft.racialBonusMode !== 'tasha'
    ? rules.race(character.race_id).catch(() => null) : null
  const [race, feats] = await Promise.all([
    raceRequest,
    Promise.all([...featIds].map(async id => ({
      id,
      feat: await rules.feat(id).catch(() => null),
    }))),
  ])
  const missingRules = Boolean(raceRequest && !race) || feats.some(({ feat }) => !feat)
  const verified = Boolean(initial && !missingRules)
  const changes: AbilityScoreChange[] = []
  // A zero baseline preserves the recorded increases when the starting score is unknown.
  let scores = verified && initial ? initial : { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }
  function add(change: AbilityScoreSource, next: AbilityScores) {
    const amounts = { ...next }
    for (const key of ABILITY_KEYS) amounts[key] -= scores[key]
    if (Object.values(amounts).some(Boolean)) changes.push({ ...change, amounts })
    scores = next
  }

  const racialBonuses = initial && draft.racialBonusMode === 'tasha' ? draft.customRacialBonuses
    : race ? getDefaultRacialBonuses(race, character.subrace_id ?? undefined, draft.featureChoices) : []
  add({ kind: 'ancestry' }, applyRacialBonuses(scores, racialBonuses))
  const featChanges = feats.flatMap(({ id, feat }) => {
    const increases = feat ? featAbilityIncreases(feat) : {}
    for (const row of character.ruleChoices) {
      if (row.owner_type !== 'feat' || row.owner_id !== id || row.option_type !== 'ability_score') continue
      const key = row.option_id as AbilityKey
      if (ABILITY_KEYS.includes(key)) increases[key] = (increases[key] ?? 0) + 1
    }
    if (!Object.keys(increases).length) return []
    const savedName = character.features.find(row => row.feature_id === id)?.name
    const en = feat?.name_en || savedName || id
    return [{ source: { kind: 'feat' as const, name: { zh: feat?.name_zh || savedName || en, en },
      advancement: featChoices.get(id) }, increases }]
  })
  const steps = [
    ...choices.flatMap(choice => choice.type === 'asi'
      ? [{ source: { kind: 'asi' as const, classId: choice.classId, level: choice.level }, choice }] : []),
    ...featChanges,
  ].sort((left, right) => scoreChangeLevel(left.source) - scoreChangeLevel(right.source))
  for (const step of steps) {
    add(step.source, 'choice' in step ? applyLevelChoiceBonuses(scores, [step.choice])
      : applyFeatBonuses(scores, JSON.stringify(step.increases)))
  }
  return { changes, calculated: verified ? scores : null, missingRules, verified }
}

function scoreChangeLevel(change: AbilityScoreSource) {
  if (change.kind === 'asi') return change.level
  if (change.kind === 'feat') return change.advancement?.level ?? 0
  return 0
}
