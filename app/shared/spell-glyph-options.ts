import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import type { SpellData } from '../src/engine/types.js';
import { castingSources, isUnpreparedSpell } from './spell-source.js';
import { isArtificerPrepared } from './artificer-preparation.js';
import { isWizardPrepared } from './wizard-spells.js';
import { spellSavingThrow } from './spell-save-rules.js';
import { twinEligibility } from './spell-twin-choice.js';
import type { z } from 'zod';
import type { glyphTargeting } from './spell-glyph-state.js';
import { spellGlyphPlacementKind } from './spell-glyph-placement.js';

export type GlyphSpellRules = {spell: (id: string) => SpellData | null; spellClasses?: (id: string) => string[]};
type SpellEntry = CharacterRecord['spells'][number];
const inscribedObjects = new Set(['glyph-of-warding', 'symbol', 'arcane-lock', 'knock', 'identify', 'continual-flame', 'distort-value',
  'catapult', 'heat-metal', 'magic-weapon', 'elemental-weapon', 'flame-arrows', 'illusory-script', 'magic-mouth', 'instant-summons',
  'animate-dead', 'animate-objects', 'create-undead', 'create-homunculus', 'tiny-servant', 'gate',
  'find-familiar', 'find-steed', 'find-greater-steed', 'planar-ally',
  'conjure-animals', 'conjure-celestial', 'conjure-fey', 'conjure-minor-elementals', 'conjure-woodland-beings',
  'summon-aberration', 'summon-beast', 'summon-celestial', 'summon-construct', 'summon-draconic-spirit',
  'summon-elemental', 'summon-fey', 'summon-fiend', 'summon-shadowspawn', 'summon-undead']);

/** Positional and creature-specific requirements are confirmed at the table. */
export function glyphSpellTargetings(spell: Pick<SpellEntry, 'spell_id' | 'level' | 'casting_time' | 'range' | 'desc_en' | 'dc_json'>): z.infer<typeof glyphTargeting>[] {
  if (!spell.level || inscribedObjects.has(spell.spell_id) || /^1 reaction\b/i.test(spell.casting_time ?? '')) return [];
  if (spellGlyphPlacementKind(spell.spell_id)) return ['placement'];
  const range = (spell.range ?? '').trim();
  const description = spell.desc_en ?? '';
  if (/^self$/i.test(range) || spellSavingThrow(spell)?.selfOnly) return [];
  const area = /\b(?:\d+[- ](?:foot|feet|mile|miles)[- ](?:radius|wide|long|high|cone|sphere|cylinder|cube|square|line|hemisphere)|(?:sphere|cylinder|cube|hemisphere) (?:centered|centred)|area of effect)\b/i.test(`${range} ${description}`);
  if (/^self\b/i.test(range)) return area ? ['area'] : [];
  if (!twinEligibility(spell, spell.level, 1)) return ['creature'];
  return area ? ['area'] : ['creature'];
}

export function preparedGlyphSources(character: CharacterRecord, combat: CombatState, known: SpellEntry, rules?: GlyphSpellRules) {
  return castingSources(character, known, rules?.spellClasses?.(known.spell_id) ?? known.listed_classes).filter(source =>
    source === 'wizard' ? isWizardPrepared(character, known.spell_id, source, combat, rules)
      : source === 'artificer' ? isArtificerPrepared(character, known.spell_id, combat, rules)
      : !isUnpreparedSpell(known, source));
}

export function glyphPreparedOptions(character: CharacterRecord, combat: CombatState, rules?: GlyphSpellRules) {
  return character.spells.flatMap(known => {
    const targeting = glyphSpellTargetings(known);
    if (!targeting.length) return [];
    const sources = preparedGlyphSources(character, combat, known, rules);
    return sources.length ? [{spellId: known.spell_id, name: known.name_zh ?? known.name_en ?? known.spell_id,
      nameEn: known.name_en ?? known.spell_id, level: known.level ?? 0, targeting, sources, placementKind: spellGlyphPlacementKind(known.spell_id)}] : [];
  });
}
