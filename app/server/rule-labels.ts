import type { Database } from 'sql.js';
import type { RuleLabel } from '../src/lib/rule-labels.js';
import { queryAll } from './db.js';

// These identifiers describe categories or engine markers, so they have no
// equipment/feature row of their own. Keep their display names out of saves.
const TAG_LABELS: Array<[string, string, string]> = [
  ['light', 'Light Armor', '轻甲'],
  ['medium', 'Medium Armor', '中甲'],
  ['heavy', 'Heavy Armor', '重甲'],
  ['shields', 'Shields', '盾牌'],
  ['simple-weapons', 'Simple Weapons', '简易武器'],
  ['martial-weapons', 'Martial Weapons', '军用武器'],
  ['improvised-weapons', 'Improvised Weapons', '临时武器'],
  ['vehicles-land', 'Vehicles (Land)', '载具（陆上）'],
  ['vehicles-water', 'Vehicles (Water)', '载具（水上）'],
  ['darkvision', 'Darkvision', '黑暗视觉'],
  ['darkvision-120', 'Darkvision 120 ft.', '黑暗视觉 120 尺'],
  ['lesser-darkvision', 'Lesser Darkvision', '次等黑暗视觉'],
  ['superiordarkvision', 'Superior Darkvision', '卓越黑暗视觉'],
  ['blindsight', 'Blindsight', '盲视'],
  ['truesight', 'Truesight', '真实视觉'],
  ['fighting-style-feature', 'Fighting Style', '战斗风格'],
  ['initiative-advantage', 'Advantage on Initiative', '先攻检定具有优势'],
  ['spellcasting-feature', 'Spellcasting', '施法'],
  ['tiefling-subrace', 'Tiefling Subrace', '提夫林亚种'],
  ['weight-capacity-counts-as-larger', 'Count as Larger for Carrying Capacity', '承载能力视为更大体型'],
  ['weight-capacity-doubled', 'Doubled Carrying Capacity', '承载能力翻倍'],
  ['armor-ignore-strength-requirement', 'Ignore Armor Strength Requirement', '忽略护甲力量要求'],
  ['jack-of-all-trades-disable', 'Jack of All Trades Disabled', '不应用万事通'],
  ['multiclass-spellcasting-slots-half-up', 'Multiclass Caster Level: Half, Rounded Up', '兼职施法等级：减半并向上取整'],
  ['multiclass-spellcasting-slots-third', 'Multiclass Caster Level: One Third', '兼职施法等级：三分之一'],
  ['racial-trait-small', 'Small Size', '小型体型'],
  ['racial-trait-type-fey', 'Creature Type: Fey', '生物类型：精类'],
  ['racial-trait-type-humanoid-dwarf', 'Humanoid (Dwarf)', '类人生物（矮人）'],
  ['racial-trait-type-humanoid-elf', 'Humanoid (Elf)', '类人生物（精灵）'],
  ['racial-trait-type-humanoid-gnome', 'Humanoid (Gnome)', '类人生物（侏儒）'],
  ['racial-trait-type-humanoid-goblinoid', 'Humanoid (Goblinoid)', '类人生物（地精类）'],
  ['ritual-casting', 'Ritual Casting', '仪式施法'],
  ['id-wotc-ftod-feat-feature-gift-of-the-chromatic-dragon-chromatic-infusion', 'Chromatic Infusion', '色彩灌注'],
  ['id-wotc-ftod-feat-feature-gift-of-the-chromatic-dragon-reactive-resistance', 'Reactive Resistance', '反应抗性'],
  ['id-wotc-ftod-feat-feature-gift-of-the-gem-dragon-telekinetic-reprisal', 'Telekinetic Reprisal', '念力反击'],
  ['id-wotc-ftod-feat-feature-gift-of-the-metallic-dragon-draconic-healing', 'Draconic Healing', '巨龙治疗'],
  ['id-wotc-ftod-feat-feature-gift-of-the-metallic-dragon-protective-wings', 'Protective Wings', '守护之翼'],
  ['id-wotc-gotg-background-feature-giant-foundling-strike-of-the-giants', 'Strike of the Giants', '巨人打击'],
  ['id-wotc-gotg-background-feature-rune-carver-rune-shaper', 'Rune Shaper', '符文塑形者'],
  ['id-wotc-gotg-feat-rune-shaper', 'Rune Shaper', '符文塑形者'],
  ['id-wotc-gotg-feat-strike-of-the-giants', 'Strike of the Giants', '巨人打击'],
];

