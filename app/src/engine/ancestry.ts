import { ABILITY_KEYS, parseJson, type AbilityBonus, type AbilityKey, type RuleChoiceData } from './types.js';
import { choiceOptionsForSelections, type ChoicePickIndex } from './choice-conditions.js';

export interface AncestryOverrideRow {
  ancestry_overrides_json?: string | null;
}

interface SubraceOverrides {
  replaceAbilityBonuses?: boolean;
  replaceTraits?: string[];
}

interface TraitRow extends AncestryOverrideRow {
  traits_json?: string | null;
}

export function subraceOverrides(subrace?: AncestryOverrideRow | null): SubraceOverrides {
  return parseJson<SubraceOverrides | null>(subrace?.ancestry_overrides_json, null) ?? {};
}

export function inheritedRaceTraitIds(race?: TraitRow | null, subrace?: TraitRow | null): string[] {
  const replaced = subraceOverrides(subrace).replaceTraits ?? [];
  return parseJson<string[]>(race?.traits_json, []).filter(id => !replaced.includes(id));
}

function selectedOptions(choices: readonly RuleChoiceData[], picks: ChoicePickIndex, optionType: string) {
  return choices.flatMap(choice => {
    const selected = picks[choice.id] ?? [];
    if (!selected.length || selected.length > choice.choose_count) return [];
    const options = choiceOptionsForSelections(choice.options ?? [], choice.condition_json, picks) ?? [];
    return options.filter(option => option.option_type === optionType
      && selected.some(pick => pick.id === option.option_id));
  });
}

export function ancestryAbilityBonus(metadataJson: string | null | undefined): number | undefined {
  const bonus = parseJson<{ ancestryBonus?: number } | null>(metadataJson, null)?.ancestryBonus;
  return bonus === 1 || bonus === 2 ? bonus : undefined;
}

export function selectedAncestryBonuses(choices: readonly RuleChoiceData[], picks: ChoicePickIndex): AbilityBonus[] {
  return selectedOptions(choices, picks, 'ability_score').flatMap(option => {
    const ability = option.option_id as AbilityKey;
    const bonus = ancestryAbilityBonus(option.metadata_json);
    return bonus && ABILITY_KEYS.includes(ability) ? [{ ability, bonus }] : [];
  });
}

export function selectedAncestrySize(race: { size: string; choices?: RuleChoiceData[] }, picks: ChoicePickIndex): string {
  const selected = selectedOptions(race.choices ?? [], picks, 'size')[0]?.option_id;
  return selected === 'small' ? 'Small' : selected === 'medium' ? 'Medium' : race.size;
}
