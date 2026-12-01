import {confusionAttack} from './confusion-attack.js';
import {endSurgeInvisibility} from './wild-surge-state.js';
import { baseEquipmentId, equipmentEnhancement } from './magic-equipment.js';
import {effectiveCreatureSize} from './creature-size.js';
import {attackNatural} from './attack-d20.js';
import {tranceMinimum} from './trance-order-state.js';
import {resolveBalance} from './restore-balance.js';
import {consumeTides} from './tides-chaos.js';
import { requireGlimmerDamageConfirmed } from './infiltrator-glimmer.js';
import { ownsPerfectedArmor } from './perfected-guardian.js';
import { GLIMMER_PART } from './infiltrator-glimmer-state.js';
import { availableGlimmer, claimGlimmerAttack, claimedGlimmer, settleGlimmerDamage, rememberLauncherDamage } from './infiltrator-glimmer.js';
import { activeArmorModel, armorWeaponById, LIGHTNING_LAUNCHER, THUNDER_GAUNTLETS, LIGHTNING_EXTRA } from './armor-model.js';
import { planFoeSlayer,spendFoeSlayer,rememberFoeSlayerRoll } from './foe-slayer.js';
import { armorWeaponInfusion, weaponInfusion } from './artificer-infusions.js';
import { foeSlayerChoiceSchema } from './foe-slayer-state.js';
import { planFavoredFoe, settleFavoredFoe } from './favored-foe.js';
import { favoredFoeChoiceSchema } from './favored-foe-state.js';
import { markAttackForRoll, markAttackParts, recordedMarkAttack } from './mark-attack.js';
import { bindFormWeaponAttack, formWeaponContext } from './druid-weapon.js';
import { rememberRampageHit } from './druid-battle-state.js';
import { clericDamageChoiceSchema } from './cleric-domain-state.js';
import { DIVINE_STRIKE, divineStrikePart, validateDivineStrike } from './cleric-weapons.js';
import { applyGraveDamage, rollTypedDamage, spendDestructiveWrath } from './cleric-domain-effects.js';
import { characterFightingStyles, duelingDamage, equippedWeaponCount, twoWeaponPair, weaponGripDice } from './weapon-styles.js';
import { combatPactLevel } from './combat-character.js';
import { bardWeaponContextSchema, bardWeaponParts, resolveBardWeaponEffects } from './bard-weapons.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { DAMAGE_TYPES, weaponOptionsSchema, type CombatState, type DicePart, type RollRecord } from './combat.js';
import { classLevel, combatAbilityModifier, combatProficiency, hasCombatFeature, parseCombatJson, rageDamageBonus } from './combat-character.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import type { EquipmentData } from '../src/engine/types.js';
import { martialArtsAvailable, martialArtsDamage, martialArtsDie, monkWeaponBenefits, UNARMED_STRIKE } from './martial-arts.js';
import { applyStunningStrike } from './stunning-strike.js';
import { attackContextSchema } from './effect-state.js';
import { activeConditions, attackConditionMode, cannotAct } from './conditions.js';

export type CombatWeapon = Pick<EquipmentData, 'id' | 'name_en' | 'name_zh' | 'category' | 'subcategory' | 'damage_dice' | 'damage_type_id' | 'properties_json'>;
type ReturnedMissileContext = 'deflected-missile' | 'long-range-deflected-missile';
export const weaponRollSelectionSchema = z.object({
  confusion:z.object({castId:z.string().uuid(),behaviorId:z.string().uuid(),targetInReach:z.literal(true)}).optional(),
  rolls:z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),
  restoreBalance:z.object({visible:z.literal(true),roll:z.number().int().min(1).max(20).optional()}).optional(),
  armorWeapon: z.object({handFree: z.literal(true).optional(), extraLightning: z.boolean().default(false)}).optional(),
  weaponItemKey: z.string().min(1).max(160).optional(),
  foeSlayer: foeSlayerChoiceSchema.optional(),
  favoredFoe: favoredFoeChoiceSchema.optional(),
  attackId: z.string().uuid().optional(),
  divineStrikeCreature: z.boolean().default(false),
  cleric: clericDamageChoiceSchema,
  ability: z.literal('weapon-roll'), weaponId: z.string().min(1).max(160), presetId: z.string().max(160).optional(),
  kind: z.enum(['attack', 'damage']), options: weaponOptionsSchema, hit: z.boolean().default(false),
  context: attackContextSchema, bard: bardWeaponContextSchema,
  afterAttack: z.boolean().default(false), offhandAttackId: z.string().uuid().optional(),
  hostileTarget: z.boolean().default(true), enabledParts: z.array(z.string()).max(40).default([]),
  stunTarget: z.string().trim().min(1).max(100).optional(), stunSave: z.enum(['pending', 'passed', 'failed']).default('pending'),
  manual: z.array(z.number().int().min(-100000).max(100000)).max(24).optional(),
});
export type WeaponRollSelection = z.input<typeof weaponRollSelectionSchema>;
export function isSequenceWeaponAttack(combat: CombatState, record: RollRecord) {
  if (record.weaponSequence) return true;
  const { action, magic, priest } = combat.classState.attacks;
  return !!action?.strikes.some(strike => strike.attackId === record.id) || magic?.strike.attackId === record.id || priest?.strike.attackId === record.id ||
    combat.classState.monk.missile?.attackId === record.id ||
    !!combat.classState.artificer.arcaneArmor.guardian?.records.some(entry => entry.attackId === record.id) ||
    /^(Attack action|Battle Magic|War Magic|War Priest) · Attack [1-4] · /.test(record.nameEn ?? '');
}
export function combatWeaponFromInventory(character: CharacterRecord, id: string): CombatWeapon | undefined {
  const item = character.inventory.find((entry) => entry.equipment_id === id && entry.quantity > 0);
  return item?.category === 'weapon' ? { id, name_en: item.custom_name || item.name_en || id, name_zh: item.custom_name || item.name_zh || null,
    category: item.category, subcategory: item.subcategory ?? null, damage_dice: item.damage_dice ?? null,
    damage_type_id: item.damage_type_id ?? null, properties_json: item.properties_json ?? null } : undefined;
}
const part = (id: string, name: string, nameEn: string, count: number, die: number, damageType: DicePart['damageType'], bonus = 0, critical = true): DicePart => ({
  id, name, nameEn, count, die, damageType, bonus, critical, ability: 'none', optional: false, enabled: true, condition: '',
});