const TAG_ALIASES: Record<string, string> = {
  'light-armor': 'light', 'medium-armor': 'medium', 'heavy-armor': 'heavy',
  'superior-darkvision': 'superiordarkvision',
};

function queryLabels(db: Database, sql: string): RuleLabel[] {
  return queryAll(db, sql).map((row) => ({
    id: String(row.id), name_en: String(row.name_en),
    name_zh: row.name_zh == null ? null : String(row.name_zh),
  }));
}

/** Complete display catalogue for saved, canonical ability identifiers. */
export function getRuleLabels(db: Database): RuleLabel[] {
  const labels = new Map<string, RuleLabel>();
  const add = (id: string, name_en: string, name_zh: string | null) => {
    if (!labels.has(id)) labels.set(id, { id, name_en, name_zh });
  };
  for (const row of queryLabels(db, `
    SELECT id, name_en, name_zh FROM skills
    UNION ALL SELECT id, name_en, name_zh FROM languages
    UNION ALL SELECT id, name_en, name_zh FROM equipment
    UNION ALL SELECT id, name_en, name_zh FROM subraces
    UNION ALL SELECT id, name_en, name_zh FROM damage_types
    UNION ALL SELECT id, name_en, name_zh FROM conditions
  `)) add(row.id, row.name_en, row.name_zh);
  if (queryAll(db, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='monsters'").length) {
    for (const row of queryLabels(db, "SELECT id, name_en, name_zh FROM monsters WHERE source='scc2021'")) {
      add(row.id, row.name_en, row.name_zh);
    }
  }

  for (const [id, en, zh] of TAG_LABELS) add(id, en, zh);
  for (const [alias, id] of Object.entries(TAG_ALIASES)) {
    const label = labels.get(id)!;
    add(alias, label.name_en, label.name_zh);
  }

  // Race markers omit book prefixes and sometimes use a name (dark-elf)
  // instead of the database ID (drow). Both resolve to the same bilingual row.
  for (const race of queryLabels(db, `
    SELECT id, name_en, name_zh FROM races
    UNION ALL SELECT id, name_en, name_zh FROM subraces
  `)) {
    const aliases = [race.id, race.id.replace(/^[a-z]+\d{4}-/, ''),
      race.name_en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')];
    for (const alias of aliases) add(`race-${alias}`, `Race: ${race.name_en}`, race.name_zh ? `种族：${race.name_zh}` : null);
  }

  for (const damage of queryLabels(db, 'SELECT id, name_en, name_zh FROM damage_types')) {
    add(`damage-resistance-${damage.id}`, `Resistance: ${damage.name_en}`, damage.name_zh ? `抗性：${damage.name_zh}` : null);
    add(`damage-immunity-${damage.id}`, `Immunity: ${damage.name_en}`, damage.name_zh ? `免疫：${damage.name_zh}` : null);
  }

  for (const [id, en, zh] of [
    ['dao', 'Dao', '土巨灵'], ['djinni', 'Djinni', '风巨灵'],
    ['efreeti', 'Efreeti', '火巨灵'], ['marid', 'Marid', '水巨灵'],
  ]) {
    for (const [feature, titleEn, titleZh] of [
      ['elemental-gift', 'Elemental Gift', '元素馈赠'],
      ['expanded-spell-list', 'Expanded Spell List', '扩展法术列表'],
      ['genies-vessel-genies-wrath', "Genie's Wrath", '巨灵之怒'],
    ]) add(`id-wotc-tcoe-archetype-feature-the-genie-${feature}-${id}`, `${titleEn} (${en})`, `${titleZh}（${zh}）`);
  }
  return [...labels.values()];
}
