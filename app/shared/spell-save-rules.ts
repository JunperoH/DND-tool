import {requiresFogSpellTargets,spellVisualTargetAvailable,requiresVisibleSpellTargets} from './spell-visible-targets.js';
import {surgeSightTargetAvailable} from './surge-sight-target.js';
import {readCombatState} from './combat.js';
import type { CharacterRecord } from './character-document.js';
import { combatAbilityModifier, combatProficiency } from './combat-character.js';
import { equipmentSpellSaveDcBonus } from './equipment-spell-dc.js';
import { activeConditions } from './conditions.js';
import type { CastMetamagic } from './spell-cast-state.js';
import { SAVE_ABILITIES, type SpellTargetsChoice } from './spell-save-state.js';
import { spellSaveAbilities } from './spell-save-triggers.js';

type Spell = { id?: string | number; spell_id?: string; dc_json?: string | null; damage_json?: string | null; desc_en?: string | null; desc_zh?: string | null };
// Audited installed 2014 descriptions distinguish damage effects from save buffs.
const saveBenefitsOnly = new Set(['beacon-of-hope', 'fizban-platinum-shield', 'gaseous-form', 'guardian-of-nature', 'haste', 'heroes-feast', 'intellect-fortress']);
const damageOnFirstSaveOnly = new Set(['holy-weapon', 'psychic-scream', 'sunburst', 'synaptic-static', 'wall-of-light']);
const damageOnLaterSavesOnly = new Set(['phantasmal-killer', 'weird']);
// The supplemental catalog has prose rules but no structured saving throw fields.
const supplementalSaves: Partial<Record<string, typeof SAVE_ABILITIES[number]>> = {
  'sapping-sting': 'con', 'magnify-gravity': 'con', 'pulse-wave': 'con', 'gravity-sinkhole': 'con',
  'time-ravage': 'con', 'vortex-warp': 'con', 'temporal-shunt': 'wis', 'tether-essence': 'con',
  'wither-and-bloom': 'con',
};
// Breath damage choices have no damage_json. Illusory Dragon's WIS fear save
// and Tenser's end-of-spell CON save deal no damage, despite their other effects.
const auditedDamageSaves: Record<string, Partial<Record<typeof SAVE_ABILITIES[number], 'half' | 'none' | 'other'>>> = {
  'sapping-sting': { con: 'none' }, 'magnify-gravity': { con: 'half' }, 'pulse-wave': { con: 'half' },
  'gravity-sinkhole': { con: 'half' }, 'gravity-fissure': { con: 'half' }, 'dark-star': { con: 'half' },
  'time-ravage': { con: 'half' }, 'wither-and-bloom': { con: 'half' }, 'reality-break': { dex: 'half' },
  'nathair-mischief': {},
  'arms-of-hadar': { str: 'half' }, 'ray-of-sickness': {}, 'heat-metal': {}, 'feeblemind': {},
  'dragon-breath': { dex: 'half' }, 'illusory-dragon': { int: 'half' },
  'tenser-transformation': {}, 'contact-other-plane': { int: 'none' },
  'enlarge-reduce': {}, 'investiture-of-stone': {},
  'ensnaring-strike': {}, 'thunderous-smite': {}, 'wrathful-smite': {}, 'tasha-caustic-brew': {}, 'phantasmal-force': {}, 'web': {},
  'bestow-curse': {}, 'blinding-smite': {}, 'elemental-bane': {}, 'staggering-smite': {}, 'dream': {}, 'geas': {}, 'bones-of-the-earth': {},
  'synaptic-static': { int: 'half' }, 'vitriolic-sphere': { dex: 'half' },
  'enervation': { dex: 'other' }, 'maximilian-earthen-grasp': { str: 'other' }, 'mental-prison': { int: 'other' }, 'tsunami': { str: 'other' },
  'wrath-of-nature': { dex: 'none' }, 'wall-of-ice': { dex: 'half', con: 'half' }, 'whirlwind': { dex: 'half' },
  'storm-of-vengeance': { con: 'none', dex: 'half' },
  'earthquake': { dex: 'other' }, 'transmute-rock': { dex: 'other' }, 'symbol': { con: 'other' },
  'prismatic-spray': { dex: 'other' }, 'prismatic-wall': { dex: 'other' },
};
export function spellSavingThrow(spell: Spell) {
  const spellId = spell.spell_id ?? (typeof spell.id === 'string' ? spell.id : '');
  if (saveBenefitsOnly.has(spellId)) return null;
  let data: { dc_type?: { index?: string }; dc_success?: string };
  try { data = JSON.parse(spell.dc_json ?? 'null'); } catch { return null; }
  const triggerAbilities = spellSaveAbilities(spellId, []);
  const ability = SAVE_ABILITIES.find((key) => key === data?.dc_type?.index && (!triggerAbilities.length || triggerAbilities.includes(key)))
    ?? triggerAbilities[0] ?? supplementalSaves[spellId];
  if (!ability) return null;
  const names = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
  const abilities = triggerAbilities.length ? [ability, ...triggerAbilities.filter(key => key !== ability)]
    : ['synaptic-static', 'enlarge-reduce'].includes(spellId) ? [ability]
    : [...new Set([ability, ...SAVE_ABILITIES.filter((_, i) => new RegExp(`${names[i]} saving throw`, 'i').test(spell.desc_en ?? ''))])];
  const recordedSuccess = data?.dc_success === 'half' ? 'half' : data?.dc_success === 'none' ? 'none' : 'other';
  const selfOnly = ['contact-other-plane', 'tenser-transformation'].includes(spellId);
  const damageSaves = auditedDamageSaves[spellId];
  const success = damageSaves?.[ability] ?? recordedSuccess;
  let hasDamage = false;
  try { const damage: unknown = JSON.parse(spell.damage_json ?? 'null'); hasDamage = !!damage && typeof damage === 'object' && Object.keys(damage).length > 0; } catch { /* Unknown damage remains a rules reference. */ }
  return { ability, abilities, success, selfOnly, hasDamage: damageSaves ? Object.keys(damageSaves).length > 0 : hasDamage, damageSaves,
    damageSavePhase: damageOnFirstSaveOnly.has(spellId) ? 'first' : damageOnLaterSavesOnly.has(spellId) ? 'later' : undefined,
    laterDamageSaveSuccess: spellId === 'immolation' ? 'none' : undefined,
    fixedDc: selfOnly ? 15 : null, rules: spell.desc_zh ?? spell.desc_en ?? '', rulesEn: spell.desc_en ?? spell.desc_zh ?? '' } as const;
}
export function spellAbilityStatistics(character: CharacterRecord, castingAbility: typeof SAVE_ABILITIES[number], equipmentBonus = equipmentSpellSaveDcBonus(character)) {
  const attackBonus = combatProficiency(character) + combatAbilityModifier(character, castingAbility);
  return { castingAbility, attackBonus, dc: 8 + attackBonus + equipmentBonus };
}

