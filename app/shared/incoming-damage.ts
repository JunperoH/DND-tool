import {endSurgePlantAfterDamage} from './wild-surge-state.js';
import {surgePiercingActive} from './surge-piercing.js';
import {spendReaction} from './reaction.js';
import {bastionDice} from './bastion-law-state.js';
import {spendBastion} from './bastion-law.js';
import {hasPsychicDefenses} from './psychic-defenses.js';
import {activeUmbral} from './shadow-transform.js';
import {graveChoice} from './strength-grave-state.js';
import {resolveStrengthGrave} from './strength-grave.js';
import {stormDefense} from './heart-storm.js';
import { queueConcentrationCheck } from './concentration-checks.js';
import { z } from 'zod';
import { activeConditions, conditionImmunities } from './conditions.js';
import type { CharacterRecord } from './character-document.js';
import { DAMAGE_TYPES, type CombatState, type RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { classLevel, combatAbilityModifier, combatSaveBonus, hasCombatFeature, isRaging, wearsHeavyArmor } from './combat-character.js';
import type { EquipmentData } from '../src/engine/types.js';
import { druidLifeChange } from './druid-runtime.js';

export const damageInputShape = {
  bastion:bastionDice.optional(), strengthGrave:graveChoice.optional(),
  amount: z.number().int().min(1).max(100000), damageType: z.enum(DAMAGE_TYPES).exclude(['healing']).optional(),
  critical: z.boolean().default(false), resistant: z.boolean().default(false), vulnerable: z.boolean().default(false), immune: z.boolean().default(false),
  uncannyDodge: z.boolean().default(false), visibleAttacker: z.boolean().default(false),
  relentless: z.boolean().default(false), relentlessRoll: z.number().int().min(1).max(20).optional(),
  magicMissile: z.boolean().default(false),
  nonmagicalWeapon: z.boolean().default(false),
};
export const receiveDamageSchema = z.object({ ability: z.literal('receive-damage'), ...damageInputShape,
  evasion: z.enum(['passed', 'failed']).optional(), dexteritySaveForHalf: z.boolean().default(false),
  mitigation: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('slow-fall'), falling: z.literal(true) }),
    z.object({ kind: z.literal('deflect-missiles'), rangedWeaponHit: z.literal(true),
      roll: z.number().int().min(1).max(10).optional(), catchMissile: z.boolean().default(false) }),
  ]).optional(),
});
export type IncomingDamage = z.input<typeof receiveDamageSchema>;
export function hasEvasion(character: CharacterRecord) {
  return hasCombatFeature(character, 'monk', 7, 'monk-evasion') || hasCombatFeature(character, 'rogue', 7, 'rogue-evasion')
    || hasCombatFeature(character, 'ranger', 15, 'superior-hunters-defense-evasion', 'hunter--option--evasion');
}
export {spendReaction} from './reaction.js';

/** Damage reduction precedes resistance/vulnerability. HP, reaction and caught
 * missile are returned together so a failed command cannot spend only one. */
