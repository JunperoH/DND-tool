import { automaticSpellDamage, hasSpellDamage, type SpellDamageSource } from './spell-damage-source.js';
import { spellSaveProfileSchema, type SpellSaveSession } from './spell-save-state.js';
import type { CharacterRecord } from './character-document.js';
import type { SpellData } from '../src/engine/types.js';
import { spellCastingSaveDC, spellSavingThrow } from './spell-save-rules.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import type { SpellRollSession } from './spell-roll-state.js';
import { combatAbilityModifier, hasCombatFeature } from './combat-character.js';
import { spellDamageStages } from './spell-damage-stages.js';
import { glyphCaster } from './spell-glyph-state.js';
import { spellWeaponRule } from './spell-weapon-state.js';

export const hasSpellRollProfile = (spell: SpellDamageSource | string) => hasSpellDamage(typeof spell === 'string' ? { id: spell } : spell);
export function damageStagesForSession(character: CharacterRecord, session: SpellRollSession, saves?: SpellSaveSession) {
  if (session.weapon) return [];
  const caster = session.profile.stagedCaster;
  const ability = caster ? undefined : spellCastingSaveDC(character, session.cast.castingClass)?.castingAbility;
  return spellDamageStages(session.cast, caster?.level ?? character.level, caster?.modifier ?? (ability ? combatAbilityModifier(character, ability) : 0), saves);
}
export function spellAttackDelivery(profile: Pick<SpellRollSession['profile'], 'delivery' | 'rulesEn'>) {
  if (profile.delivery === 'melee' || profile.delivery === 'ranged') return profile.delivery;
  const melee = /melee spell attack/i.test(profile.rulesEn), ranged = /ranged spell attack/i.test(profile.rulesEn);
  return melee === ranged ? null : melee ? 'melee' : 'ranged';
}
export function spellRollProfile(character: CharacterRecord, spell: SpellData, cast: SpellCastRecord) {
  if (cast.symbol && cast.symbol.effect !== 'death') return null;
  const snapshot = glyphCaster(cast);
  const casterLevel = snapshot?.level ?? character.level;
  const definition = cast.glyphRuneType ? null : automaticSpellDamage(spell, cast.castLevel, casterLevel);
  if (!definition && !hasSpellDamage(spell)) return null;
  const dc = snapshot ?? spellCastingSaveDC(character, cast.castingClass);
  const save = spellSavingThrow(spell);
  const savingThrow = save && dc ? spellSaveProfileSchema.parse({ ...save, ...dc, dc: save.fixedDc ?? dc.dc }) : null;
  const weapon = spellWeaponRule(cast.spellId);
  if (weapon && dc) {
    const spiritual = cast.spellId === 'spiritual-weapon';
    const count = weapon.dice + (spiritual ? Math.floor(Math.max(0, cast.castLevel - 2) / 2) : 0);
    const profile: SpellRollSession['profile'] = {
      kind:'attack', delivery:'melee', recovered:false, trigger:null, attackBonus:dc.attackBonus, savingThrow:null,
      parts:[{id:'spell-base',count,sides:weapon.sides,bonus:spiritual ? snapshot?.modifier ?? combatAbilityModifier(character, dc.castingAbility) : 0,type:'force'}],
      damageChoices:[], rules:spell.desc_zh || spell.desc_en || '', rulesEn:spell.desc_en || spell.desc_zh || '',
    };
    return {profile, instances:1};
  }
  if (!definition) return { profile: { kind: 'manual' as const, recovered: false, trigger: null, attackBonus: dc?.attackBonus ?? 0, savingThrow,
    stagedCaster: { level: Math.min(20, Math.max(1, casterLevel)), modifier: snapshot?.modifier ?? (dc ? combatAbilityModifier(character, dc.castingAbility) : 0) },
    parts: [], damageChoices: [], rules: spell.desc_zh || spell.desc_en || '', rulesEn: spell.desc_en || spell.desc_zh || '' }, instances: cast.twinTargets ? 2 : 1 };
  if (!dc) return null;
  const tier = casterLevel >= 17 ? 4 : casterLevel >= 11 ? 3 : casterLevel >= 5 ? 2 : 1;
  const upcast = Math.max(0, cast.castLevel - cast.baseLevel);
  const count = definition.count * (definition.scale === 'cantrip' ? tier : 1) + upcast * (definition.upcast ?? 0);
  const instances = cast.twinTargets && definition.kind === 'attack' ? 2 : spell.id === 'scorching-ray' ? 3 + upcast : definition.scale === 'beams' ? tier : 1;
  const profile: SpellRollSession['profile'] = { kind: definition.kind, delivery: definition.kind === 'attack' ? spellAttackDelivery({ delivery: spell.attack_type || null, rulesEn: spell.desc_en ?? '' }) : null, recovered: false, trigger: definition.trigger ?? null, attackBonus: dc.attackBonus, savingThrow,
    parts: [{ id: 'spell-base', count, sides: definition.sides,
      bonus: (definition.bonus ?? 0) + (spell.id === 'eldritch-blast' && hasCombatFeature(character, 'warlock', 2, 'eldritch-invocation-agonizing-blast') ? combatAbilityModifier(character, 'cha') : 0), type: definition.type }, ...(definition.extraParts ?? []).map((part, index) => ({ id: `spell-base:${index + 1}`, count: part.count + upcast * (part.upcast ?? 0), sides: part.sides, bonus: 0, type: part.type }))],
    damageChoices: definition.choices ?? [], rules: spell.desc_zh || spell.desc_en || '', rulesEn: spell.desc_en || spell.desc_zh || '',
  };
  if (cast.damageConversion) {
    const { from, to } = cast.damageConversion;
    profile.parts = profile.parts.map((part, index) => ({ ...part, type: (index === 0 && profile.damageChoices.length) || part.type === from ? to : part.type }));
    profile.damageChoices = [];
  }
  return { profile, instances };
}
