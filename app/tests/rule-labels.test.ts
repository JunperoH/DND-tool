import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { ruleLabel } from '../src/lib/rule-labels.js';
import { getRuleLabels } from '../server/rule-labels.js';
import { normalizeRuleGrant } from '../src/engine/rule-interpreter.js';

const SQL = await initSqlJs();
const db = new SQL.Database(readFileSync(process.env.DND5E_DB_PATH ?? new URL('../../data/generated/dnd5e.db', import.meta.url)));
const labels = getRuleLabels(db);

try {
  for (const [id, zh, en] of [
    ['light', '轻甲', 'Light Armor'], ['medium', '中甲', 'Medium Armor'],
    ['heavy', '重甲', 'Heavy Armor'], ['shields', '盾牌', 'Shields'],
    ['simple-weapons', '简易武器', 'Simple Weapons'],
    ['martial-weapons', '军用武器', 'Martial Weapons'],
    ['race-human', '种族：人类', 'Race: Human'],
    ['darkvision', '黑暗视觉', 'Darkvision'],
    ['damage-immunity-fire', '免疫：火焰', 'Immunity: Fire'],
  ]) {
    assert.equal(ruleLabel(id, labels, 'zh-CN'), zh, `Chinese ability label: ${id}`);
    assert.equal(ruleLabel(id, labels, 'en'), en, `English ability label: ${id}`);
  }

  const grants = db.exec('SELECT DISTINCT granted_type, granted_id FROM feature_grants')[0];
  const missing = new Set<string>();
  for (const [type, id] of grants.values) {
    const grant = normalizeRuleGrant({ granted_type: String(type), granted_id: String(id) });
    if (!grant || !['armor_proficiency', 'weapon_proficiency', 'tool_proficiency', 'condition', 'vision', 'capability'].includes(grant.category)) continue;
    if (!/\p{Script=Han}/u.test(ruleLabel(grant.id, labels, 'zh'))) missing.add(grant.id);
    if (grant.id.startsWith('damage-resistance-')) {
      const damage = grant.id.slice('damage-resistance-'.length);
      if (!/\p{Script=Han}/u.test(ruleLabel(damage, labels, 'zh'))) missing.add(damage);
    }
  }
  assert.deepEqual([...missing].sort(), [], 'Built-in ability tags must have Chinese labels');
  assert.equal(ruleLabel('自定义导航工具', labels, 'zh'), '自定义导航工具');
  console.log('PASS bilingual ability labels and all built-in proficiency, sense, resistance and capability grants');
} finally {
  db.close();
}