export function resolveIncomingDamage(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  input: IncomingDamage, requestId: string, die: (sides: number) => number, equipment?: (id: string) => EquipmentData | null) {
  const selection = receiveDamageSchema.parse(input);
  if(selection.magicMissile&&selection.damageType!=='force')throw new CharacterRuntimeError('Magic Missile damage must be identified as force');
  let runtime = current, amount = selection.amount;
  let name = '受伤结算', nameEn = 'Damage received', prefix = '', prefixEn = '';
  const roll = (sides: number, bonus: number, manual: number | undefined, label: string, labelEn: string, suffix: string) => {
    const raw = manual ?? die(sides);
    if (!Number.isInteger(raw) || raw < 1 || raw > sides) throw new CharacterRuntimeError('Invalid die result');
    const result: RollRecord = { id: `${requestId}:${suffix}`, name: label, nameEn: labelEn, at: new Date().toISOString(),
      kind: 'damage', purpose: suffix === 'reduction' ? 'reduction' : 'check', mode: 'normal', critical: false, manual: manual !== undefined,
      formula: `1d${sides} ${bonus >= 0 ? '+' : '-'} ${Math.abs(bonus)}`, total: raw + bonus,
      rows: [{ name: label, nameEn: labelEn, damageType: '', dice: [raw], bonus, total: raw + bonus }] };
    combat.history = [result, ...combat.history].slice(0, 20);
    return result.total;
  };
  if (selection.uncannyDodge && selection.mitigation) throw new CharacterRuntimeError('Choose only one reaction for this damage');
  if (selection.evasion && (selection.uncannyDodge || selection.mitigation)) throw new CharacterRuntimeError('Evasion applies to a Dexterity save for half damage, not an attack or fall');
  if (selection.mitigation) {
    const deflect = selection.mitigation.kind === 'deflect-missiles';
    if (!hasCombatFeature(character, 'monk', deflect ? 3 : 4, selection.mitigation.kind)) throw new CharacterRuntimeError('The character does not have this monk reaction');
    spendReaction(character, current, combat);
    name = deflect ? '拨挡飞弹' : '轻身坠'; nameEn = deflect ? 'Deflect Missiles' : 'Slow Fall';
    const reduction = selection.mitigation.kind === 'deflect-missiles'
      ? Math.max(0, roll(10, combatAbilityModifier(character, 'dex') + classLevel(character, 'monk'), selection.mitigation.roll, name, nameEn, 'reduction'))
      : 5 * classLevel(character, 'monk');
    amount = Math.max(0, amount - reduction);
    prefix = `使用反应，减伤 ${reduction}；`; prefixEn = `Reaction: reduce by ${reduction}; `;
    if (selection.mitigation.kind === 'deflect-missiles' && amount === 0 && selection.mitigation.catchMissile) {
      combat.classState.monk.missile = { id: requestId, weaponId: null, attackId: null, damageId: null, outcome: 'pending' };
      prefix += '已单手接住，可在同一反应中反射；'; prefixEn += 'Caught in one free hand; may return during this reaction; ';
    }
  }
  if (selection.evasion) {
    if (!selection.dexteritySaveForHalf || !hasEvasion(character)) throw new CharacterRuntimeError('Evasion requires its feature and a Dexterity save for half damage');
    amount = selection.evasion === 'passed' ? 0 : Math.floor(amount / 2);
    name = '反射闪避'; nameEn = 'Evasion';
    prefix = `敏捷豁免${selection.evasion === 'passed' ? '成功，无伤害' : '失败，伤害减半'}；`;
    prefixEn = `DEX save ${selection.evasion === 'passed' ? 'passed: no damage' : 'failed: half damage'}; `;
  }
  if (selection.uncannyDodge) {
    if (!selection.visibleAttacker || !hasCombatFeature(character, 'rogue', 5, 'uncanny-dodge')) throw new CharacterRuntimeError('Uncanny Dodge needs a visible attacker and the class feature');
    spendReaction(character, current, combat); amount = Math.floor(amount / 2);
    name = '直觉闪避'; nameEn = 'Uncanny Dodge';
    prefix = '使用反应，攻击伤害减半；'; prefixEn = 'Reaction: half attack damage; ';
  }
  if(selection.bastion){const reduced=spendBastion(combat,selection.bastion,'self',requestId,die);amount=Math.max(0,amount-reduced);prefix+=`律法壁垒减伤 ${reduced}；`;prefixEn+=`Bastion of Law reduces damage by ${reduced}; `;}
  const raging = isRaging(character, combat);
  const physicalResistance = raging && !wearsHeavyArmor(character, equipment) && ['bludgeoning', 'piercing', 'slashing'].includes(selection.damageType ?? '');
  const poisonImmunity = selection.damageType === 'poison' && conditionImmunities(character, combat).poison;
  // Resolve this hit against the body struck, including traits checked after overflow.
  const form = combat.classState.polymorph?.form ?? combat.classState.druid.shape?.form;
  const type = selection.damageType ?? '';
  const formImmunity = form?.immunities.includes(type);
  const formResistance = form?.resistances.includes(type) || (selection.nonmagicalWeapon && ['bludgeoning', 'piercing', 'slashing'].includes(type)
    && form?.resistances.includes('bludgeoning, piercing, and slashing from nonmagical weapons'));
  if ((selection.magicMissile&&(combat.classState.sorcerer.surge?.shield?.seconds??0)>0) || selection.immune || stormDefense(character,type)==='immune' || poisonImmunity || formImmunity) amount = 0;
  else {
    const emptyBodyResistance = combat.classState.monk.emptyBodyRounds > 0 && selection.damageType && selection.damageType !== 'force' && hasCombatFeature(character, 'monk', 18, 'empty-body');
    if (selection.resistant || (!!selection.damageType&&(combat.classState.sorcerer.surge?.resistance?.seconds??0)>0) || (selection.damageType==='psychic'&&hasPsychicDefenses(character)) || (activeUmbral(character,combat)&&selection.damageType&&selection.damageType!=='force'&&selection.damageType!=='radiant') || stormDefense(character,type)==='resistant' || (combat.classState.sorcerer.affinityResistance?.remainingSeconds && combat.classState.sorcerer.affinityResistance.type===selection.damageType) || physicalResistance || formResistance || emptyBodyResistance || (selection.damageType && activeConditions(character, combat).has('petrified')) || character.derived?.snapshot.resistances.includes(selection.damageType ?? '')) amount = Math.floor(amount / 2);
    if (selection.vulnerable || (type==='piercing'&&surgePiercingActive(combat)) || (!!selection.damageType&&combat.classState.sorcerer.surge?.plant?.active) || form?.vulnerabilities.includes(type)) amount *= 2;
  }
  if (poisonImmunity) { prefix += '免疫毒素伤害；'; prefixEn += 'Immune to poison damage; '; }
  if (amount > 0) runtime = applyCharacterRuntimeAction(runtime, { type: 'takeDamage', amount, critical: selection.critical });
  if (amount > 0 && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
  let extra = '', extraEn = '';
  const formDropped = !!current.wildShape && !runtime.wildShape;
  if (selection.relentless && raging && current.currentHp > 0 && (formDropped || runtime.currentHp === 0) && runtime.lifeStatus !== 'dead' && hasCombatFeature(character, 'barbarian', 11, 'relentless-rage')) {
    const dc = 10 + 5 * combat.classState.effects.relentlessUses;
    name = '坚韧狂暴'; nameEn = 'Relentless Rage';
    const total = roll(20, combatSaveBonus(character, 'con'), selection.relentlessRoll, name, nameEn, 'relentless');
    combat.classState.effects.relentlessUses += 1;
    if (total >= dc) runtime = { ...(formDropped ? structuredClone(current) : runtime), tempHp: runtime.tempHp, tempHpSource: runtime.tempHpSource, currentHp: 1, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0 };
    extra = `；体质豁免 ${total} / DC ${dc}，${total >= dc ? '保持 1 点生命及狂暴' : '失败'}`;
    extraEn = `; CON save ${total} / DC ${dc}: ${total >= dc ? 'remain at 1 HP and keep Rage' : 'failed'}`;
  }
  const grave=resolveStrengthGrave(character,current,runtime,combat,amount,selection.damageType,selection.critical,selection.strengthGrave,requestId,die);
  runtime=grave.runtime;extra+=grave.summary;extraEn+=grave.summaryEn;
  if(amount>0)endSurgePlantAfterDamage(combat,current,runtime);
  const life = druidLifeChange(current, runtime);
  if (amount > 0 && selection.damageType === 'cold' && form?.id === 'water-elemental' && runtime.wildShape && combat.classState.druid.shape) {
    combat.classState.druid.shape.freeze = { ends: combat.classState.ownTurn ? 2 : 1, seconds: 12 };
    extra += '；部分冻结，速度降低 20 尺，至自身下回合结束'; extraEn += '; partially frozen: speed reduced by 20 ft. until the end of your next turn';
  }
  const summary = `${prefix}${selection.amount} 点伤害 → 实际 ${amount} 点；${life.summary}${extra}`;
  const summaryEn = `${prefixEn}${selection.amount} damage → ${amount} applied; ${life.summaryEn}${extraEn}`;
  queueConcentrationCheck(character, combat, runtime, amount, requestId);
  return { runtime, name, nameEn, summary, summaryEn, amount };
}
