import { Router } from 'express';
import { getDnd5eDb, queryAll, queryOne } from '../db.js';
import { getRuleLabels } from '../rule-labels.js';
import { auditRuleDatabase } from '../rule-diagnostics.js';
import { getWildShapeForms } from '../wild-shape-catalog.js';
import { adventuringGearSubgroups } from '../../shared/rule-reference.js';
import type { RuleReferenceDetail, RuleReferenceIndexEntry } from '../../shared/rule-reference.js';
import { ruleDirectoryPath } from '../../src/lib/rule-reference-directory.js';
import { ruleReferencePresentation } from '../../src/lib/rule-reference-presentation.js';
import { RULE_SOURCE_LABELS, RULE_SOURCE_LABELS_EN } from '../../src/lib/source-labels.js';

const router = Router();

const references = {
  spell: { table: 'spells', source: 'rule.source', level: 'rule.level', detail: 'desc_zh AS description_zh, desc_en AS description_en, casting_time, range, components, material, duration, concentration, ritual, higher_level_zh, higher_level_en' },
  feature: { table: 'class_features', source: 'rule.source', level: 'rule.level', detail: 'description_zh, description_en' },
  feat: { table: 'feats', source: 'rule.source', level: 'NULL', detail: 'description_zh, description_en' },
  equipment: { table: 'equipment', source: 'rule.source', level: 'NULL', detail: 'description_zh, description_en, armor_class, damage_dice, damage_type_id, weight' },
  condition: { table: 'conditions', source: 'NULL', level: 'NULL', detail: 'description_zh, description_en' },
  basic: { table: 'basic_rules', source: 'rule.source', level: 'NULL', detail: 'description_zh, description_en, chapter, keywords' },
  monster: { table: 'monsters', source: 'rule.source', level: 'NULL', detail: 'NULL AS description_zh, NULL AS description_en, creature_type, size, cr, stat_block_json' },
} as const;

function tableExists(table: string) {
  return Boolean(queryOne(getDnd5eDb(), "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [table]));
}

router.get('/reference', (req, res) => {
  const sql = Object.entries(references).filter(([, fields]) => tableExists(fields.table)).map(([kind, fields]) => {
    const keywords = kind === 'basic' ? 'rule.keywords' : 'NULL';
    const cr = kind === 'monster' ? 'rule.cr' : 'NULL';
    const select = `SELECT '${kind}' AS kind, rule.id, rule.name_zh, rule.name_en, ${fields.source} AS source, ${fields.level} AS level, ${keywords} AS keywords, ${cr} AS cr`;
    const from = `FROM ${fields.table} AS rule`;
    if (kind === 'feature') return `
      ${select}, rule.class_id AS group_id, c.name_en AS group_name_en, c.name_zh AS group_name_zh,
        NULLIF(rule.subclass_id, '') AS subgroup_id, s.name_en AS subgroup_name_en, s.name_zh AS subgroup_name_zh
      ${from}
      LEFT JOIN classes c ON c.id = rule.class_id
      LEFT JOIN subclasses s ON s.id = rule.subclass_id AND s.class_id = rule.class_id
    `;
    if (kind === 'equipment') return `
      ${select}, rule.category AS group_id, NULL AS group_name_en, NULL AS group_name_zh,
        COALESCE(NULLIF(rule.subcategory, ''), NULLIF(rule.tool_category, ''), NULLIF(rule.vehicle_category, ''),
          CASE WHEN rule.category = 'adventuring-gear' THEN (
            SELECT category.id
            FROM equipment_categories category, json_each(category.equipment_json) member
            WHERE category.id IN (${adventuringGearSubgroups.map(id => `'${id}'`).join(', ')})
              AND member.value = rule.id
            ORDER BY category.id = 'standard-gear', category.id
            LIMIT 1
          ) END
        ) AS subgroup_id,
        NULL AS subgroup_name_en, NULL AS subgroup_name_zh
      ${from}
    `;
    const group = kind === 'monster' ? 'rule.creature_type' : kind === 'basic' ? 'rule.chapter' : 'NULL';
    return `${select}, ${group} AS group_id, NULL AS group_name_en, NULL AS group_name_zh,
      NULL AS subgroup_id, NULL AS subgroup_name_en, NULL AS subgroup_name_zh ${from}`;
  }).join(' UNION ALL ');
  const entries = queryAll(getDnd5eDb(), sql);
  res.json(req.query.directory === '1' ? entries.map(entry => {
    const source = typeof entry.source === 'string' ? entry.source : '';
    return {
      ...entry, directory: ruleDirectoryPath(entry as unknown as RuleReferenceIndexEntry),
      sourceNameZh: RULE_SOURCE_LABELS[source],
      sourceNameEn: RULE_SOURCE_LABELS_EN[source],
    };
  }) : entries);
});

router.get('/reference/:kind/:id', (req, res) => {
  const { kind, id } = req.params;
  const entry = Object.entries(references).find(([key]) => key === kind);
  if (!entry || !tableExists(entry[1].table)) { res.sendStatus(404); return; }
  const [, fields] = entry;
  const localizedMonster = kind === 'monster' && queryOne(getDnd5eDb(),
    "SELECT 1 FROM pragma_table_info('monsters') WHERE name='stat_block_zh_json'") ? ', stat_block_zh_json' : '';
  const magic = kind === 'equipment' && tableExists('magic_item_rules')
    ? ', (SELECT rarity FROM magic_item_rules WHERE equipment_id=rule.id) AS rarity,'
      + ' (SELECT attunement FROM magic_item_rules WHERE equipment_id=rule.id) AS attunement,'
      + ' (SELECT max_charges FROM magic_item_rules WHERE equipment_id=rule.id) AS max_charges,'
      + ' (SELECT recharge FROM magic_item_rules WHERE equipment_id=rule.id) AS recharge'
    : '';
  const detail = queryOne(getDnd5eDb(), `
    SELECT ? AS kind, id, name_zh, name_en, ${fields.source} AS source, ${fields.level} AS level, ${fields.detail}${magic}${localizedMonster}
    FROM ${fields.table} AS rule WHERE id = ?
  `, [kind, id]);
  if (!detail) { res.sendStatus(404); return; }
  if (req.query.presentation !== '1') { res.json(detail); return; }
  const rule = detail as unknown as RuleReferenceDetail;
  res.json({ ...rule, presentation: {
    zh: ruleReferencePresentation(rule, 'zh'),
    en: ruleReferencePresentation(rule, 'en'),
  } });
});

router.get('/wild-shape-forms', (_req, res) => {
  res.json(getWildShapeForms(getDnd5eDb()));
});

router.get('/labels', (_req, res) => {
  res.json(getRuleLabels(getDnd5eDb()));
});

// GET /api/rules/diagnostics — full PHB rule relation coverage report.
router.get('/diagnostics', (_req, res) => {
  const audit = auditRuleDatabase(getDnd5eDb());
  res.status(audit.ready ? 200 : 422).json(audit);
});

export default router;
