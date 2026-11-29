import type { CharacterRecord } from '../shared/character-document.js';
import { equipmentSpellSaveDcBonus } from '../shared/equipment-spell-dc.js';
import { spellAbilityStatistics } from '../shared/spell-save-rules.js';
import { SAVE_ABILITIES } from '../shared/spell-save-state.js';
import { featureSourceGroup } from '../src/lib/character-search.js';
import { parseFeatureDescription } from '../src/lib/feature-description.js';
import { getSpecialCastingNotices } from '../src/lib/spell-presentation.js';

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

const blocks = (id: string, text: {zh: string; en: string}) => ({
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
      description_zh: text.zh, description_en: text.en, blocks: blocks(id, text)};
  });
}

export function desktopSpellbook(character: CharacterRecord) {
  const snapshot = character.derived?.snapshot;
  const equipmentBonus = equipmentSpellSaveDcBonus(character);
  const abilities = new Set([
    ...(snapshot?.spellcastingStats ?? []).map(entry => entry.ability),
    ...character.classes.map(entry => entry.spellcasting_ability),
    snapshot?.spellcastingAbility,
  ]);
  const pact = character.features.find(feature => feature.feature_id === 'pact-magic');
  return {
    count: character.spells.length,
    stats: [...abilities].flatMap(ability => {
      const key = SAVE_ABILITIES.find(entry => entry === ability);
      return key ? [{...spellAbilityStatistics(character, key, equipmentBonus), equipmentBonus}] : [];
    }),
    pact: blocks('pact-magic', featureText(pact,
      '契约魔法法术位使用当前契约环位，完成短休或长休后恢复。',
      'Pact Magic slots use your current pact level and recover after a short or long rest.')),
    notices: getSpecialCastingNotices(character.features, 'zh').map(notice => {
      const feature = character.features.find(record => record.feature_id === notice.id);
      return {
        ...notice,
        sourceLabels: feature?.source_type ? sourceLabels(character, feature.source_type) : undefined,
        blocks: blocks(notice.id, featureText(feature, notice.descriptionZh, notice.descriptionEn)),
      };
    }),
  };
}
