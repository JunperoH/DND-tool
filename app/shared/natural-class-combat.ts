import { GLIMMER_PART } from './infiltrator-glimmer-state.js';
import { availableGlimmer, settleGlimmerDamage } from './infiltrator-glimmer.js';
import { planFavoredFoe, settleFavoredFoe } from './favored-foe.js';
import { favoredFoeChoiceSchema } from './favored-foe-state.js';
import { markAttackForRoll, markAttackParts } from './mark-attack.js';
import { z } from 'zod';
import { clericDamageChoiceSchema, type ClericDamageChoice } from './cleric-domain-state.js';
import { applyGraveDamage, domainDamageReady, spendDestructiveWrath, thunderOrLightning } from './cleric-domain-effects.js';
import { weaponOptionsSchema, type CombatState, type DicePart, type RollRecord } from './combat.js';
import type { CharacterRecord } from './character-document.js';
import type { WildShapeForm } from './wild-shape-form-schema.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { classLevel, combatPactLevel, hasCombatFeature, rageDamageBonus } from './combat-character.js';
import { naturalDamage } from './natural-dice.js';
import { naturalMelee } from './druid-economy.js';
import { naturalAttackDamage } from './druid-hit-effects.js';
import { bardWeaponContextSchema, bardWeaponParts, resolveBardWeaponEffects } from './bard-weapons.js';
import { DIVINE_STRIKE, divineStrikePart, validateDivineStrike } from './cleric-weapons.js';
import { applyStunningStrike } from './stunning-strike.js';

export const naturalClassOptionsSchema = weaponOptionsSchema.pick({ smite: true, divineStrike: true, psychic: true, flourish: true, stunning: true }).extend({ favoredFoe: favoredFoeChoiceSchema.optional() }).strict().default(() => ({ psychic: false, stunning: false }));
export type NaturalClassOptions = z.infer<typeof naturalClassOptionsSchema>;
export const naturalBardContextSchema = bardWeaponContextSchema;
type Action = WildShapeForm['actions'][number];
/** Use the printed attack modifier, then damage modifier. Some tiny beasts use
 * exceptional fixed values; those require an explicit table ruling for Strength. */
export function naturalAttackAbility(form: WildShapeForm, action: Action): 'str' | 'dex' | null {
  if (action.attackBonus === undefined) return null;
  const str = Math.floor((form.abilityScores.str - 10) / 2), dex = Math.floor((form.abilityScores.dex - 10) / 2);
  const attack = action.attackBonus - form.proficiencyBonus;
  if (attack === str) return 'str';
  if (attack === dex) return 'dex';
  if (action.damage[0] && naturalDamage(action.damage[0].formula).count) {
    const bonus = naturalDamage(action.damage[0].formula).bonus;
    if (bonus === str) return 'str';
    if (bonus === dex) return 'dex';
  }
  return null;
}
export function naturalReckless(character: CharacterRecord, combat: CombatState, form: WildShapeForm, action: Action, strengthConfirmed = false) {
  const ability = naturalAttackAbility(form, action);
  return combat.classState.ownTurn && combat.classState.effects.reckless && !combat.classState.effects.recklessAttackEnded && naturalMelee(action) && (ability === 'str' || (ability === null && strengthConfirmed))
    && hasCombatFeature(character, 'barbarian', 2, 'reckless-attack');
}
const part = (id: string, name: string, nameEn: string, count: number, die: number, damageType: DicePart['damageType'], bonus = 0, critical = true): DicePart =>
  ({ id, name, nameEn, count, die: die || 6, damageType, bonus, critical, ability: 'none', optional: false, enabled: true, condition: '' });
