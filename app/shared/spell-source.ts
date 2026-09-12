import {isClockworkSpell,CLOCKWORK_MAGIC} from './clockwork-spells.js';
import {isPsionicSpell,PSIONIC_SPELLS} from './psionic-spells.js';
import {EYES_OF_THE_DARK,hasShadowDarkness} from './shadow-magic.js';
import { activeArtificerCantrips } from './artificer-cantrips.js';
import { DIVINE_MAGIC, divineAffinityOwner, ownsSorcererOriginFeature } from './sorcerer-origin.js';
import { artificerAlwaysPrepared, artificerPreparedList } from './artificer-preparation.js';
import type { CharacterRecord } from './character-document.js';
import { classLevel, hasCombatFeature } from './combat-character.js';
export const BATTLE_MAGIC = 'valor--battle-magic--lvl14';
export const WAR_MAGIC = 'eldritch-knight--war-magic--lvl7';
export const IMPROVED_WAR_MAGIC = 'eldritch-knight--improved-war-magic--lvl18';
export function isDivineMagicGrant(character: CharacterRecord, spellId: string) {
  const known = character.spells.find(spell => spell.spell_id === spellId);
  return !!known && divineAffinityOwner(known.grant_owner_id ?? '')
    && ownsSorcererOriginFeature(character, 'divine-soul', 1, DIVINE_MAGIC)
    && hasCombatFeature(character, 'sorcerer', 1, known.grant_owner_id!);
}
export function isUnpreparedSpell(spell: Pick<CharacterRecord['spells'][number], 'level' | 'is_prepared' | 'is_always_prepared' | 'spellcasting_source'>, source = spell.spellcasting_source) {
  return (spell.level ?? 0) > 0 && spell.is_prepared === 0 && !spell.is_always_prepared
    && ['cleric', 'druid', 'paladin', 'wizard', 'artificer'].includes((source ?? '').toLowerCase());
}
export function isMagicalSecret(character: CharacterRecord, spellId: string) {
  return character.ruleChoices.some((choice) => choice.option_type === 'spell' && choice.option_id === spellId &&
    (choice.owner_id === 'additional-magical-secrets' ? hasCombatFeature(character, 'bard', 6, choice.owner_id) :
      /^magical-secrets-[123]$/.test(choice.owner_id ?? '') && hasCombatFeature(character, 'bard', Number(choice.owner_id?.slice(-1)) === 1 ? 10 : Number(choice.owner_id?.slice(-1)) === 2 ? 14 : 18, choice.owner_id!)));
}
export function castingSources(character: CharacterRecord, known: CharacterRecord['spells'][number], listed = known.listed_classes ?? []) {
  if(known.grant_owner_id===EYES_OF_THE_DARK && (known.spell_id!=='darkness'||!hasShadowDarkness(character)))return [];
  if(known.grant_owner_id===PSIONIC_SPELLS&&!isPsionicSpell(character,known.spell_id))return [];
  if(known.grant_owner_id===CLOCKWORK_MAGIC&&!isClockworkSpell(character,known.spell_id))return [];
  const divineMagic = ownsSorcererOriginFeature(character, 'divine-soul', 1, DIVINE_MAGIC);
  if (divineAffinityOwner(known.grant_owner_id ?? '') && (!divineMagic || !hasCombatFeature(character, 'sorcerer', 1, known.grant_owner_id!))) return [];
  const cantrips = activeArtificerCantrips(character);
  const cantripAllowed = known.level !== 0 || cantrips.includes(known.spell_id);
  const arti = classLevel(character, 'artificer') > 0 && (cantrips.includes(known.spell_id) || artificerAlwaysPrepared(character).includes(known.spell_id) || artificerPreparedList(character).includes(known.spell_id));
  const includeArtificer = (sources: string[]) => [...new Set([...(isClockworkSpell(character,known.spell_id)||isPsionicSpell(character,known.spell_id)||(known.spell_id==='darkness'&&hasShadowDarkness(character))?['sorcerer']:[]),...sources.filter(source => source !== 'artificer' || cantripAllowed), ...(arti && cantripAllowed ? ['artificer'] : [])])];
  if (isMagicalSecret(character, known.spell_id)) return includeArtificer(['bard']);
  const stored = known.spellcasting_source?.trim().toLowerCase();
  if (stored === 'sorcerer' && listed.includes('cleric') && !listed.includes('sorcerer') && !divineMagic) return includeArtificer([]);
  if (stored) return includeArtificer(classLevel(character, stored) > 0 ? [stored] : []);
  if (known.casting_origin === 'feature') return includeArtificer([]);
  const classes = character.classes.length ? character.classes : [{ class_id: character.class_id ?? '', subclass_id: character.subclass_id }];
  return includeArtificer([...new Set(classes.filter((entry) => listed.includes(entry.class_id) ||
    (entry.class_id === 'sorcerer' && divineMagic && listed.includes('cleric')) ||
    (['eldritch-knight', 'arcane-trickster'].includes(entry.subclass_id ?? '') && listed.includes('wizard'))).map((entry) => entry.class_id))]);
}
export function spellWeaponFeature(character: CharacterRecord, spellLevel: number, bardSpell: boolean) {
  if (bardSpell && hasCombatFeature(character, 'bard', 14, BATTLE_MAGIC)) return BATTLE_MAGIC;
  if (hasCombatFeature(character, 'fighter', 18, IMPROVED_WAR_MAGIC)) return IMPROVED_WAR_MAGIC;
  if (spellLevel === 0 && hasCombatFeature(character, 'fighter', 7, WAR_MAGIC)) return WAR_MAGIC;
  return null;
}

export function unavailableArtificerCantrip(character: CharacterRecord, spell: CharacterRecord['spells'][number]) {
  return spell.level === 0 && !castingSources(character, spell).length
    && (spell.spellcasting_source?.trim().toLowerCase() === 'artificer'
      || (!spell.spellcasting_source && spell.casting_origin !== 'feature' && classLevel(character, 'artificer') > 0));
}
