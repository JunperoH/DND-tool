export const FAVORED_FOE = 'tcoe2020--ranger-favored-foe';
export const FAVORED_FOE_CHOICE = `choice--optional--${FAVORED_FOE}`;
export const FAVORED_FOE_RESOURCE = 'rule:ranger:favored-foe';
export const FAVORED_ENEMY_FEATURES = ['favored-enemy-1-type', 'favored-enemy-2-types', 'favored-enemy-3-enemies'];
type Choice = { choiceId: string; optionType: string; optionId: string; ownerType?: string; ownerId?: string; classId?: string; level?: number };
export function selectedFavoredFoe(choices: Choice[]) {
  const selected = choices.filter(choice => choice.choiceId === FAVORED_FOE_CHOICE);
  return selected.length === 1 && selected[0].ownerType === 'class_feature' && selected[0].ownerId === FAVORED_FOE
    && selected[0].optionType === 'class_feature' && selected[0].optionId === FAVORED_FOE && selected[0].classId === 'ranger' && selected[0].level === 1;
}

/** Saved Favored Enemy selections remain editable, but grant nothing while replaced. */
export function effectiveRangerChoices<T extends Choice>(choices: T[]): T[] {
  return selectedFavoredFoe(choices) ? choices.filter(choice => !FAVORED_ENEMY_FEATURES.includes(choice.ownerId ?? '') && !FAVORED_ENEMY_FEATURES.includes(choice.optionId)) : choices;
}
