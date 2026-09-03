export const SPELL_SCHOOL_ZH: Record<string, string> = {
  abjuration: '防护系',
  conjuration: '咒法系',
  divination: '预言系',
  enchantment: '惑控系',
  evocation: '塑能系',
  illusion: '幻术系',
  necromancy: '死灵系',
  transmutation: '变化系',
};

export interface SpellSearchCandidate {
  id: string;
  name_en: string;
  name_zh: string | null;
  school_id: string | null;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

export function matchesSpellSearch(
  spell: SpellSearchCandidate,
  query: string,
): boolean {
  const tokens = query
    .trim()
    .split(/\s+/)
    .map(normalizeSearchText)
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = normalizeSearchText([
    spell.name_zh ?? '',
    spell.name_en,
    spell.id,
    spell.school_id ?? '',
    SPELL_SCHOOL_ZH[spell.school_id ?? ''] ?? '',
  ].join(' '));
  return tokens.every((token) => haystack.includes(token));
}