export function profileSpellcastingStatistics(character: CharacterRecord, snapshot?: {
  spellcastingAbility?: string | null;
  spellcastingStats?: readonly { ability: string }[];
} | null) {
  const equipmentBonus = equipmentSpellSaveDcBonus(character);
  const candidates = new Set([
    ...(character.derived?.snapshot.spellcastingStats ?? snapshot?.spellcastingStats ?? []).map(stats => stats.ability),
    ...character.classes.map(entry => entry.spellcasting_ability),
    snapshot?.spellcastingAbility,
  ]);
  return [...candidates].flatMap(candidate => {
    const ability = SAVE_ABILITIES.find(key => key === candidate);
    return ability ? [{ ...spellAbilityStatistics(character, ability, equipmentBonus), equipmentBonus }] : [];
  });
}

export function spellCastingSaveDC(character: CharacterRecord, castingClass: string | null) {
  if (!castingClass) return null;
  const defaults: Record<string, typeof SAVE_ABILITIES[number]> = { bard: 'cha', sorcerer: 'cha', warlock: 'cha', paladin: 'cha', cleric: 'wis', druid: 'wis', ranger: 'wis', wizard: 'int', artificer: 'int', fighter: 'int', rogue: 'int' };
  const cls = character.classes.find((entry) => entry.class_id === castingClass);
  const candidate = cls?.spellcasting_ability ?? character.derived?.snapshot.spellcastingStats?.find((entry) => entry.classId === castingClass)?.ability ?? defaults[castingClass];
  const castingAbility = SAVE_ABILITIES.find((key) => key === candidate);
  return castingAbility ? spellAbilityStatistics(character, castingAbility) : null;
}
export const saveMetamagicErrors = {
  sight:['所选浪涌视力或视线确认无效；请核对目标、当前版本及全部云雾区域。','Surge sight or sight confirmation is invalid; check the target, current revision and every fog area.'],
  carefulSelf: ['谨慎只能保护其他生物，不能选择施法者自己。', 'Careful Spell protects other creatures; do not select the caster.'],
  selfSave: ['这个豁免由施法者自己进行；谨慎不能保护自己，升阶必须选择施法者。', 'This save is made by the caster; Careful cannot protect yourself and Heightened must select the caster.'],
  save: ['此法术没有可识别的豁免；不能应用谨慎或升阶。', 'This spell has no identified saving throw for Careful or Heightened Spell.'],
  targets: ['填写目标姓名并选择受本次超魔影响的目标。', 'Name the targets and select those affected by this Metamagic.'],
  duplicate: ['每个目标只填写一次，请使用不同的名称。', 'Give each target a distinct name and list it only once.'],
  realityBreakTarget: ['现实裂解通常影响一个生物。使用孪生法术时，请在超魔区域选择两个目标。', 'Reality Break affects one creature. For Twinned Spell, choose two targets in the Metamagic controls.'],
  count: ['谨慎目标不能超过魅力修正（至少一人）；升阶只能选择一个目标。', 'Careful targets cannot exceed your Charisma modifier (minimum one); Heightened affects exactly one target.'],
  eligibility: ['请确认所选生物符合本次法术的射程、目标和豁免条件。', 'Confirm the creatures meet the spell’s range, targeting and saving throw conditions.'],
  timing: ['谨慎需要确认所选目标在施法当回合进行豁免。', 'Confirm the Careful targets make their saves on the turn the spell is cast.'],
  charmer: ['请确认这些目标不违反魅惑对你的目标限制。', 'Confirm these targets do not violate the targeting restriction from being charmed.'],
  selection: ['此超魔不能使用谨慎或升阶的目标标记。', 'This Metamagic cannot use Careful or Heightened target markers.'],
} as const;
export const isSaveMetamagic = (option?: CastMetamagic | null) => option === 'careful' || option === 'heightened';
/** Shared validation leaves world-dependent eligibility to an explicit player declaration. */
export function spellTargetsError(character: CharacterRecord, spell: Spell, option: CastMetamagic | undefined, choice?: SpellTargetsChoice): keyof typeof saveMetamagicErrors | null {
  const combat=readCombatState(character.combat_state_json);
  if (!isSaveMetamagic(option) && !choice) return requiresFogSpellTargets(spell,combat)?'targets':null;
  const profile = spellSavingThrow(spell);
  if (!profile && (isSaveMetamagic(option)||!requiresVisibleSpellTargets(spell))) return 'save';
  if (profile?.selfOnly && (option === 'careful' || choice?.targets.some((target) => target.name.trim() !== character.name.trim()))) return 'selfSave';
  if (!choice?.targets.length || choice.targets.length > 40 || choice.targets.some((target) => !target.name.trim() || target.name.trim().length > 100)) return 'targets';
  if ((spell.spell_id ?? spell.id) === 'reality-break' && choice.targets.length > (option === 'twinned' ? 2 : 1)) return 'realityBreakTarget';
  if (option === 'careful' && choice.targets.some((target) => target.metamagic && target.name.trim().toLowerCase() === character.name.trim().toLowerCase())) return 'carefulSelf';
  const names = choice.targets.map((target) => target.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return 'duplicate';
  const selected = choice.targets.filter((target) => target.metamagic).length;
  if (isSaveMetamagic(option) && !selected) return 'targets';
  if ((option === 'careful' && selected > Math.max(1, combatAbilityModifier(character, 'cha'))) || (option === 'heightened' && selected !== 1)) return 'count';
  if (!isSaveMetamagic(option) && selected) return 'selection';
  if(choice.targets.some(target=>target.surgeSight&&!surgeSightTargetAvailable(character,readCombatState(character.combat_state_json),target.surgeSight,target.name)))return 'sight';
  if(choice.targets.some(target=>!spellVisualTargetAvailable(character,combat,spell,target)))return 'sight';
  if (!choice.eligibleTargets) return 'eligibility';
  if (option === 'careful' && !choice.carefulSavesNow) return 'timing';
  if (activeConditions(character).has('charmed') && !choice.targetNotCharmer) return 'charmer';
  return null;
}
