import assert from 'node:assert/strict';
import { resources } from '../src/i18n.js';
import { EARLY_STEP_RESOURCES, earlyStepText } from '../src/components/creation/early-step-locale.js';
import { WORKFLOW_COPY, workflowText } from '../src/lib/workflow-locale.js';
import { featureStepMessage } from '../src/lib/feature-step-locale.js';
import { spellEquipmentText } from '../src/components/creation/spell-equipment-locale.js';

function keys(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => typeof entry === 'object' && entry !== null
    ? keys(entry, `${prefix}${key}.`) : [`${prefix}${key}`]).sort();
}
assert.deepEqual(keys(resources.zh.translation), keys(resources.en.translation), 'global translation keys must match');
assert.deepEqual(keys(EARLY_STEP_RESOURCES.zh), keys(EARLY_STEP_RESOURCES.en));
for (const messages of [EARLY_STEP_RESOURCES.en, WORKFLOW_COPY]) {
  for (const [key, translated] of Object.entries(messages)) {
    assert.ok(translated.trim(), `Empty translation: ${key}`);
    assert.ok(!/\p{Script=Han}/u.test(translated), `Chinese in English UI translation: ${key}`);
  }
}
const examples: [string, (message: string, language: string) => string][] = [
  ['角色已在另一页面更新。请重新载入编辑页面，再应用本次修改。', workflowText],
  ['请先选择职业', featureStepMessage],
  ['请完成全部职业特性选择', featureStepMessage],
  ['请完成起始装备包的全部选择', spellEquipmentText],
  ['请按额度选满戏法与已知/准备法术', spellEquipmentText],
  ['不足27点', earlyStepText],
];
for (const [message, translate] of examples) {
  assert.equal(translate(message, 'zh'), message);
  assert.ok(!/\p{Script=Han}/u.test(translate(message, 'en')), message);
}
console.log('PASS locale key parity, complete English copy and stable validation translation');
