import assert from 'node:assert/strict';
import { featureStepMessage } from '../src/lib/feature-step-locale.js';

for (const message of ['请先选择职业', '请完成全部职业特性选择']) {
  assert.equal(featureStepMessage(message, 'zh'), message);
  assert.ok(!/\p{Script=Han}/u.test(featureStepMessage(message, 'en')), message);
}
console.log('PASS localized feature validation');
