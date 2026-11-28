import { ownsPerfectedArmor } from './perfected-guardian.js';
import { WINDING_BOOTS } from './infusion-attunement.js';
import { armorWeaponInfusion } from './artificer-infusions.js';
import { DEFENSIVE_FIELD } from './defensive-field.js';
import { availableArmorWeapons } from './armor-model.js';
import { unavailableArtificerCantrip } from './spell-source.js';
import { activeConditions, attackConditionMode, cannotAct } from './conditions';
import { readCombatState } from './combat';
import type { AttackContext } from './effect-state';
import { combatWeaponFromInventory, type CombatWeapon } from './weapon-combat';
import type { ClassCombatAbility } from './class-combat.js';
import { featureActionCategory } from './feature-action-category';
import type { CharacterRecord } from './character-document';
import { type DicePart, type DicePreset, type RollRecord } from './combat';
import type { AbilityKey } from '../src/engine/types.js';
import type { ComputedCharacterSnapshot } from './computed-character';
import { UNARMED_STRIKE, unarmedStrike } from './martial-arts';
import { combatAbilityModifier, combatProficiency, hasCombatFeature } from './combat-character';
import { equipmentSpellSaveDcBonus } from './equipment-spell-dc.js';

export type CombatAction = {
  id: string; name: string; nameEn: string; sourceType: DicePreset['sourceType']; sourceId: string;
  category: DicePreset['category']; range: string; description: string; descriptionEn: string;
  attackBonus?: number; save?: { ability: AbilityKey; dc: number }; parts: DicePart[]; beams: number;
  spell?: CharacterRecord['spells'][number]; preset?: DicePreset; unavailable?: boolean; classAbility?: ClassCombatAbility; weapon?: CombatWeapon;
};
export const damageLabels: Record<string, [string, string]> = {
  bludgeoning: ['钝击', 'Bludgeoning'], piercing: ['穿刺', 'Piercing'], slashing: ['挥砍', 'Slashing'],
  acid: ['强酸', 'Acid'], cold: ['寒冷', 'Cold'], fire: ['火焰', 'Fire'], force: ['力场', 'Force'],
  lightning: ['闪电', 'Lightning'], necrotic: ['黯蚀', 'Necrotic'], poison: ['毒素', 'Poison'],
  psychic: ['心灵', 'Psychic'], radiant: ['光耀', 'Radiant'], thunder: ['雷鸣', 'Thunder'], healing: ['治疗', 'Healing'],
};
export const signed = (n: number) => n >= 0 ? `+${n}` : `${n}`;
const read = <T,>(json: string | null | undefined, fallback: T): T => { try { return JSON.parse(json || 'null') ?? fallback; } catch { return fallback; } };
export function abilityModifier(character: CharacterRecord, ability: DicePart['ability']): number {
  if (ability === 'none') return 0;
  const scores = character.derived?.snapshot.abilityScores ?? read<Record<string, number>>(character.ability_scores_json, {});
  return Math.floor(((scores[ability] ?? 10) - 10) / 2);
}
export function proficiency(character: CharacterRecord) {
  return read<Record<string, number>>(character.custom_overrides_json, {}).proficiencyBonus
    ?? character.custom_proficiency_bonus ?? character.derived?.snapshot.proficiencyBonus ?? character.proficiency_bonus ?? 2;
}
export const makePart = (values: Partial<DicePart> = {}): DicePart => ({
  id: crypto.randomUUID(), name: '伤害', nameEn: 'Damage', count: 1, die: 6, bonus: 0,
  ability: 'none', damageType: 'slashing', optional: false, enabled: true, critical: true, condition: '', ...values,
});
export function partBonus(part: DicePart, character: CharacterRecord) { return part.bonus + abilityModifier(character, part.ability); }
export function partFormula(part: DicePart, character: CharacterRecord, critical = false): string {
  const dice = part.count * (critical && part.critical ? 2 : 1);
  const bonus = partBonus(part, character);
  return `${dice ? `${dice}d${part.die}` : ''}${bonus ? `${dice ? ' ' : ''}${signed(bonus)}` : dice ? '' : '0'}`;
}
export function actionCategory(time?: string | null): CombatAction['category'] {
  if (/bonus action|附赠动作/i.test(time ?? '')) return 'bonus';
  if (/reaction|反应/i.test(time ?? '')) return 'reaction';
  if (/^1 action|^1个动作/i.test(time ?? '')) return 'action';
  return 'other';
}
function castingAbility(character: CharacterRecord, spell: CharacterRecord['spells'][number]): AbilityKey | null {
  const source = spell.spellcasting_source?.toLowerCase();
  const matching = character.classes.find((cls) => cls.class_id === source);
  if (matching?.spellcasting_ability) return matching.spellcasting_ability as AbilityKey;
  const stats = character.derived?.snapshot.spellcastingStats ?? [];
  const match = stats.find((stat) => stat.classId === source);
  if (match) return match.ability;
  // A multiclass spell without a source must not silently pick a different class's ability.
  const abilities = [...new Set(stats.map((stat) => stat.ability))];
  if (abilities.length > 1) return null;
  const fallback = character.derived?.snapshot.spellcastingAbility ?? character.spellcasting_ability_id;
  return (abilities[0] ?? fallback ?? null) as AbilityKey | null;
}
export function buildRollActions(character: CharacterRecord, spellLevels: Record<string, number> = {}): CombatAction[] {
  const snapshot = character.derived?.snapshot ?? read<Partial<ComputedCharacterSnapshot>>(character.computed_snapshot_json, {});
  const weaponProfiles = snapshot.weaponAttacks ?? [];
  const uniqueWeapons = new Map<string, typeof weaponProfiles[number]>();
  for (const weapon of weaponProfiles) {
    if (!uniqueWeapons.has(weapon.equipmentId) || weapon.isEquipped) uniqueWeapons.set(weapon.equipmentId, weapon);
  }
  const weapons = [...uniqueWeapons.values()];
  const actions: CombatAction[] = weapons.map((weapon) => {
    const match = /^(\d+)d(\d+)$/.exec(weapon.damageDice);
    const parts = match ? [makePart({ id: 'weapon-base', name: weapon.name, nameEn: weapon.nameEn,
      count: Number(match[1]), die: Number(match[2]), bonus: weapon.damageBonus,
      damageType: weapon.damageType && weapon.damageType in damageLabels ? weapon.damageType as DicePart['damageType'] : 'slashing' })] : [];
    return { id: `weapon:${weapon.equipmentId}`, name: weapon.name, nameEn: weapon.nameEn || weapon.name,
      sourceType: 'weapon', sourceId: weapon.equipmentId, category: 'action',
      range: weapon.range?.normal ? `${weapon.range.normal}${weapon.range.long ? `/${weapon.range.long}` : ''} feet` : '5 feet',
      description: character.inventory.find(item => item.equipment_id === weapon.equipmentId)?.notes ?? '',
      descriptionEn: character.inventory.find(item => item.equipment_id === weapon.equipmentId)?.notes ?? '',
      attackBonus: weapon.attackBonus, parts, beams: 1, weapon: combatWeaponFromInventory(character, weapon.equipmentId) };
  });
  const combat = readCombatState(character.combat_state_json);
  // Untracked local dice do not spend a server-owned Tides use.
  if(combat.classState.sorcerer.tides)combat.classState.sorcerer.tides.armed=null;
  if (ownsPerfectedArmor(character) || combat.classState.artificer.arcaneArmor.glimmer?.length) actions.push({id:'feature:armorer:perfected-infiltrator',sourceType:'feature',sourceId:'armorer:perfected-infiltrator',classAbility:'perfected-infiltrator',category:'other',name:'完美装甲：渗透者',nameEn:'Perfected Armor: Infiltrator',range:'',description:'',descriptionEn:'',parts:[],beams:1});
  if (ownsPerfectedArmor(character) || combat.classState.artificer.arcaneArmor.guardian?.records.length) actions.push({id:'feature:armorer:perfected-guardian',sourceType:'feature',sourceId:'armorer:perfected-guardian',classAbility:'perfected-guardian',category:'reaction',name:'完美装甲：守护者',nameEn:'Perfected Armor: Guardian',range:'30 feet',description:'',descriptionEn:'',parts:[],beams:1});
  actions.unshift({id: 'feature:combat:initiative', sourceType: 'feature', sourceId: 'combat:initiative', classAbility: 'initiative', category: 'other', name: '先攻与突袭', nameEn: 'Initiative & Surprise', range: '', description: '', descriptionEn: '', parts: [], beams: 1});
  if (combat.classState.artificer.arcaneArmor.current?.model === 'guardian' || combat.classState.artificer.arcaneArmor.fields.length) {
    actions.push({id: `feature:${DEFENSIVE_FIELD}`, sourceType: 'feature', sourceId: DEFENSIVE_FIELD, classAbility: 'defensive-field', category: 'bonus', name: '防护场', nameEn: 'Defensive Field', range: '', description: '', descriptionEn: '', parts: [], beams: 1});
  }
  if (combat.classState.artificer.infusions.items.some(i => i.kind === WINDING_BOOTS) || combat.classState.artificer.infusions.windingPath.moves.length) {
    actions.push({id: 'feature:item:winding-path', sourceType: 'feature', sourceId: 'item:winding-path', classAbility: 'winding-path', category: 'bonus', name: '折返之靴', nameEn: 'Boots of the Winding Path', range: '15 feet', description: '', descriptionEn: '', parts: [], beams: 1});
  }
  for (const weapon of availableArmorWeapons(character, combat)) {
    // Listing a source does not resolve a hit or require an already chosen target.
    const ranged = /ranged/i.test(weapon.subcategory ?? '');
    const modifier = Math.max(combatAbilityModifier(character, 'int'), combatAbilityModifier(character, ranged ? 'dex' : 'str')) + (armorWeaponInfusion(character, combat)?.bonus ?? 0);
    const parts = [makePart({id: 'weapon-base', name: weapon.name_zh!, nameEn: weapon.name_en, count: 1, die: ranged ? 6 : 8, bonus: modifier, damageType: ranged ? 'lightning' : 'thunder'})];
    actions.push({id: `weapon:${weapon.id}`, name: weapon.name_zh!, nameEn: weapon.name_en, sourceType: 'weapon', sourceId: weapon.id,
      category: 'action', range: ranged ? '90/300 feet' : '5 feet', description: '', descriptionEn: '', beams: 1, weapon, parts, attackBonus: modifier + combatProficiency(character)});
  }
  const scale = character.level >= 17 ? 4 : character.level >= 11 ? 3 : character.level >= 5 ? 2 : 1;
  actions[hasCombatFeature(character, 'monk', 1, 'martial-arts') ? 'unshift' : 'push']({
    id: `weapon:${UNARMED_STRIKE}`, name: '徒手攻击', nameEn: 'Unarmed Strike', sourceType: 'weapon', sourceId: UNARMED_STRIKE,
    category: 'action', range: '5 feet', description: '', descriptionEn: '', beams: 1, weapon: unarmedStrike,
    parts: [makePart({ id: 'weapon-base', name: '徒手攻击', nameEn: 'Unarmed Strike', count: 0, bonus: 1, ability: 'str', damageType: 'bludgeoning' })],
  });
  const agonizing = character.features.some((f) => f.feature_id === 'eldritch-invocation-agonizing-blast' && !f.is_custom);
  // Explicitly supported 2014 spells. Unstructured descriptions remain reference actions.
  const known: Record<string, { die: number; type: DicePart['damageType']; save?: AbilityKey; count?: number }> = {
    'eldritch-blast': { die: 10, type: 'force' }, 'fire-bolt': { die: 10, type: 'fire' },
    'shocking-grasp': { die: 8, type: 'lightning' }, 'ray-of-frost': { die: 8, type: 'cold' },
    'sacred-flame': { die: 8, type: 'radiant', save: 'dex' },
    'thunderwave': { die: 8, type: 'thunder', save: 'con', count: 2 },
    'shatter': { die: 8, type: 'thunder', save: 'con', count: 3 },
    'lightning-bolt': { die: 6, type: 'lightning', save: 'dex', count: 8 },
    'call-lightning': { die: 10, type: 'lightning', save: 'dex', count: 3 },
    'inflict-wounds': { die: 10, type: 'necrotic', count: 3 },
    'guiding-bolt': { die: 6, type: 'radiant', count: 4 },
    'mind-sliver': { die: 6, type: 'psychic', save: 'int' },
  };
  const sessions = readCombatState(character.combat_state_json).classState;
  const dcBonus = equipmentSpellSaveDcBonus(character);
  for (const spell of character.spells) {
    const unavailable = unavailableArtificerCantrip(character, spell);
    if (unavailable && ![...sessions.spellRolls, ...sessions.spellSaves, ...sessions.spellTwins].some(session => session.cast.spellId === spell.spell_id)) continue;
    const ability = castingAbility(character, spell);
    const supported = known[spell.spell_id];
    const blast = spell.spell_id === 'eldritch-blast';
    const parts: DicePart[] = supported ? [makePart({ id: 'spell-base', name: spell.name_zh || spell.name_en || spell.spell_id,
      nameEn: spell.name_en, count: supported.count ? supported.count + Math.max(0, (spellLevels[spell.spell_id] ?? spell.level ?? 0) - (spell.level ?? 0)) : blast ? 1 : scale, die: supported.die, damageType: supported.type,
      ability: blast && agonizing ? 'cha' : 'none', critical: !supported.save })] : [];
    actions.push({ id: `spell:${spell.spell_id}`, name: spell.name_zh || spell.name_en || spell.spell_id,
      nameEn: spell.name_en || spell.name_zh || spell.spell_id, sourceType: 'spell', sourceId: spell.spell_id, unavailable,
      category: actionCategory(spell.casting_time), range: spell.range || '', description: spell.desc_zh || spell.desc_en || '',
      descriptionEn: spell.desc_en || spell.desc_zh || '', beams: blast ? scale : 1, spell, parts,
      ...(supported && ability ? supported.save ? { save: { ability: supported.save, dc: 8 + proficiency(character) + abilityModifier(character, ability) + dcBonus } }
        : { attackBonus: proficiency(character) + abilityModifier(character, ability) } : {}),
    });
  }
  const ownedFeatureIds = character.features.flatMap((feature) => feature.feature_id && !feature.is_custom ? [feature.feature_id] : []);
  for (const [index, feature] of character.features.entries()) {
    actions.push({ id: `feature:${feature.feature_id || index}`, sourceType: 'feature', sourceId: feature.feature_id || String(index),
      name: feature.name_zh || feature.name, nameEn: feature.name_en || feature.name,
      description: feature.description_zh || feature.description || feature.description_en || '',
      descriptionEn: feature.description_en || feature.description || feature.description_zh || '',
      category: feature.is_custom ? 'other' : featureActionCategory(feature.feature_id ?? '', ownedFeatureIds), range: '', parts: [], beams: 1 });
  }
  return actions;
}
export function resolvePreset(preset: DicePreset, actions: CombatAction[], character: CharacterRecord): CombatAction {
  const source = actions.find((action) => action.sourceType === preset.sourceType && action.sourceId === preset.sourceId);
  return { ...(source ?? { range: '', description: '', descriptionEn: '', beams: 1 }), id: `preset:${preset.id}`,
    sourceType: preset.sourceType, sourceId: preset.sourceId, category: preset.weaponOptions?.offhand ? 'bonus' : source?.category ?? preset.category,
    name: preset.name, nameEn: preset.name, preset,
    unavailable: preset.sourceType !== 'custom' && (!source || !!source.unavailable),
    attackBonus: preset.sourceType === 'custom' ? preset.attack ? preset.attackBonus + abilityModifier(character, preset.attackAbility)
      + (preset.attackProficiency ? proficiency(character) : 0) : undefined : source?.attackBonus,
    parts: [...(source?.parts.map((part) => part.optional ? { ...part, enabled: preset.enabledParts.includes(part.id) } : part) ?? []), ...preset.parts],
  };
}
export function newPreset(action?: CombatAction): DicePreset {
  return { id: crypto.randomUUID(), name: '', sourceType: action?.sourceType ?? 'custom', sourceId: action?.sourceId ?? '',
    category: action?.category ?? 'action', attack: false, attackAbility: 'none', attackProficiency: false, attackBonus: 0,
    parts: action ? [] : [makePart()], enabledParts: action?.parts.filter((part) => part.optional && part.enabled).map((part) => part.id) ?? [] };
}
export function randomDie(sides: number): number {
  const range = 0x100000000;
  const limit = range - range % sides;
  const values = new Uint32Array(1);
  do { crypto.getRandomValues(values); } while (values[0] >= limit);
  return values[0] % sides + 1;
}
export function rollAction(action: CombatAction, character: CharacterRecord, options: {
  kind: RollRecord['kind']; mode: RollRecord['mode']; critical: boolean; enabled: string[]; zh: boolean;
  manual?: number[]; die?: (sides: number) => number; beam?: number; context?: AttackContext;
}): RollRecord {
  const die = options.die ?? randomDie;
  const combat = readCombatState(character.combat_state_json);
  // Untracked local dice do not spend a server-owned Tides use.
  if(combat.classState.sorcerer.tides)combat.classState.sorcerer.tides.armed=null;
  if (action.sourceType !== 'custom' && cannotAct(character, combat)) throw new Error('Incapacitated characters cannot act');
  if (action.attackBonus !== undefined && activeConditions(character, combat).has('charmed') && !options.context?.targetNotCharmer) throw new Error('Confirm the target is not charming you');
  const mode = attackConditionMode(character, combat, options.mode, false, { ...options.context, attribute: action.preset?.attackAbility }).mode;
  if (action.unavailable) throw new Error('Unavailable source');
  let rows: RollRecord['rows'];
  let formula: string;
  if (options.kind === 'attack') {
    if (action.attackBonus === undefined) throw new Error('Not an attack roll');
    const dice = options.manual ? [] : Array.from({ length: mode === 'normal' ? 1 : 2 }, () => die(20));
    const rolled = mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
    rows = [{ name: options.zh ? '命中检定' : 'Attack roll', damageType: '', dice, bonus: action.attackBonus,
      total: options.manual?.[0] ?? rolled + action.attackBonus }];
    formula = `${mode === 'normal' ? '1d20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1'} ${signed(action.attackBonus)}`;
  } else {
    const parts = action.parts.filter((part) => !part.optional || options.enabled.includes(part.id));
    if (!parts.length) throw new Error('No damage parts');
    rows = parts.map((part, index) => {
      const dice = options.manual ? [] : Array.from({ length: part.count * (options.critical && part.critical ? 2 : 1) }, () => die(part.die));
      const bonus = partBonus(part, character);
      return { name: options.zh ? part.name : part.nameEn || part.name, damageType: part.damageType, dice, bonus,
        total: options.manual?.[index] ?? Math.max(0, dice.reduce((sum, n) => sum + n, 0) + bonus) };
    });
    formula = parts.map((part) => `${partFormula(part, character, options.critical)} [${damageLabels[part.damageType][options.zh ? 0 : 1]}]`).join(' + ');
  }
  if (options.manual && (options.manual.length !== rows.length || options.manual.some((value) => !Number.isInteger(value) || Math.abs(value) > 100000 || (options.kind === 'damage' && value < 0)))) throw new Error('Invalid manual result');
  return { sourceActionId: action.id, id: crypto.randomUUID(), name: `${options.zh ? action.name : action.nameEn}${action.beams > 1 ? ` · ${options.zh ? '第' : 'Beam '}${options.beam ?? 1}${options.zh ? '束' : ''}` : ''}`,
    at: new Date().toISOString(), kind: options.kind, mode, critical: options.critical && options.kind === 'damage',
    manual: Boolean(options.manual), formula, rows, total: rows.reduce((sum, row) => sum + row.total, 0) };
}
