import type { CharacterRecord } from './character-document.js';
import type { CombatState, DicePart, DicePreset } from './combat.js';
import { classLevel, hasCombatFeature } from './combat-character.js';
import { CharacterRuntimeError } from './character-runtime.js';

export const DIVINE_STRIKE = 'divine-strike';
type StrikeType = NonNullable<NonNullable<DicePreset['weaponOptions']>['divineStrike']>['damageType'];
export const divineStrikeDomains: ReadonlyArray<{ featureId: string; name: string; nameEn: string; types: readonly StrikeType[] }> = [
  { featureId: DIVINE_STRIKE, name: '生命', nameEn: 'Life', types: ['radiant'] },
  { featureId: 'death--divine-strike--lvl8', name: '死亡', nameEn: 'Death', types: ['necrotic'] },
  { featureId: 'nature--divine-strike--lvl8', name: '自然', nameEn: 'Nature', types: ['cold', 'fire', 'lightning'] },
  { featureId: 'tempest--divine-strike--lvl8', name: '风暴', nameEn: 'Tempest', types: ['thunder'] },
  { featureId: 'trickery--divine-strike--lvl8', name: '诡术', nameEn: 'Trickery', types: ['poison'] },
  { featureId: 'war--divine-strike--lvl8', name: '战争', nameEn: 'War', types: ['weapon'] },
  { featureId: 'forge--divine-strike--lvl8', name: '锻造', nameEn: 'Forge', types: ['fire'] },
  { featureId: 'order--divine-strike--lvl8', name: '秩序', nameEn: 'Order', types: ['psychic'] },
  { featureId: 'twilight--divine-strike--lvl8', name: '暮光', nameEn: 'Twilight', types: ['radiant'] },
];
export const isDivineStrikeFeature = (id: string) => divineStrikeDomains.some((domain) => domain.featureId === id);
export const availableDivineStrikes = (character: CharacterRecord) => divineStrikeDomains.filter((domain) => hasCombatFeature(character, 'cleric', 8, domain.featureId));
export const divineStrikeDice = (character: CharacterRecord) => classLevel(character, 'cleric') >= 14 ? 2 : 1;
export const divineStrikeReady = (combat: CombatState) => combat.classState.ownTurn && !combat.classState.usedThisTurn.includes(DIVINE_STRIKE);

/** This is a weapon-attack modifier, including 2014 unarmed strikes. It has
 * no separate action or resource cost; every weapon route shares one turn flag. */
export function divineStrikePart(character: CharacterRecord, options: NonNullable<DicePreset['weaponOptions']>, weaponType: DicePart['damageType']): DicePart[] {
  const selection = options.divineStrike;
  if (!selection) return [];
  const domain = availableDivineStrikes(character).find((entry) => entry.featureId === selection.featureId);
  if (!domain || !domain.types.includes(selection.damageType)) throw new CharacterRuntimeError('Divine Strike requires cleric level 8, its feature and the domain damage type');
  return [{ id: 'class:divine-strike', name: `神圣打击（${domain.name}）`, nameEn: `Divine Strike (${domain.nameEn})`,
    count: divineStrikeDice(character), die: 8, bonus: 0, ability: 'none', damageType: selection.damageType === 'weapon' ? weaponType : selection.damageType,
    critical: true, optional: false, enabled: true, condition: '' }];
}

export function validateDivineStrike(combat: CombatState, hit: boolean, creature: boolean) {
  if (!hit || !creature) throw new CharacterRuntimeError('Confirm this weapon attack hit a creature before adding Divine Strike');
  if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Divine Strike is available only on your own turn');
  if (!divineStrikeReady(combat)) throw new CharacterRuntimeError('Divine Strike was already used on this turn');
}
