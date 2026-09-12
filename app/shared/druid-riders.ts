import { z } from 'zod';
import type { CombatState, RollRecord } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { naturalDamage } from './natural-dice.js';

export const druidRiderSelections = [
  z.object({ ability: z.literal('wild-shape-venom'), id: z.string().uuid(), outcome: z.enum(['passed', 'failed']),
    rolls: z.array(z.number().int().min(1).max(12)).max(8).optional(), resistant: z.boolean().default(false), vulnerable: z.boolean().default(false), immune: z.boolean().default(false) }),
  z.object({ ability: z.literal('wild-shape-venom-applied'), id: z.string().uuid(), reducedToZero: z.boolean().default(false) }),
  z.object({ ability: z.literal('close-wild-shape-venom'), id: z.string().uuid() }),
] as const;
const schema = z.discriminatedUnion('ability', druidRiderSelections);
type Selection = z.infer<typeof schema>;
export const isDruidRider = (input: { ability: string }): input is Selection => druidRiderSelections.some(schema => schema.shape.ability.value === input.ability);

export function resolveDruidRider(combat: CombatState, raw: Selection, requestId: string, die: (sides: number) => number) {
  const input = schema.parse(raw), rider = combat.classState.druid.venom.find(entry => entry.id === input.id);
  if (!rider) throw new CharacterRuntimeError('This venom record is no longer available');
  const name = `${rider.name} · 毒素`, nameEn = `${rider.nameEn} · Venom`;
  if (input.ability === 'close-wild-shape-venom') {
    combat.classState.druid.venom = combat.classState.druid.venom.filter(entry => entry.id !== input.id);
    return { name, nameEn, summary: `${rider.target}：毒素记录已关闭`, summaryEn: `${rider.target}: venom record closed` };
  }
  if (input.ability === 'wild-shape-venom-applied') {
    if (!rider.result || rider.applied || (input.reducedToZero && (!rider.zero || rider.result.damage === 0))) throw new CharacterRuntimeError('Resolve the venom damage before applying this result');
    rider.applied = true; rider.reducedToZero = input.reducedToZero;
    return { name, nameEn, summary: `${rider.target}：已落实 ${rider.result.damage} 点毒素伤害${input.reducedToZero ? '；毒伤降至 0：稳定，中毒 1 小时，期间麻痹' : ''}`,
      summaryEn: `${rider.target}: applied ${rider.result.damage} poison damage${input.reducedToZero ? '; reduced to 0: stable, poisoned for 1 hour and paralyzed while poisoned this way' : ''}` };
  }
  if (rider.result) throw new CharacterRuntimeError('This venom has already been resolved');
  const values = naturalDamage(rider.formula), prevented = input.outcome === 'passed' && !rider.half;
  const dice = prevented ? [] : input.rolls ?? Array.from({ length: values.count }, () => die(values.sides));
  if (input.rolls && prevented && input.rolls.length) throw new CharacterRuntimeError('A successful save prevents this venom; no damage dice are needed');
  if (!prevented && (dice.length !== values.count || dice.some(value => !Number.isInteger(value) || value < 1 || value > values.sides))) throw new CharacterRuntimeError('Enter the listed venom dice without doubling them for a critical');
  const rolled = dice.reduce((sum, value) => sum + value, 0);
  let damage = input.outcome === 'passed' ? Math.floor(rolled / 2) : rolled;
  if (input.immune) damage = 0; else { if (input.resistant) damage = Math.floor(damage / 2); if (input.vulnerable) damage *= 2; }
  rider.result = { rollId: requestId, outcome: input.outcome, rolled, damage };
  const record: RollRecord = { id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', formula: prevented ? '0' : rider.formula,
    total: rolled, manual: !!input.rolls, critical: false, mode: 'normal', rows: [{ name, nameEn, damageType: 'poison', dice, bonus: 0, total: rolled }] };
  combat.history = [record, ...combat.history].slice(0, 20);
  return { name, nameEn, summary: `${rider.target}：体质豁免 DC ${rider.dc} ${input.outcome === 'passed' ? '成功' : '失败'}；毒素 ${rolled} → 实际 ${damage}；等待落实`,
    summaryEn: `${rider.target}: CON save DC ${rider.dc} ${input.outcome}; poison ${rolled} → ${damage} applied damage; awaiting confirmation` };
}
