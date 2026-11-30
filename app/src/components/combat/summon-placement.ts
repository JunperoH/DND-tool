export type DevilDraft = {challenge: string; ruby: boolean; talisman: boolean};
export const emptyDevilPosition: DevilDraft = {challenge: '', ruby: false, talisman: false};
export const devilPlacement = (draft: DevilDraft, limit: number) => draft.ruby && draft.challenge !== '' &&
  Number(draft.challenge) <= limit + Number(draft.talisman) ? {
    challenge: Number(draft.challenge), rubyConfirmed: true as const, talisman: draft.talisman ? true as const : undefined,
  } : undefined;

export type WardDraft = {enabled: boolean; location: string; confirmed: boolean};
export const emptyDemonWard: WardDraft = {enabled: false, location: '', confirmed: false};
export const wardReady = (ward: WardDraft) => !ward.enabled || !!ward.location.trim() && ward.confirmed;
export const wardChoice = (ward: WardDraft) => ward.enabled ? {location: ward.location.trim(), freshHumanoidBlood: true as const} : undefined;
