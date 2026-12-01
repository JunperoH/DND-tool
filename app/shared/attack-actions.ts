import {consumeHasteAction} from './haste.js';
import {hasteLethargy} from './haste-state.js';
import {availableSurgeActions,isSurgeAttack,consumeSurgeAction} from './surge-actions.js';
import {endSurgeInvisibility} from './wild-surge-state.js';
import {creatureSizes,effectiveCreatureSize,maneuverSizeAllowed} from './creature-size.js';
import {attackNatural} from './attack-d20.js';
import { armorWeaponById } from './armor-model.js';
import { bindFormWeaponAttack } from './druid-weapon.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import type { CharacterRuntimeState } from './character-runtime.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError } from './character-runtime.js';
import { CLERIC_BATTLE_FEATURES } from './cleric-battle.js';
import { classLevel, hasCombatFeature } from './combat-character.js';
import { newAttackStrike } from './attack-state.js';
import { planWeaponRoll, resolveWeaponRoll, weaponRollSelectionSchema } from './weapon-combat.js';
import { UNARMED_STRIKE, unarmedStrike } from './martial-arts.js';
import { BLADE_FLOURISH } from './bard-weapons.js';
import { BATTLE_MAGIC, WAR_MAGIC, IMPROVED_WAR_MAGIC, spellWeaponFeature } from './spell-source.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { activeConditions } from './conditions.js';