/** Preview and execution use the same parts. Costs and per-turn flags are
 * committed only by resolveWeaponRoll after the entire roll is valid. */
export function planWeaponRoll(character: CharacterRecord, combat: CombatState, weapon: CombatWeapon, input: WeaponRollSelection,
  equipment?: (id: string) => EquipmentData | null, context?: ReturnedMissileContext, boundAttackId?: string | null, guardianPullId?: string) {
  const selection = weaponRollSelectionSchema.parse(input);
  if(combat.classState.polymorph&&selection.kind==='attack')throw new CharacterRuntimeError('The sheep form has no effective attacks');
  const unarmed = weapon.id === UNARMED_STRIKE;
  const armorWeapon = armorWeaponById(weapon.id);
  const recordedAttackId = selection.kind === 'damage' ? boundAttackId ?? selection.attackId ?? selection.offhandAttackId : undefined;
  const recordedHit = recordedAttackId ? recordedMarkAttack(combat, recordedAttackId) : undefined;
  const originalArmor = recordedHit?.armorWeapon;
  const originalWeapon = recordedHit?.weaponRoll;
  const currentArmor = activeArmorModel(character, combat);
  if (originalArmor && (originalArmor.turn !== combat.classState.turn || originalArmor.restCount !== combat.classState.artificer.arcaneArmor.restCount)) throw new CharacterRuntimeError('This armor weapon hit has expired');
  if (selection.armorWeapon && !armorWeapon) throw new CharacterRuntimeError('Armor weapon options require an armor weapon');
  if (armorWeapon && !originalArmor && (!currentArmor?.model || (currentArmor.model === 'guardian' ? THUNDER_GAUNTLETS : LIGHTNING_LAUNCHER) !== weapon.id)) throw new CharacterRuntimeError('Wear the matching Arcane Armor model');
  if (armorWeapon && (selection.options.offhand || selection.options.grip === 'two')) throw new CharacterRuntimeError('Armor weapons do not use this grip or two-weapon option');
  if (weapon.id !== selection.weaponId || weapon.category !== 'weapon' || (!context && !unarmed && !armorWeapon && !character.inventory.some((item) => item.equipment_id === weapon.id && item.quantity > 0))) throw new CharacterRuntimeError('Choose an owned weapon');
  const martialDie = context ? martialArtsAvailable(character, equipment) ? martialArtsDie(classLevel(character, 'monk')) : 0 : monkWeaponBenefits(character, weapon, equipment);
  const properties = parseCombatJson<string[]>(weapon.properties_json, []);
  const ranged = /ranged/i.test(weapon.subcategory ?? '');
  const delivery = selection.options.delivery ?? originalWeapon?.delivery ?? (ranged ? 'ranged' : 'melee');
  if (context && delivery !== 'ranged') throw new CharacterRuntimeError('Return the missile with a ranged attack');
  if ((ranged && delivery === 'melee') || (!ranged && delivery === 'ranged' && !properties.includes('thrown'))) throw new CharacterRuntimeError('This weapon does not support that attack mode');
  const grip = selection.options.grip ?? originalWeapon?.grip ?? (properties.includes('two-handed') ? 'two' : 'one');
  const styles = characterFightingStyles(character);
  const offhand = selection.options.offhand;
  if (offhand && (context || grip !== 'one' || !twoWeaponPair(character, weapon, offhand.otherWeaponId, equipment))) throw new CharacterRuntimeError('Two-weapon fighting needs two equipped light melee weapons, or Dual Wielder');
  if (offhand && selection.options.flourish) throw new CharacterRuntimeError('A two-weapon bonus attack is not the Attack action for Blade Flourish');
  if (!context && grip === 'two' && character.inventory.some((item) => item.is_equipped && item.quantity > 0 && (item.equipment_id === 'shield' || /shield/i.test(item.subcategory ?? '')))) throw new CharacterRuntimeError('Stow the shield before using two hands');
  const soleWeapon = !context && !offhand && equippedWeaponCount(character, equipment) === 1 && character.inventory.some((item) => item.equipment_id === weapon.id && item.is_equipped && item.quantity > 0);
  const dueling = duelingDamage(weapon, grip, soleWeapon, styles.dueling);
  const baseAbility = ranged ? 'dex' : 'str';
  const canUseDexterity = properties.includes('finesse') || (!ranged && martialDie > 0);
  const attackAbility = originalArmor?.ability ?? selection.options.ability ?? originalWeapon?.ability ?? (armorWeapon ? (combatAbilityModifier(character, 'int') >= combatAbilityModifier(character, baseAbility) ? 'int' : baseAbility) : undefined) ?? (canUseDexterity ? combatAbilityModifier(character, 'dex') > combatAbilityModifier(character, 'str') ? 'dex' : 'str' : baseAbility);
  if (originalWeapon && (originalWeapon.delivery !== delivery || originalWeapon.grip !== grip || originalWeapon.ability !== attackAbility))
    throw new CharacterRuntimeError('Keep the original attack ability, delivery and grip');
  if (originalArmor && selection.options.ability && originalArmor.ability !== selection.options.ability) throw new CharacterRuntimeError('Keep the original armor attack ability');
  if (!(attackAbility === baseAbility || (canUseDexterity && (attackAbility === 'str' || attackAbility === 'dex')) || (attackAbility === 'int' && armorWeapon))) throw new CharacterRuntimeError('This weapon does not support that ability');
  const modifier = originalArmor?.modifier ?? combatAbilityModifier(character, attackAbility);
  const snapshot = character.derived?.snapshot;
  const attackProfile = snapshot?.weaponAttacks.find((entry) => entry.equipmentId === weapon.id);
  const profs = parseCombatJson<string[]>(character.weapon_prof_json, []);
  const proficient = Boolean(armorWeapon) || Boolean(context) || unarmed || (attackProfile?.proficient ?? (profs.includes(baseEquipmentId(weapon.id)) || profs.some((prof) => prof === 'simple' || prof === 'martial' ? (weapon.subcategory ?? '').toLowerCase().includes(prof) : false)));
  const enhancement = equipmentEnhancement(weapon.id)?.bonus ?? 0;
  let attackBonus = modifier + (originalArmor?.proficiency ?? (proficient ? snapshot?.proficiencyBonus ?? combatProficiency(character) : 0)) + enhancement;
  const strengthMelee = delivery === 'melee' && attackAbility === 'str';
  const reckless = combat.classState.ownTurn && combat.classState.effects.reckless && !combat.classState.effects.recklessAttackEnded && strengthMelee && hasCombatFeature(character, 'barbarian', 2, 'reckless-attack');
  const form = formWeaponContext(combat, selection.context, weapon.id, selection.kind, delivery);
  if (!form.target.creature && (selection.options.sneak || selection.options.smite || selection.options.stunning || selection.options.flourish || selection.options.psychic || selection.options.divineStrike || selection.enabledParts.includes('hex'))) throw new CharacterRuntimeError('These attack riders require a creature target');
  if (form.hit && (form.hit.ability !== attackAbility || form.hit.delivery !== delivery || form.hit.grip !== grip)) throw new CharacterRuntimeError('Keep the recorded form attack ability, delivery and grip');
  const glimmerAttackId = selection.kind === 'damage' ? boundAttackId ?? selection.attackId ?? (offhand ? combat.classState.twoWeapon?.attackId : form.hit?.id) : undefined;
  const glimmerClaim = glimmerAttackId ? claimedGlimmer(combat, recordedMarkAttack(combat, glimmerAttackId), glimmerAttackId)?.claim : undefined;
  const size = effectiveCreatureSize(character, combat);
  const heavySizePenalty = properties.includes('heavy') && (size === 'Small' || size === 'Tiny');
  const conditionMode = attackConditionMode(character, combat, selection.options.mode, reckless, { ...selection.context, disadvantage: heavySizePenalty || context === 'long-range-deflected-missile', attackTarget: selection.context.attackTarget ?? form.target, attribute: attackAbility, advantage: form.advantage });
  if (form.hit) conditionMode.mode = form.hit.mode;
  if (glimmerClaim) conditionMode.mode = glimmerClaim.mode;
  const oldRoll = recordedAttackId && combat.history.find(row => row.id === recordedAttackId && row.kind === 'attack');
  if (originalWeapon) conditionMode.mode = originalWeapon.mode;
  else if (oldRoll) conditionMode.mode = oldRoll.mode;
  const mode = conditionMode.mode;
  const formula = martialArtsDamage(context ? weapon.damage_dice ?? '' : weaponGripDice(weapon, grip, delivery), martialDie);
  const match = /^(\d+)d(\d+)$/.exec(formula);
  const constant = /^\d+$/.test(formula) ? Number(formula) : 0;
  if (!match && !constant) throw new CharacterRuntimeError('Weapon has no supported damage formula');
  const damageType = DAMAGE_TYPES.includes(weapon.damage_type_id as DicePart['damageType']) ? weapon.damage_type_id as DicePart['damageType'] : 'bludgeoning';
  const damageModifier = offhand && !styles.twoWeapon ? Math.min(0, modifier) : modifier;
  const parts = [part('weapon-base', weapon.name_zh || weapon.name_en, weapon.name_en, match ? Number(match[1]) : 0, match ? Number(match[2]) : 6, damageType, damageModifier + constant + dueling + enhancement)];
  const rageBonus = strengthMelee ? rageDamageBonus(character, combat, equipment) : 0;
  parts[0].bonus += rageBonus;
  if (!unarmed && selection.options.critical && delivery === 'melee' && match && hasCombatFeature(character, 'barbarian', 9, 'brutal-critical-1-die', 'brutal-critical-2-dice', 'brutal-critical-3-dice')) {
    const level = classLevel(character, 'barbarian');
    parts.push(part('class:brutal-critical', '凶蛮重击', 'Brutal Critical', level >= 17 ? 3 : level >= 13 ? 2 : 1, Number(match[2]), damageType, 0, false));
  }
  if (!unarmed && !ranged && hasCombatFeature(character, 'paladin', 11, 'improved-divine-smite')) parts.push(part('class:improved-smite', '精通至圣斩', 'Improved Divine Smite', 1, 8, 'radiant'));
  if (selection.options.sneak) {
    if (!hasCombatFeature(character, 'rogue', 1, 'sneak-attack') || (!ranged && !properties.includes('finesse'))) throw new CharacterRuntimeError('Sneak Attack requires its class feature and a finesse or ranged weapon');
    parts.push(part('class:sneak', '偷袭', 'Sneak Attack', Math.ceil(classLevel(character, 'rogue') / 2), 6, damageType));
  }
  if (selection.options.smite) {
    if (!hasCombatFeature(character, 'paladin', 2, 'divine-smite') || unarmed || ranged || delivery !== 'melee') throw new CharacterRuntimeError('Divine Smite requires its class feature and a melee weapon attack');
    parts.push(part('class:smite', '至圣斩', 'Divine Smite', Math.min(5, selection.options.smite.level + 1) + Number(selection.options.smite.undeadOrFiend), 8, 'radiant'));
  }
  if (selection.options.stunning && (delivery !== 'melee' || !hasCombatFeature(character, 'monk', 5, 'stunning-strike'))) throw new CharacterRuntimeError('Stunning Strike requires its class feature and a melee weapon attack');
  parts.push(...bardWeaponParts(character, selection.options, damageType, unarmed, !!context));
  parts.push(...divineStrikePart(character, selection.options, damageType));
  const attackId = selection.kind === 'damage' ? boundAttackId ?? selection.attackId ?? (offhand ? combat.classState.twoWeapon?.attackId : form.hit?.id) : undefined;
  const captured = attackId ? recordedMarkAttack(combat, attackId) : undefined;
  if (captured?.guardianPullId && captured.guardianPullId !== guardianPullId) throw new CharacterRuntimeError('Continue this hit through its Guardian reaction');
  const actualTarget = selection.context.attackTarget ?? (form.active ? form.target : captured ?? { target: '', creature: true });
  if (form.active && (actualTarget.target !== form.target.target || actualTarget.creature !== form.target.creature)) throw new CharacterRuntimeError('Use the recorded form target for this attack');
  if (!attackId && (combat.classState.targetMark?.state === 'active' || combat.classState.favoredFoe?.state === 'active' || combat.classState.artificer.arcaneArmor.glimmer?.some(r => r.active && !r.claim)) && !actualTarget.target) throw new CharacterRuntimeError('Identify the actual attack target while a mark is active');
  const markAttack = markAttackForRoll(character, combat, actualTarget.target, actualTarget.creature, attackId);
  if (!markAttack.creature && (selection.options.sneak || selection.options.smite || selection.options.stunning))
    throw new CharacterRuntimeError('These attack riders require a creature target');
  if (selection.options.stunning && markAttack.target && selection.stunTarget && selection.stunTarget !== markAttack.target)
    throw new CharacterRuntimeError('Stunning Strike must target the creature hit by this attack');
  if (guardianPullId) markAttack.guardianPullId = guardianPullId;
  if (armorWeapon) {
    markAttack.armorWeapon = originalArmor ?? {perfected: ownsPerfectedArmor(character), armorId: currentArmor!.id, model: currentArmor!.model!, ability: attackAbility, modifier, proficiency: attackBonus - modifier, restCount: combat.classState.artificer.arcaneArmor.restCount, turn: combat.classState.turn, ownTurn: combat.classState.ownTurn};
    if ((markAttack.armorWeapon.model === 'guardian' ? THUNDER_GAUNTLETS : LIGHTNING_LAUNCHER) !== weapon.id) throw new CharacterRuntimeError('Use the recorded armor weapon');
    if (selection.armorWeapon?.extraLightning && selection.kind === 'damage') {
      if (weapon.id !== LIGHTNING_LAUNCHER || !markAttack.creature || !combat.classState.ownTurn || !markAttack.armorWeapon.ownTurn || markAttack.armorWeapon.turn !== combat.classState.turn || combat.classState.usedThisTurn.includes(LIGHTNING_EXTRA)) throw new CharacterRuntimeError('Launcher extra damage needs a creature hit on your own turn, once per turn');
      parts.push(part(LIGHTNING_EXTRA, '闪电发射器附加伤害', 'Lightning Launcher extra damage', 1, 6, 'lightning'));
    }
  }
  if (!unarmed && !context) {
    const infusion = armorWeapon ? armorWeaponInfusion(character, combat, captured?.weaponInfusion) : weaponInfusion(character, combat, weapon.id, selection.weaponItemKey, captured?.weaponInfusion);
    if (infusion) { markAttack.weaponInfusion = infusion; attackBonus += infusion.bonus; parts[0].bonus += infusion.bonus; }
  }
  const markParts = markAttackParts(markAttack, true, damageType, combat, attackId);
  if (selection.enabledParts.includes('hex') && !markParts.some(part => part.id === 'mark:hex')) throw new CharacterRuntimeError('Hex requires this attack to hit its recorded marked target');
  parts.push(...markParts);
  const favoredFoe = planFavoredFoe(character, combat, selection.kind === 'damage' ? selection.favoredFoe : undefined, markAttack, damageType);
  if (favoredFoe.part) parts.push(favoredFoe.part);
  const foeSlayer=planFoeSlayer(character,combat,selection.foeSlayer,markAttack,selection.kind,favoredFoe.choice?.mode==='mark');
  if(foeSlayer){if(selection.kind==='attack')attackBonus+=foeSlayer.bonus;else parts[0].bonus+=foeSlayer.bonus;}
  const preset = selection.presetId ? combat.presets.find((entry) => entry.id === selection.presetId && entry.sourceType === 'weapon' && entry.sourceId === weapon.id) : undefined;
  if (selection.presetId && !preset) throw new CharacterRuntimeError('Weapon preset is unavailable');
  if (preset) parts.push(...preset.parts.filter((entry) => !entry.optional || selection.enabledParts.includes(entry.id)));
  if (new Set(parts.map((entry) => entry.id)).size !== parts.length) throw new CharacterRuntimeError('Duplicate dice group ids');
  return { armorWeapon, foeSlayer, attackId, favoredFoe, markAttack, form, dueling, styles, grip, damageModifier, parts, attackBonus, mode, conditionMode, selection, name: preset?.name ?? weapon.name_zh ?? weapon.name_en, nameEn: preset?.name ?? weapon.name_en, reckless, rageBonus, delivery, attackAbility, martialDie, canUseDexterity,
    magicalUnarmed: unarmed && hasCombatFeature(character, 'monk', 6, 'ki-empowered-strikes') };
}

