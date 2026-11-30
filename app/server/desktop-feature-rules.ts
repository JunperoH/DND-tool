import type { CharacterRecord } from '../shared/character-document.js';
import type { ComputedCharacterSnapshot } from '../shared/computed-character.js';
import { artificerAlwaysPrepared, isArtificerPrepared } from '../shared/artificer-preparation.js';
import { classLevel, parseCombatJson } from '../shared/combat-character.js';
import { readCombatState } from '../shared/combat.js';
import { profileSpellcastingStatistics } from '../shared/spell-save-rules.js';
import { castingSources, unavailableArtificerCantrip } from '../shared/spell-source.js';
import { isSignatureSpell, isWizardPrepared, wizardBookSpell, wizardCastOptions } from '../shared/wizard-spells.js';
import { featureSourceGroup } from '../src/lib/character-search.js';
import { combatSlotAvailability, combatSlotLabel, combatSlots, combatSpellMethods } from '../src/lib/combat-costs.js';
import { parseFeatureDescription } from '../src/lib/feature-description.js';
import { getSpecialCastingNotices, getSpellCastingMethods, localizeSpellCastingTime, localizeSpellComponents,
  localizeSpellDuration, localizeSpellRange } from '../src/lib/spell-presentation.js';

type Feature = CharacterRecord['features'][number];
const formatId = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());

function sourceLabels(character: CharacterRecord, source = '') {
  const group = featureSourceGroup(source);
  const [, id] = source.split(':');
  if (!source) return {zh: '规则', en: 'Rules'};
  if (group === 'feat') return {zh: '专长', en: 'Feat'};
  if (group === 'background') return {zh: '背景', en: 'Background'};
  if (group !== 'class' && group !== 'subclass') return {zh: formatId(source), en: formatId(source)};
  const cls = character.classes.find(entry => group === 'class' ? entry.class_id === id : entry.subclass_id === id);
  const zh = group === 'class' ? '职业' : '子职业';
  const en = group === 'class' ? 'Class' : 'Subclass';
  if (!id) return {zh, en};
  const nameZh = group === 'class' ? cls?.class_name_zh : cls?.subclass_name_zh;
  const nameEn = group === 'class' ? cls?.class_name_en : cls?.subclass_name_en;
  return {zh: `${zh} · ${nameZh || nameEn || formatId(id)}`, en: `${en} · ${nameEn || nameZh || formatId(id)}`};
}

function featureText(feature?: Feature, zh = '', en = '') {
  return {
    zh: feature?.description_zh || feature?.description || zh || feature?.description_en || '',
    en: feature?.description_en || feature?.description || en || feature?.description_zh || '',
  };
}

export const featureRuleBlocks = (id: string, text: {zh: string; en: string}) => ({
  zh: parseFeatureDescription(text.zh, id, 'zh'),
  en: parseFeatureDescription(text.en, id, 'en'),
});

export function desktopFeatureRules(character: CharacterRecord) {
  return character.features.map((feature, index) => {
    const id = feature.feature_id ?? '';
    const source = feature.source_type ?? '';
    const text = featureText(feature);
    return {...feature, id: feature.id ?? `${id}-${index}`,
      group: featureSourceGroup(source), sourceLabels: sourceLabels(character, source),
      description_zh: text.zh, description_en: text.en, blocks: featureRuleBlocks(id, text)};
  });
}

export function desktopSpellbook(character: CharacterRecord) {
  const combat = readCombatState(character.combat_state_json);
  const snapshot = character.derived?.snapshot ?? parseCombatJson<Partial<ComputedCharacterSnapshot>>(character.computed_snapshot_json, {});
  const castingPools = {
    regularSlots: parseCombatJson<number[]>(character.spell_slots_total_json, snapshot.spellSlots ?? []),
    regularSlotsUsed: parseCombatJson<number[]>(character.spell_slots_used_json, []),
    pactSlotsTotal: snapshot.pactSlots ?? 0, pactSlotsUsed: character.pact_slots_used,
    pactLevel: snapshot.pactLevel ?? 0,
    canRitualCast: ['artificer', 'bard', 'cleric', 'druid', 'wizard'].some(id => classLevel(character, id) > 0) ||
      character.features.some(row => /ritual-caster|book-of-ancient-secrets/i.test(row.feature_id ?? '')),
  };
  const alwaysPrepared = artificerAlwaysPrepared(character);
  const pact = character.features.find(feature => feature.feature_id === 'pact-magic');
  return {
    count: character.spells.length,
    resources: combatSlots(character, 0, combat),
    entries: character.spells.map(spell => {
      const level = spell.level ?? 0;
      const sources = castingSources(character, spell);
      const featureCasting = spell.casting_origin === 'feature' && !spell.spellcasting_source;
      const fields = (locale: 'zh' | 'en') => ({
        castingTime: localizeSpellCastingTime(spell.casting_time, locale),
        range: localizeSpellRange(spell.range, locale),
        duration: localizeSpellDuration(spell.duration, locale),
        components: localizeSpellComponents(spell.components, locale),
      });
      const methods = getSpellCastingMethods({ ...castingPools, spellLevel: level,
        ritual: spell.ritual === 1, featureCasting, allowSpellSlots: !featureCasting });
      const regular = methods.some(method => method.kind === 'regular');
      const specialMethods = level > 0 ? combatSpellMethods(character, spell.spell_id, level)
        .filter(slot => slot.psionicSorcery || slot.shadowDarkness || slot.created && regular)
        .map(slot => [true, false].map(zh => `${combatSlotLabel(slot, zh)} ${combatSlotAvailability(slot, zh)}`)) : [];
      return {
        id: `spell:${spell.spell_id}`, spellId: spell.spell_id, spell,
        name: spell.name_zh || spell.name_en || formatId(spell.spell_id),
        nameEn: spell.name_en || spell.name_zh || formatId(spell.spell_id),
        unavailable: unavailableArtificerCantrip(character, spell),
        book: { zh: fields('zh'), en: fields('en'), methods, specialMethods,
          wizardMethods: wizardCastOptions(character, spell.spell_id).map(option => option.mode) },
        prepared: Boolean(spell.is_always_prepared || level > 0 && (
          sources.includes('wizard') && isWizardPrepared(character, spell.spell_id) ||
          sources.includes('artificer') && isArtificerPrepared(character, spell.spell_id) ||
          (!sources.length || sources.some(source => source !== 'wizard' && source !== 'artificer')) && spell.is_prepared
        )),
        prepSources: level > 0 ? [
          ...(sources.includes('wizard') && !spell.is_always_prepared && !isSignatureSpell(character, spell.spell_id) &&
            wizardBookSpell(character, spell.spell_id) ? ['wizard'] : []),
          ...(sources.includes('artificer') && !alwaysPrepared.includes(spell.spell_id) ? ['artificer'] : []),
        ] : [],
      };
    }),
    stats: profileSpellcastingStatistics(character, snapshot),
    pact: featureRuleBlocks('pact-magic', featureText(pact,
      '契约魔法法术位使用当前契约环位，完成短休或长休后恢复。',
      'Pact Magic slots use your current pact level and recover after a short or long rest.')),
    notices: getSpecialCastingNotices(character.features, 'zh').map(notice => {
      const feature = character.features.find(record => record.feature_id === notice.id);
      return {
        ...notice,
        sourceLabels: feature?.source_type ? sourceLabels(character, feature.source_type) : undefined,
        blocks: featureRuleBlocks(notice.id, featureText(feature, notice.descriptionZh, notice.descriptionEn)),
      };
    }),
  };
}
