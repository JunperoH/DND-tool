import { parseJson } from './types.js';

export type ChoicePickIndex = Readonly<Record<string, readonly { id: string }[]>>;

interface ChoiceCondition {
  requiresChoice?: { choiceId: string; optionId: string };
  distinctFromChoice?: string;
}

export function choiceOptionsForSelections<T extends { option_id: string }>(
  options: readonly T[], conditionJson: string | null | undefined, picks: ChoicePickIndex,
): T[] | null {
  const condition = parseJson<ChoiceCondition | null>(conditionJson, null);
  const required = condition?.requiresChoice;
  if (required && !picks[required.choiceId]?.some(pick => pick.id === required.optionId)) return null;
  const distinct = condition?.distinctFromChoice;
  const excluded = distinct ? picks[distinct]?.map(pick => pick.id) ?? [] : [];
  return options.filter(option => !excluded.includes(option.option_id));
}
