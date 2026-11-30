import { choiceOptionsForSelections, type ChoicePickIndex } from './choice-conditions.js';
import type { RuleChoiceData } from './types.js';

export const STRIXHAVEN_INITIATE = 'strixhaven-initiate';
export const STRIXHAVEN_MASCOT = 'strixhaven-mascot';
export const STRIXHAVEN_COLLEGE_CHOICE = 'choice--legacy--strixhaven-initiate--college';

const COLLEGES = ['lorehold', 'prismari', 'quandrix', 'silverquill', 'witherbloom'];

export function backgroundCollege(backgroundId: string): string | undefined {
  const college = COLLEGES.find(id => backgroundId === `scc2021-${id}-student`);
  return college ? `strixhaven-college-${college}` : undefined;
}

export function selectedCollege(choices: readonly RuleChoiceData[], picks: ChoicePickIndex): string | undefined {
  const group = choices.find(choice => choice.id === STRIXHAVEN_COLLEGE_CHOICE);
  const selected = picks[STRIXHAVEN_COLLEGE_CHOICE] ?? [];
  if (selected.length !== 1) return undefined;
  return group?.options?.find(option => option.option_type === 'college' && option.option_id === selected[0].id)?.option_id;
}

export function initiateSpells(choices: readonly RuleChoiceData[], picks: ChoicePickIndex) {
  const authorizedPicks = (choice: RuleChoiceData) => {
    const options = choiceOptionsForSelections(choice.options ?? [], choice.condition_json, picks) ?? [];
    const selected = picks[choice.id] ?? [];
    if (selected.length > choice.choose_count) return [];
    return options.filter(option => selected.some(pick => pick.id === option.option_id));
  };
  const casting = choices.find(choice => choice.id.endsWith('--initiate-ability'));
  const ability = casting ? authorizedPicks(casting)[0]?.option_id : undefined;
  if (!ability) return [];
  return choices.filter(choice => choice.choice_type === 'Spell')
    .flatMap(choice => authorizedPicks(choice).map(spell => ({ id: spell.option_id, spellcastingSource: ability })));
}