export function resolveWeaponRoll(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, weapon: CombatWeapon, input: WeaponRollSelection,
  requestId: string, die: (sides: number) => number, equipment?: (id: string) => EquipmentData | null, context?: ReturnedMissileContext, boundAttackId?: string | null, guardianPullId?: string) {
  const confused=confusionAttack(combat,input);
  if(confused&&input.kind==='damage')boundAttackId=confused.strike.attackId;
  if (input.options.offhand) input = { ...input, context: bindFormWeaponAttack(combat, attackContextSchema.parse(input.context), combat.classState.twoWeapon?.attackId ?? null) };
  if (input.kind === 'attack') requireGlimmerDamageConfirmed(combat);
  const plan = planWeaponRoll(character, combat, weapon, input, equipment, context, boundAttackId, guardianPullId);
  const { selection, parts } = plan;
  if(confused){
    const strike=confused.strike;
    if(plan.delivery!=='melee')throw new CharacterRuntimeError('Confusion requires a melee attack');
    if(strike.attackId&&(strike.weaponId!==weapon.id||strike.presetId!==(selection.presetId??null)||strike.attackAbility!==plan.attackAbility||strike.grip!==plan.grip))throw new CharacterRuntimeError('Keep the original Confusion weapon, ability and grip');
    if(selection.kind==='damage'&&(!selection.hit||strike.natural===1||(strike.natural===20&&!selection.options.critical)))throw new CharacterRuntimeError('Confirm the Confusion hit; natural 1 misses and natural 20 is critical');
  }
  const minimum=selection.kind==='attack'?tranceMinimum(character,combat):1;
  if(selection.rolls&&(selection.kind!=='attack'||selection.manual||selection.restoreBalance?.roll!==undefined))throw new CharacterRuntimeError('Raw attack dice cannot be combined with damage, final totals or another raw die input');
  if(minimum>1&&selection.manual)throw new CharacterRuntimeError('Trance of Order requires raw attack dice, not a final total');
  if(selection.restoreBalance){
    if(selection.kind!=='attack'||selection.manual||plan.mode==='normal')throw new CharacterRuntimeError('Restore Balance requires an attack with advantage/disadvantage and one raw d20, not a final total');
    resolveBalance(character,current,combat,{ability:'restore-balance',target:character.name,kind:'attack',context:plan.name.slice(0,200),feet:0,visible:true,beforeRoll:true,originalMode:plan.mode,targetNotCharmer:true},requestId,die);
  }
  const mode=selection.restoreBalance?'normal':plan.mode;
  if (selection.kind === 'attack') plan.markAttack.weaponRoll = {ability: plan.attackAbility, delivery: plan.delivery, grip: plan.grip, mode};
  if (selection.kind === 'damage' && !plan.attackId && availableGlimmer(combat, plan.markAttack.target, plan.markAttack.creature)) throw new CharacterRuntimeError('Record the attack roll before resolving glimmer damage');
  if (selection.attackId) {
    const attack = combat.history.find(record => record.id === selection.attackId && record.kind === 'attack');
    const source = selection.presetId ? `preset:${selection.presetId}` : `weapon:${weapon.id}`;
    if (selection.kind !== 'damage' || boundAttackId || selection.options.offhand || !attack || attack.sourceActionId !== source || isSequenceWeaponAttack(combat, attack) || combat.history.some(record => record.weaponDamageOf === attack.id)) throw new CharacterRuntimeError('Choose an unresolved standalone attack from this weapon');
    const natural = attackNatural(attack);
    if (!selection.hit || natural === 1 || ((attack.critical || natural === 20) && !selection.options.critical)) throw new CharacterRuntimeError('Resolve the recorded miss or critical hit before continuing');
  }
  if (plan.form.active && !plan.form.target.target) throw new CharacterRuntimeError('Identify the target for this form attack');
  if (cannotAct(character, combat)) throw new CharacterRuntimeError('Incapacitated characters cannot attack');
  if (activeConditions(character, combat).has('charmed') && !selection.context.targetNotCharmer) throw new CharacterRuntimeError('Confirm this attack does not target a creature charming you');
  const damage = selection.kind === 'damage';
  const minimumCritical = hasCombatFeature(character, 'fighter', 15, 'superior-critical') ? 18
    : hasCombatFeature(character, 'fighter', 3, 'improved-critical') ? 19 : 20;
  if (plan.armorWeapon) {
    if (!plan.markAttack.target) throw new CharacterRuntimeError('Identify the actual armor weapon target');
    if ((!damage || !plan.attackId) && weapon.id === THUNDER_GAUNTLETS && !selection.armorWeapon?.handFree) throw new CharacterRuntimeError('Confirm the attacking gauntlet holds nothing');
    if (damage && !selection.hit) throw new CharacterRuntimeError('Confirm the armor weapon hit');
  }
  if (plan.form.hit?.scope && !input.options.offhand && boundAttackId !== plan.form.hit.id) throw new CharacterRuntimeError('Continue this hit through its original attack sequence');
  if (!damage && plan.form.hit) throw new CharacterRuntimeError('This form weapon attack was already rolled');
  if (damage && plan.form.active && (!selection.hit || plan.form.hit?.natural === 1 || (plan.form.hit?.natural === 20 && !selection.options.critical))) throw new CharacterRuntimeError('Confirm the recorded form hit; natural 1 misses and natural 20 is critical');
  const offhand = selection.options.offhand;
  const prior = combat.classState.twoWeapon;
  if (offhand) {
    if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Two-weapon fighting requires your own turn');
    if (!selection.afterAttack) throw new CharacterRuntimeError('Confirm the Attack action with the other weapon in the other hand');
    if (combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus) throw new CharacterRuntimeError('A bonus action was already used this turn');
    if (prior?.expired) throw new CharacterRuntimeError('This bonus attack has expired');
    if (prior && (prior.attackAbility !== plan.attackAbility || prior.delivery !== plan.delivery)) throw new CharacterRuntimeError('Resolve damage with the original attack ability and delivery');
    if (prior && (!damage || prior.damageId || prior.weaponId !== weapon.id || prior.otherWeaponId !== offhand.otherWeaponId || selection.offhandAttackId !== prior.attackId)) throw new CharacterRuntimeError('The two-weapon bonus attack was already used or changed');
    if (!prior && selection.offhandAttackId) throw new CharacterRuntimeError('This bonus attack has expired');
    if (damage && (!selection.hit || prior?.natural === 1)) throw new CharacterRuntimeError('Confirm this bonus attack hit; a natural 1 misses');
    const priorRoll = prior?.attackId && combat.history.find(record => record.id === prior.attackId);
    if (damage && (prior?.natural === 20 || (priorRoll && priorRoll.critical)) && !selection.options.critical)
      throw new CharacterRuntimeError('The recorded attack is a critical hit');
  }
  if (damage && (selection.foeSlayer || selection.favoredFoe || parts.some(part => part.id.startsWith('mark:') || part.id === GLIMMER_PART)) && !selection.hit) throw new CharacterRuntimeError('Confirm a hit before adding mark damage');
  let runtime = current;
  if (damage && selection.options.divineStrike) validateDivineStrike(combat, selection.hit, selection.divineStrikeCreature);
  if (damage && (selection.options.sneak || selection.options.smite || selection.options.stunning || selection.options.flourish || selection.options.psychic) && !selection.hit) throw new CharacterRuntimeError('Confirm a hit before adding class damage');
  if (damage && selection.options.sneak) {
    if (mode === 'disadvantage' || (mode !== 'advantage' && !selection.options.allyNearby)) throw new CharacterRuntimeError('Sneak Attack conditions are not met');
    if (combat.classState.usedThisTurn.includes('sneak-attack')) throw new CharacterRuntimeError('Sneak Attack was already used this turn');
  }
  if (damage && selection.options.smite) {
    const slot = selection.options.smite;
    if (slot.pool === 'pact') {
      if (combatPactLevel(character) !== slot.level) throw new CharacterRuntimeError('Pact slot level does not match');
      runtime = applyCharacterRuntimeAction(runtime, { type: 'spendSpellSlot', pool: 'pact' });
    } else runtime = applyCharacterRuntimeAction(runtime, { type: 'spendSpellSlot', pool: slot.pool, level: slot.level });
  }
  const manual = selection.manual;
  if (manual && (manual.length !== (damage ? parts.length : 1) || (damage && manual.some((value) => value < 0)))) throw new CharacterRuntimeError('Enter one final result per dice group');
  if (damage && manual && parts.some(p => p.id === GLIMMER_PART)) {
    const value = manual[parts.findIndex(p => p.id === GLIMMER_PART)], count = selection.options.critical ? 2 : 1;
    if (value < count || value > count * 6) throw new CharacterRuntimeError('Glimmer damage total is outside its dice range');
  }
  if (damage && manual && parts.some(p => p.id === LIGHTNING_EXTRA)) {
    const value = manual[parts.findIndex(p => p.id === LIGHTNING_EXTRA)], count = selection.options.critical ? 2 : 1;
    if (value < count || value > count * 6) throw new CharacterRuntimeError('Launcher extra damage total is outside its dice range');
  }
  if (damage && manual && selection.options.divineStrike) {
    const index = parts.findIndex((entry) => entry.id === 'class:divine-strike');
    const count = parts[index].count * (selection.options.critical ? 2 : 1);
    if (manual[index] < count || manual[index] > count * 8) throw new CharacterRuntimeError('Divine Strike total is outside its dice range');
  }
  if (damage && selection.cleric.maximize) runtime = spendDestructiveWrath(character, runtime, combat, parts);
  const rows: RollRecord['rows'] = damage ? rollTypedDamage(character, parts, selection.options.critical, manual, selection.cleric.maximize, die) : (() => {
    const dice = selection.rolls??(selection.restoreBalance?.roll!==undefined?[selection.restoreBalance.roll]:manual ? [] : Array.from({ length: mode === 'normal' ? 1 : 2 }, () => die(20)));
    if (selection.rolls&&dice.length!==(mode==='normal'?1:2))throw new CharacterRuntimeError('Enter the correct number of raw attack dice');
    if (dice.some((value) => !Number.isInteger(value) || value < 1 || value > 20)) throw new CharacterRuntimeError('Invalid die result');
    const kept = Math.max(minimum,mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice));
    return [{ name: '命中检定', nameEn: 'Attack roll', damageType: '', dice, bonus: plan.attackBonus, total: manual?.[0] ?? kept + plan.attackBonus }];
  })();
  const formula = damage ? parts.map((entry) => {
    const count = entry.count * (selection.options.critical && entry.critical ? 2 : 1);
    const bonus = entry.bonus + (entry.ability === 'none' ? 0 : combatAbilityModifier(character, entry.ability));
    return `${count ? `${count}d${entry.die}` : '0'}${bonus ? ` ${bonus >= 0 ? '+' : '-'} ${Math.abs(bonus)}` : ''}`;
  }).join(' + ') : `${minimum>1?`max(${minimum}, `:''}${mode === 'normal' ? '1d20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1'}${minimum>1?')':''} ${plan.attackBonus >= 0 ? '+' : '-'} ${Math.abs(plan.attackBonus)}`;
  const record: RollRecord = { d20Minimum:minimum>1?minimum:undefined, restoreBalanceId:selection.restoreBalance?requestId:undefined,sourceActionId: selection.presetId ? `preset:${selection.presetId}` : `weapon:${weapon.id}`, id: requestId, name: plan.name, nameEn: plan.nameEn, at: new Date().toISOString(), kind: selection.kind,
    ...(plan.magicalUnarmed || plan.markAttack.weaponInfusion?.infusionId ? { magicalAttack: true } : {}),
    foeSlayer: plan.foeSlayer, markAttack: plan.markAttack, ...(damage && selection.attackId ? { weaponDamageOf: selection.attackId } : {}), ...(plan.markAttack.target ? { target: plan.markAttack.target } : {}),
    mode, critical: damage && selection.options.critical, manual: Boolean(manual)||!!selection.rolls||selection.restoreBalance?.roll!==undefined, rows, formula, total: rows.reduce((sum, row) => sum + row.total, 0) };
  if (!damage) record.critical = (attackNatural(record) ?? 0) >= minimumCritical;
  if (plan.form.active) { record.name = `${record.name} · ${plan.form.target.target}`.slice(0, 180); record.nameEn = `${record.nameEn} · ${plan.form.target.target}`.slice(0, 180); }
  if (damage && plan.form.siege) {
    for (const row of record.rows) row.total *= 2;
    record.total *= 2; record.formula = `2 × (${record.formula})`;
    record.name += ' · 攻城'; record.nameEn += ' · Siege Monster';
  }
  if (plan.form.active) {
    if (!damage) {
      if (combat.classState.druid.weaponHits.length >= 40) throw new CharacterRuntimeError('Finish pending form weapon hits first');
      combat.classState.druid.weaponHits.push({ id: requestId, shapeId: combat.classState.druid.shape!.id, turn: combat.classState.turn, weaponId: weapon.id, target: plan.form.target, markAttack: plan.markAttack, mode,
        natural: attackNatural(record), ability: plan.attackAbility, delivery: plan.delivery, grip: plan.grip, completed: false });
    } else {
      if (plan.form.hit) plan.form.hit.completed = true;

    }
  }
  const stun = damage && selection.options.stunning ? applyStunningStrike(character, runtime, combat, requestId, plan.markAttack.target || selection.stunTarget, selection.stunSave) : undefined;
  if (stun) runtime = stun.runtime;
  const bard = resolveBardWeaponEffects(character, runtime, combat, selection, parts, rows, requestId);
  runtime = bard.runtime;
  if (offhand) {
    combat.classState.twoWeapon = { id: prior?.id ?? requestId, weaponId: weapon.id, otherWeaponId: offhand.otherWeaponId,
      attackId: damage ? prior?.attackId ?? null : requestId, damageId: damage ? requestId : null,
      attackAbility: plan.attackAbility, delivery: plan.delivery, expired: false, markAttack: plan.markAttack,
      natural: damage ? prior?.natural ?? null : attackNatural(record) };
    record.name += ' · 双武器附赠攻击'; record.nameEn += ' · Two-weapon bonus attack';
  }
  if (damage) {
    const foeIndex = parts.findIndex(part => part.id === 'class:favored-foe');
    if (manual && foeIndex >= 0 && (manual[foeIndex] < (selection.options.critical ? 2 : 1) || manual[foeIndex] > plan.favoredFoe.die * (selection.options.critical ? 2 : 1))) throw new CharacterRuntimeError('Favored Foe total is outside its dice range');
    const foeResult = settleFavoredFoe(character, runtime, combat, plan.favoredFoe, rows.reduce((sum, row, index) => sum + (index === foeIndex || row.damageType === 'healing' ? 0 : row.total), 0), requestId);
    runtime = foeResult.runtime; record.favoredFoe = foeResult.evidence;
  }
  if(record.foeSlayer&&!record.foeSlayer.enemy&&!record.foeSlayer.markId){if(!record.favoredFoe?.marked)throw new CharacterRuntimeError('The new Favored Foe mark was not committed');record.foeSlayer.markId=record.favoredFoe.id;}
  spendFoeSlayer(combat,record.foeSlayer);
  if (damage) applyGraveDamage(combat, record, selection.cleric, selection.hit);
  if (damage && plan.form.active && record.total > 0) rememberRampageHit(combat, requestId, plan.form.target.target, plan.delivery === 'melee', plan.form.target.creature);
  if (damage && selection.options.divineStrike) combat.classState.usedThisTurn.push(DIVINE_STRIKE);
  rememberFoeSlayerRoll(character,combat,record,plan.markAttack,weapon.id,plan.attackId??null);
  if (damage && plan.armorWeapon) {
    if (parts.some(p => p.id === LIGHTNING_EXTRA)) combat.classState.usedThisTurn.push(LIGHTNING_EXTRA);
    if (weapon.id === THUNDER_GAUNTLETS && plan.markAttack.creature) {
      const armor = plan.markAttack.armorWeapon!;
      const state = combat.classState.artificer.arcaneArmor;
      for (const effect of state.thunder) if (effect.target === plan.markAttack.target) effect.active = false;
      state.thunder = [{id: requestId, armorId: armor.armorId, target: plan.markAttack.target, turn: combat.classState.turn, active: true, applied: false}, ...state.thunder].slice(0, 40);
      record.name = (record.name + ' · 目标攻击他人劣势').slice(0, 180); record.nameEn = (record.nameEn + ' · Target has disadvantage attacking others').slice(0, 180);
    }
  }
  if (!damage) claimGlimmerAttack(combat, record);
  if (damage) {
    const glimmerIndex = parts.findIndex(p => p.id === GLIMMER_PART);
    if (glimmerIndex >= 0) settleGlimmerDamage(combat, plan.markAttack, plan.attackId, requestId, rows[glimmerIndex].total, selection.options.critical);
    if (weapon.id === LIGHTNING_LAUNCHER) rememberLauncherDamage(combat, record);
  }
  if(selection.restoreBalance){const balance=combat.classState.sorcerer.balance!.records.find(r=>r.id===requestId)!;balance.roll=rows[0].dice[0];balance.manual=record.manual;balance.applied=true;balance.linkedWeaponAttack={weaponId:weapon.id,attackId:requestId};}
  if(record.kind==='attack')consumeTides(character,combat,'attack',record.id);
  if(record.kind==='attack')endSurgeInvisibility(combat,'attack');
  combat.history = [record, ...combat.history].slice(0, 20);
  if (damage && selection.options.sneak) combat.classState.usedThisTurn.push('sneak-attack');
  if (plan.markAttack.weaponInfusion?.returning && plan.delivery === 'ranged') {
    record.name += ' · 武器回手'; record.nameEn += ' · Weapon returned';
  }
  if (combat.classState.ownTurn) combat.classState.attackedThisTurn = true;
  if (selection.hostileTarget && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
  if(confused){
    const strike=confused.strike;
    if(selection.kind==='attack'){
      combat.classState.attacks.normalUsed=true;
      strike.attackId=requestId;strike.markAttack=record.markAttack;strike.natural=attackNatural(record);
      strike.weaponId=weapon.id;strike.presetId=selection.presetId??null;strike.attackAbility=plan.attackAbility;strike.grip=plan.grip;strike.delivery='melee';
      strike.outcome=strike.natural===1?'miss':strike.natural===20?'critical':'pending';
      if(strike.natural===1)strike.damageId=requestId;
      confused.behavior.attackTotal=record.total;
    }else{strike.damageId=requestId;strike.outcome=selection.options.critical?'critical':'hit';confused.behavior.damageTotal=record.total;record.weaponDamageOf=strike.attackId!;}
    confused.behavior.strike=strike;
  }
  return { runtime, record, stun, bard };
}