export const BLADESINGER_EXTRA = 'bladesinging--extra-attack--lvl6';
export const THIRSTING_BLADE = 'eldritch-invocation-thirsting-blade';
export const extraAttackFeatures = [
  ['barbarian', 5, 'barbarian-extra-attack'], ['monk', 5, 'monk-extra-attack'], ['paladin', 5, 'paladin-extra-attack'], ['ranger', 5, 'ranger-extra-attack'],
  ['bard', 6, 'valor--extra-attack--lvl6'], ['bard', 6, 'swords--extra-attack--lvl6'], ['artificer', 5, 'armorer--extra-attack--lvl5'],
  ['artificer', 5, 'battle-smith--extra-attack--lvl5'], ['wizard', 6, BLADESINGER_EXTRA],
] as const;
export const isAttackFeature = (id: string) => extraAttackFeatures.some((entry) => entry[2] === id) || /^extra-attack-[123]$/.test(id) || [THIRSTING_BLADE, BATTLE_MAGIC, WAR_MAGIC, IMPROVED_WAR_MAGIC].includes(id);
export function attackProfile(character: CharacterRecord) {
  let count = extraAttackFeatures.some(([cls, level, id]) => hasCombatFeature(character, cls, level, id)) ? 2 : 1;
  if (hasCombatFeature(character, 'fighter', 5, 'extra-attack-1', 'extra-attack-2', 'extra-attack-3')) {
    count = Math.max(count, classLevel(character, 'fighter') >= 20 ? 4 : classLevel(character, 'fighter') >= 11 ? 3 : 2);
  }
  return { count, cantrip: hasCombatFeature(character, 'wizard', 6, BLADESINGER_EXTRA),
    thirsting: hasCombatFeature(character, 'warlock', 5, THIRSTING_BLADE) && hasCombatFeature(character, 'warlock', 3, 'pact-of-the-blade') };
}
export const attackSelectionSchemas = [
  weaponRollSelectionSchema.omit({ ability: true }).extend({ ability: z.literal('war-priest'), afterAttack: z.literal(true), bonusAvailable: z.literal(true) }),
  z.object({ ability: z.literal('start-attack-action'), wildActionId:z.string().uuid().optional(), source: z.enum(['normal', 'surge', 'haste', 'other']).default('normal'), actionAvailable: z.literal(true),
    reason: z.string().trim().max(100).default(''), pactWeaponId: z.string().min(1).max(160).optional() }),
  z.object({ ability: z.literal('finish-attack-action'), sequenceId: z.string().uuid() }),
  z.object({ ability: z.literal('sequence-maneuver'), sequenceId: z.string().uuid(), index: z.number().int().min(0).max(3),
    targetSize: z.enum(creatureSizes).optional(), maneuver: z.enum(['grapple', 'shove']), target: z.string().trim().min(1).max(100), outcome: z.enum(['success', 'failure']),
    resolvedAtTable: z.literal(true), hostileTarget: z.boolean().default(true), targetNotCharmer: z.boolean().default(false) }),
  weaponRollSelectionSchema.omit({ ability: true, kind: true }).extend({ ability: z.literal('sequence-strike'), sequenceId: z.string().uuid(),
    source: z.enum(['action', 'magic', 'priest']), bonusAvailable: z.boolean().default(false), index: z.number().int().min(0).max(3), kind: z.enum(['attack', 'damage', 'miss']) }),
] as const;
const attackSelectionSchema = z.discriminatedUnion('ability', attackSelectionSchemas);
export type AttackSelection = z.input<typeof attackSelectionSchema>;
export const isAttackSelection = (value: { ability: string }): value is AttackSelection => ['war-priest', 'start-attack-action', 'finish-attack-action', 'sequence-maneuver', 'sequence-strike'].includes(value.ability);
export const hasTrackedAttackAction = (combat: CombatState) => Boolean(combat.classState.attacks.action && !combat.classState.attacks.action.expired);
function fail(message: string): never { throw new CharacterRuntimeError(message); }
const complete = (combat: CombatState) => {
  if (combat.classState.attacks.action?.strikes.every((strike) => strike.damageId)) combat.classState.attacks.completedAction = true;
};
/** Start the same Attack action for an inventory weapon, unarmed strike or natural weapon. */
export function beginAttackAction(character: CharacterRecord, combat: CombatState, selection: { wildActionId?:string; source: 'normal' | 'surge' | 'haste' | 'other'; reason?: string; pactOnly?: string | null }, requestId: string) {
  if(hasteLethargy(combat))fail('Haste lethargy prevents taking an Attack action');
  const state = combat.classState.attacks, action = state.action;
  if (action && !action.expired && action.strikes.some(strike => !strike.damageId)) fail('Resolve or finish the current Attack action first');
  if (combat.classState.druid.singleAttacks.some(a => a.turn === combat.classState.turn && !a.damageId) || (combat.classState.druid.sequence?.turn === combat.classState.turn && combat.classState.druid.sequence.strikes.some(s => !s.damageId))) fail('Finish pending form attacks first');
  if (selection.source === 'normal' && state.normalUsed) fail('The normal Attack action was already used this turn');
  if (selection.source === 'surge' && !state.surgeAvailable) fail('Use Action Surge to gain this action');
  if (selection.source === 'haste' && state.hasteUsed) fail('The Haste action was already used this turn');
  if (selection.source === 'other' && !selection.reason?.trim()) fail('Identify the source of the additional action');
  if(selection.wildActionId){
    if(selection.source!=='other')fail('Use the additional-action source for a Wild Magic action');
    consumeSurgeAction(combat,selection.wildActionId,requestId,'attack');
  }
  const count = selection.source === 'haste' ? 1 : Math.max(attackProfile(character).count, selection.pactOnly ? 2 : 1);
  if (selection.source === 'normal') state.normalUsed = true;
  if (selection.source === 'surge') state.surgeAvailable = false;
  if (selection.source === 'haste') consumeHasteAction(combat);
  state.action = { id: requestId, source: selection.source, reason: selection.reason ?? '', pactOnly: selection.pactOnly ?? null, expired: false, cantripUsed: false, strikes: Array.from({ length: count }, newAttackStrike) };
  if (hasCombatFeature(character, 'bard', 3, BLADE_FLOURISH)) combat.classState.bard.flourishSpeed = true;
  return count;
}
export function replacementStrike(character: CharacterRecord, combat: CombatState, sequenceId: string, index: number, spell: SpellData, requestId: string) {
  const action = combat.classState.attacks.action;
  if ((!combat.classState.ownTurn&&!isSurgeAttack(combat,sequenceId)) || !action || action.id !== sequenceId || action.expired || action.source === 'haste') fail('This Attack action cannot replace an attack with a cantrip');
  if (!attackProfile(character).cantrip || action.cantripUsed || spell.level !== 0 || !/^1 action$/i.test((spell.casting_time ?? '').trim())) fail('Bladesinging replaces one attack per action with a one-action cantrip');
  const strike = action.strikes[index];
  if (!strike || strike.attackId || strike.damageId) fail('This attack was already used');
  if (index >= attackProfile(character).count) fail('Extra Attack is no longer available');
  strike.spellId = spell.id; strike.damageId = requestId; strike.outcome = 'spell'; action.cantripUsed = true;
  complete(combat);
}
export function triggerSpellWeapon(character: CharacterRecord, combat: CombatState, spell: SpellData, bardSpell: boolean, requestId: string) {
  if (!combat.classState.ownTurn || !/^1 action$/i.test((spell.casting_time ?? '').trim())) return;
  const featureId = spellWeaponFeature(character, spell.level, bardSpell);
  if (!featureId || combat.classState.attacks.bonusUsed) return;
  combat.classState.attacks.magic = { id: requestId, featureId, spellId: spell.id, spellName: spell.name_zh || spell.name_en,
    spellNameEn: spell.name_en, expired: false, strike: newAttackStrike() };
}
export function resolveAttackAction(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: AttackSelection,
  requestId: string, die: (sides: number) => number, equipment?: (id: string) => EquipmentData | null) {
  const selection = attackSelectionSchema.parse(input);
  const state = combat.classState.attacks;
  if (!combat.classState.ownTurn && !(selection.ability==='start-attack-action'&&availableSurgeActions(combat).some(r=>r.sourceId===selection.wildActionId)) && !('sequenceId' in selection&&isSurgeAttack(combat,selection.sequenceId))) fail('Use an Attack action or bonus attack on your own turn');
  let runtime = current, summary = '', summaryEn = '';
  let name = '攻击动作', nameEn = 'Attack action';
  const profile = attackProfile(character);
  const weaponFor = (id: string) => id === UNARMED_STRIKE ? unarmedStrike : armorWeaponById(id) ?? equipment?.(id) ?? fail('Weapon source is unavailable');
  const action = state.action;
  switch (selection.ability) {
    case 'war-priest': {
      if (!hasCombatFeature(character, 'cleric', 1, CLERIC_BATTLE_FEATURES['war-priest'])) fail('War Priest is unavailable');
      if (state.priest || state.bonusUsed || (combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus) fail('A bonus action was already used this turn');
      if (action?.expired) fail('This Attack action expired');
      // A table-played Attack action can be explicitly confirmed. Casting a
      // spell or rolling an unrelated attack never creates this opportunity.
      runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:cleric:war-priest' });
      state.priest = { id: requestId, expired: false, strike: newAttackStrike() };
      state.bonusUsed = true;
      return resolveAttackAction(character, runtime, combat, { ...selection, ability: 'sequence-strike', source: 'priest', sequenceId: requestId, index: 0 }, requestId, die, equipment);
    }
    case 'start-attack-action': {
      let pactOnly: string | null = null;
      if (selection.pactWeaponId) {
        const weapon = weaponFor(selection.pactWeaponId);
        if (!profile.thirsting || weapon.id === UNARMED_STRIKE || !character.inventory.some(entry => entry.equipment_id === weapon.id && entry.quantity > 0)) fail('Choose your owned pact weapon and Thirsting Blade');
        if (profile.count === 1 && selection.source !== 'haste') pactOnly = weapon.id;
      }
      const count = beginAttackAction(character, combat, { ...selection, pactOnly }, requestId);
      summary = `开始攻击动作，${count} 击分别结算${pactOnly ? '；限本次指定的契约武器' : ''}`;
      summaryEn = `Attack action started: resolve ${count} separate attacks${pactOnly ? '; use the designated pact weapon' : ''}`;
      break;
    }
    case 'finish-attack-action':
      if (!action || action.id !== selection.sequenceId || action.expired || action.strikes.every((strike) => strike.damageId)) fail('No unfinished Attack action');
      for (const strike of action.strikes) if (!strike.damageId) { strike.damageId = requestId; strike.outcome = 'skipped'; }
      complete(combat); summary = '结束攻击动作，放弃未结算的攻击'; summaryEn = 'Attack action ended; remaining attacks forgone';
      break;
    case 'sequence-maneuver': {
      if (!action || action.id !== selection.sequenceId || action.expired || action.source === 'haste' || action.pactOnly) fail('This action only permits weapon attacks');
      const strike = action.strikes[selection.index];
      if (!strike || strike.attackId || strike.damageId || selection.index >= profile.count) fail('This attack is unavailable');
      if (activeConditions(character, combat).has('charmed') && !selection.targetNotCharmer) fail('Confirm this attack does not target a creature charming you');
      const ownSize=effectiveCreatureSize(character,combat);
      if(ownSize&&!selection.targetSize)fail('Choose the maneuver target size');
      if(selection.targetSize&&maneuverSizeAllowed(character,selection.targetSize,combat)===false)fail('The target is more than one size larger than you');
      endSurgeInvisibility(combat,'attack');
      strike.damageId = requestId; strike.outcome = 'maneuver';
      combat.classState.attackedThisTurn = true;
      if (selection.hostileTarget && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
      complete(combat);
      summary = `第 ${selection.index + 1} 击：${selection.maneuver === 'grapple' ? '擒抱' : '推撞'} ${selection.target}，桌上判定${selection.outcome === 'success' ? '成功' : '失败'}`;
      summaryEn = `Attack ${selection.index + 1}: ${selection.maneuver} ${selection.target}; ${selection.outcome} resolved at the table`;
      if(selection.targetSize){summary+=`（目标体型：${selection.targetSize}；自身体型：${ownSize??'桌上确认'}）`;summaryEn+=` (target size: ${selection.targetSize}; own size: ${ownSize??'table confirmed'})`;}
      break;
    }
    case 'sequence-strike': {
      if((selection.restoreBalance||selection.rolls)&&selection.kind!=='attack')fail('Restore Balance can only be selected before rolling the attack');
      const magic = state.magic;
      const isAction = selection.source === 'action';
      const isPriest = selection.source === 'priest', bonus = isPriest ? state.priest : magic;
      const strike = isAction ? action?.strikes[selection.index] : bonus?.strike;
      if (!strike || (isAction ? !action || action.id !== selection.sequenceId || action.expired : !bonus || bonus.id !== selection.sequenceId || bonus.expired || selection.index !== 0)) fail('This attack sequence is unavailable');
      if (strike.formSource) fail('Resolve this recorded natural weapon through its form action');
      if (isAction && selection.index >= (action!.source === 'haste' ? 1 : action!.pactOnly && profile.thirsting ? 2 : profile.count)) fail('Extra Attack is no longer available');
      if (isAction && action!.pactOnly && selection.weaponId !== action!.pactOnly) fail('Thirsting Blade only grants these attacks with your pact weapon');
      if (!isAction) {
        if (!strike.attackId && !selection.bonusAvailable) fail('Confirm a bonus action is available');
        const allowed = isPriest ? hasCombatFeature(character, 'cleric', 1, CLERIC_BATTLE_FEATURES['war-priest']) : magic!.featureId === BATTLE_MAGIC ? hasCombatFeature(character, 'bard', 14, BATTLE_MAGIC) : magic!.featureId === IMPROVED_WAR_MAGIC ? hasCombatFeature(character, 'fighter', 18, IMPROVED_WAR_MAGIC) : hasCombatFeature(character, 'fighter', 7, WAR_MAGIC);
        if (!allowed) fail('The spell-and-weapon feature is no longer available');
        if ((combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus || (state.bonusUsed && !strike.attackId && !isPriest)) fail('A bonus action was already used this turn');
        name = isPriest ? '战争祭司' : magic!.featureId === BATTLE_MAGIC ? '战斗魔法' : '战争魔法'; nameEn = isPriest ? 'War Priest' : magic!.featureId === BATTLE_MAGIC ? 'Battle Magic' : 'War Magic';
      }
      if (selection.options.offhand || (!isAction && selection.options.flourish)) fail('This attack is not two-weapon fighting or an Attack-action flourish');
      if (strike.damageId || (selection.kind === 'attack' && strike.attackId)) fail('This attack was already resolved');
      if (strike.weaponId && strike.weaponId !== selection.weaponId) fail('Resolve the original weapon attack');
      if (strike.attackId && strike.presetId !== (selection.presetId ?? null)) fail('Resolve damage with the original weapon preset');
      const weapon = weaponFor(selection.weaponId);
      const input = { ...selection, context: bindFormWeaponAttack(combat, selection.context, strike.attackId), ability: 'weapon-roll' as const, kind: selection.kind === 'miss' ? 'attack' as const : selection.kind,
        bard: { ...selection.bard, attackAction: isAction } };
      const plan = planWeaponRoll(character, combat, weapon, input, equipment, undefined, strike.attackId);
      if (activeConditions(character, combat).has('charmed') && !plan.selection.context.targetNotCharmer) fail('Confirm this attack does not target a creature charming you');
      if (strike.attackId && (strike.attackAbility !== plan.attackAbility || strike.delivery !== plan.delivery || strike.grip !== plan.grip)) fail('Keep the original attack ability, delivery and grip');
      if ((strike.outcome === 'critical' || strike.natural === 20) &&
          (selection.kind === 'miss' || (selection.kind === 'damage' && !selection.options.critical))) fail('The recorded attack is a critical hit');
      if (selection.kind === 'damage' && (!selection.hit || strike.natural === 1)) fail('Confirm the attack hit; a natural 1 misses');
      if (selection.kind === 'miss') {
        strike.damageId = requestId; strike.outcome = 'miss';
        summary = '未命中；本击已结束'; summaryEn = 'Miss; this attack is finished';
        combat.classState.attackedThisTurn = true;
        if (selection.hostileTarget && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
      } else {
        const result = resolveWeaponRoll(character, runtime, combat, weapon, input, requestId, die, equipment, undefined, strike.attackId);
        runtime = result.runtime;
        result.record.name = `${name} · 第 ${selection.index + 1} 击 · ${result.record.name}`.slice(0, 180);
        result.record.nameEn = `${nameEn} · Attack ${selection.index + 1} · ${result.record.nameEn}`.slice(0, 180);
        result.record.weaponSequence = { id: selection.sequenceId, source: selection.source, index: selection.index };
        if (selection.kind === 'damage' && strike.attackId) result.record.weaponDamageOf = strike.attackId;
        if (selection.kind === 'attack') {
          strike.attackId = requestId; strike.markAttack = result.record.markAttack;
          strike.natural = attackNatural(result.record);
          strike.outcome = result.record.critical ? 'critical' : strike.natural === 1 ? 'miss' : 'pending';
        } else { strike.damageId = requestId; strike.outcome = selection.options.critical ? 'critical' : 'hit'; }
        summary = `${selection.kind === 'attack' ? '命中' : '伤害'}：${result.record.total}${result.bard.summary ? '；' + result.bard.summary : ''}${result.stun ? '；' + result.stun.summary : ''}`;
        summaryEn = `${selection.kind === 'attack' ? 'Attack' : 'Damage'}: ${result.record.total}${result.bard.summaryEn ? '; ' + result.bard.summaryEn : ''}${result.stun ? '; ' + result.stun.summaryEn : ''}`;
      }
      strike.weaponId = weapon.id; strike.presetId = selection.presetId ?? null; strike.attackAbility = plan.attackAbility; strike.delivery = plan.delivery; strike.grip = plan.grip;
      if (isAction) {
        state.weaponsUsed = [...new Set([...state.weaponsUsed, weapon.id])].slice(0, 40); complete(combat);
      } else state.bonusUsed = true;
      break;
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