export function naturalClassDamage(character: CharacterRecord, combat: CombatState, form: WildShapeForm, action: Action,
  input: { target?: string; attackId?: string | null; critical: boolean; creature: boolean; charge: boolean; strengthAttack?: boolean; classOptions?: NaturalClassOptions }) {
  const options = naturalClassOptionsSchema.parse(input.classOptions), melee = naturalMelee(action);
  if (!/^(Melee|Ranged)(?: or Ranged)? Weapon Attack:/i.test(action.descriptionEn.trim()) || !action.damage.length) throw new CharacterRuntimeError('Choose a damaging weapon attack');
  const ability = naturalAttackAbility(form, action);
  if (input.strengthAttack && ability === 'dex') throw new CharacterRuntimeError('This printed natural attack uses Dexterity, not Strength');
  if (!input.creature && (options.smite || options.divineStrike || options.psychic || options.flourish || options.stunning)) throw new CharacterRuntimeError('Class attack riders require a creature target');
  const parts = naturalAttackDamage(form, action, input.charge).map((entry, index) => {
    const dice = naturalDamage(entry.formula);
    return part(`natural:${index}`, index < action.damage.length ? action.nameEn : '冲锋附伤', index < action.damage.length ? action.nameEn : 'Charge extra damage', dice.count, dice.sides, entry.type as DicePart['damageType'], dice.bonus);
  });
  const base = parts[0];
  const rage = melee && (ability === 'str' || (ability === null && input.strengthAttack)) ? rageDamageBonus(character, combat) : 0;
  base.bonus += rage;
  if (input.critical && melee && base.count && hasCombatFeature(character, 'barbarian', 9, 'brutal-critical-1-die', 'brutal-critical-2-dice', 'brutal-critical-3-dice')) {
    const level = classLevel(character, 'barbarian');
    parts.push(part('class:brutal-critical','凶蛮重击','Brutal Critical',level >= 17 ? 3 : level >= 13 ? 2 : 1,base.die,base.damageType,0,false));
  }
  if (melee && input.creature && hasCombatFeature(character,'paladin',11,'improved-divine-smite')) parts.push(part('class:improved-smite','精通至圣斩','Improved Divine Smite',1,8,'radiant'));
  if (options.smite) {
    if (!melee || !hasCombatFeature(character,'paladin',2,'divine-smite')) throw new CharacterRuntimeError('Divine Smite requires its feature and a melee weapon hit');
    parts.push(part('class:smite','至圣斩','Divine Smite',Math.min(5,options.smite.level+1)+Number(options.smite.undeadOrFiend),8,'radiant'));
  }
  if (options.stunning && (!melee || !hasCombatFeature(character,'monk',5,'stunning-strike'))) throw new CharacterRuntimeError('Stunning Strike requires its feature and a melee weapon hit');
  parts.push(...divineStrikePart(character,{...options,mode:'normal',critical:input.critical,sneak:false,allyNearby:false},base.damageType));
  parts.push(...bardWeaponParts(character,{...options,critical:input.critical},base.damageType,false,false));
  const markAttack = markAttackForRoll(character, combat, input.target ?? '', input.creature, input.attackId);
  parts.push(...markAttackParts(markAttack, true, base.damageType, combat, input.attackId));
  const favoredFoe = planFavoredFoe(character, combat, options.favoredFoe, markAttack, base.damageType);
  if (favoredFoe.part) parts.push(favoredFoe.part);
  return { favoredFoe, markAttack, parts, rage, ability, options };
}
export function settleNaturalClassDamage(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  input: { classOptions?: NaturalClassOptions; critical: boolean; creature: boolean; target: string; attackId?: string | null; cleric?: ClericDamageChoice; bard?: z.input<typeof bardWeaponContextSchema> },
  parts: DicePart[], rows: RollRecord['rows'], requestId: string, attackAction: boolean) {
  const options = naturalClassOptionsSchema.parse(input.classOptions);
  if (!input.attackId && availableGlimmer(combat, input.target, input.creature)) throw new CharacterRuntimeError('Record the attack roll before resolving glimmer damage');
  let runtime = current; const notes: string[] = [], notesEn: string[] = [];
  if (input.cleric?.maximize) {
    runtime = spendDestructiveWrath(character, runtime, combat, parts);
    notes.push('毁灭狂怒：雷鸣／闪电取最大值，消耗 1 次引导神力');
    notesEn.push('Destructive Wrath: thunder/lightning maximized, spent 1 Channel Divinity');
  }
  if (options.divineStrike) validateDivineStrike(combat,true,input.creature);
  if (options.smite) {
    const slot = options.smite;
    if (slot.pool === 'pact') {
      if (combatPactLevel(character) !== slot.level) throw new CharacterRuntimeError('Pact slot level does not match');
      runtime = applyCharacterRuntimeAction(runtime,{type:'spendSpellSlot',pool:'pact'});
    } else runtime = applyCharacterRuntimeAction(runtime,{type:'spendSpellSlot',pool:slot.pool,level:slot.level});
    notes.push(`至圣斩消耗 ${slot.level} 环${slot.pool === 'pact' ? '契约' : slot.pool === 'created' ? '临时' : '普通'}法术位`);
    notesEn.push(`Divine Smite spent one level ${slot.level} ${slot.pool} slot`);
  }
  const bard = resolveBardWeaponEffects(character,runtime,combat,{kind:'damage',options:{...options,critical:input.critical},hit:true,
    bard:{...bardWeaponContextSchema.parse(input.bard),target:input.target,attackAction}},parts,rows,requestId);
  runtime = bard.runtime;if (bard.summary) { notes.push(bard.summary);notesEn.push(bard.summaryEn); }
  if (options.stunning) {
    const stun = applyStunningStrike(character,runtime,combat,requestId,input.target,'pending');runtime=stun.runtime;notes.push(stun.summary);notesEn.push(stun.summaryEn);
  }
  if (options.divineStrike) combat.classState.usedThisTurn.push(DIVINE_STRIKE);
  const markAttack = markAttackForRoll(character, combat, input.target, input.creature, input.attackId);
  const glimmerIndex = parts.findIndex(p => p.id === GLIMMER_PART);
  if (glimmerIndex >= 0) settleGlimmerDamage(combat, markAttack, input.attackId, requestId, rows[glimmerIndex].total, input.critical);
  const favoredFoe = planFavoredFoe(character, combat, options.favoredFoe, markAttack, parts[0].damageType);
  const foeIndex = parts.findIndex(part => part.id === 'class:favored-foe');
  const foeResult = settleFavoredFoe(character, runtime, combat, favoredFoe, rows.reduce((sum, row, index) => sum + (index === foeIndex ? 0 : row.total), 0), requestId);
  runtime = foeResult.runtime;
  return { runtime, favoredFoe: foeResult.evidence, summary: notes.join('；'), summaryEn: notesEn.join('; ') };
}
export function naturalDiceCount(parts: DicePart[], critical: boolean, maximize = false) {
  return parts.reduce((n, p) => n + (maximize && thunderOrLightning(p) ? 0 : p.count * (critical && p.critical ? 2 : 1)), 0);
}
export const naturalSourceId = (shapeId: string, actionId: string) => `wild-shape:${shapeId}:${actionId}`;
type NaturalGraveContext = { target: string; creature: boolean; attackId?: string | null };
/** Bind curse settlement to the server's pending strike, never a client-supplied attack. */
function naturalGraveChoice(combat: CombatState, input: ClericDamageChoice, context: NaturalGraveContext) {
  const choice = clericDamageChoiceSchema.parse(input);
  if (choice.graveId) {
    const grave = combat.classState.cleric.domains.graves.find(g => g.id === choice.graveId);
    if (!context.creature || grave?.target !== context.target) throw new CharacterRuntimeError('Choose the curse on this attack target');
    if (choice.attackId && choice.attackId !== context.attackId) throw new CharacterRuntimeError('Keep the original natural attack bound to this curse');
    if (grave.status === 'hit' && grave.attackId !== context.attackId) throw new CharacterRuntimeError('Resolve the natural attack already bound to this curse');
  }
  return { ...choice, attackId: context.attackId ?? undefined };
}
export function naturalDomainReady(character: CharacterRecord, combat: CombatState, input: ClericDamageChoice, sourceId: string, context: NaturalGraveContext) {
  try { return domainDamageReady(character, combat, naturalGraveChoice(combat, input, context), true, sourceId); } catch { return false; }
}
export function settleNaturalGrave(combat: CombatState, record: RollRecord, input: ClericDamageChoice, context: NaturalGraveContext) {
  applyGraveDamage(combat, record, naturalGraveChoice(combat, input, context), true);
}
