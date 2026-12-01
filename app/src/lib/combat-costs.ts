import {hasPsionicSorcery} from '../../shared/psionic-sorcery';
import {hasShadowDarkness} from '../../shared/shadow-magic';
import {availableSorceryPoints} from '../../shared/spell-metamagic';
import { wizardCastOptions } from '../../shared/wizard-spells';
import type { WizardCasting } from '../../shared/wizard-spell-state';
import type { ClassCombatSelection } from '../../shared/class-combat';
import type { CharacterRecord } from '../../shared/character-document';
import type { CharacterAction } from '../../shared/character-action';
import type { CharacterResourceState } from '../../shared/character-runtime';
import type { SpellCastRecord } from '../../shared/spell-cast-state';
import type { ComputedCharacterSnapshot } from '../../shared/computed-character';
import { parseJson } from '../engine/types';
import type { CombatAction } from './combat-presets';
import { readCombatState, type CombatState } from '../../shared/combat';
import { spellPoolName, type SpellSlotPool } from '../../shared/spell-slots';

export type CombatSlot = { id: string; level: number; total: number; remaining: number; pact: boolean; created?: boolean; wizardCasting?: WizardCasting; psionicSorcery?: true; shadowDarkness?: true };
export const combatSlotPool = (slot?: Pick<CombatSlot, 'pact' | 'created'>): SpellSlotPool => slot?.pact ? 'pact' : slot?.created ? 'created' : 'regular';
export const combatSlotLabel = (slot: CombatSlot, zh: boolean) => slot.psionicSorcery ? (zh?`灵能术法 · ${slot.level}术法点`:`Psionic Sorcery · ${slot.level} SP`) : slot.shadowDarkness ? (zh?'幽暗之瞳 · 2术法点':'Eyes of the Dark · 2 SP') : slot.wizardCasting ? (slot.wizardCasting==='mastery' ? (zh?'法术精通 · 免位':'Spell Mastery · no slot') : (zh?'招牌法术 · 免位':'Signature Spells · no slot')) : spellPoolName(combatSlotPool(slot), zh);

type SlotState = Pick<CharacterRecord, 'derived' | 'computed_snapshot_json' | 'spell_slots_total_json' | 'spell_slots_used_json' | 'pact_slots_used' | 'combat_state_json'>;
export function combatSlots(character: SlotState, spellLevel: number, combat = readCombatState(character.combat_state_json)): CombatSlot[] {
  const snapshot = character.derived?.snapshot ?? parseJson<Partial<ComputedCharacterSnapshot>>(character.computed_snapshot_json, {});
  const regular = parseJson<number[]>(character.spell_slots_total_json, snapshot.spellSlots ?? []);
  const used = parseJson<number[]>(character.spell_slots_used_json, []);
  const slots: CombatSlot[] = regular.flatMap((total, i) => i + 1 >= spellLevel && total > 0
    ? [{ id: `regular:${i + 1}`, level: i + 1, total, remaining: Math.max(0, total - (used[i] ?? 0)), pact: false }] : []);
  if ((snapshot.pactSlots ?? 0) > 0 && (snapshot.pactLevel ?? 0) >= spellLevel) {
    slots.push({ id: 'pact', level: snapshot.pactLevel ?? 0, total: snapshot.pactSlots ?? 0,
      remaining: Math.max(0, (snapshot.pactSlots ?? 0) - character.pact_slots_used), pact: true });
  }
  combat.classState.sorcerer.createdSlots.forEach((slot, i) => {
    if (slot.total > 0 && i + 1 >= spellLevel) slots.push({ id: `created:${i + 1}`, level: i + 1, total: slot.total, remaining: Math.max(0, slot.total - slot.used), pact: false, created: true });
  });
  return slots;
}

export function combatSpellMethods(character: CharacterRecord, spellId: string, level: number, combat = readCombatState(character.combat_state_json)): CombatSlot[] {
 return [...(level>0&&hasPsionicSorcery(character,spellId)?[{id:'psionic:'+spellId,level,total:Math.floor(availableSorceryPoints(character)/level),remaining:Math.floor(availableSorceryPoints(character)/level),pact:false,psionicSorcery:true as const}]:[]),...(spellId==='darkness'&&hasShadowDarkness(character)?[{id:'shadow:darkness',level:2,total:Math.floor(availableSorceryPoints(character)/2),remaining:Math.floor(availableSorceryPoints(character)/2),pact:false,shadowDarkness:true as const}]:[]),...wizardCastOptions(character,spellId,combat).map(option=>({id:`wizard:${option.mode}`,level:option.level,total:1,remaining:1,pact:false,wizardCasting:option.mode})),...combatSlots(character,level,combat)];
}
export function combatSlotAvailability(slot: CombatSlot, zh: boolean) {
  if (slot.wizardCasting === 'mastery') return zh ? '不限次' : 'At will';
  const uses = `${slot.remaining}/${slot.total}`;
  return slot.remaining === 0 ? `${uses}${zh ? '（用尽）' : ' (Expended)'}` : uses;
}
export function spendCombatSlot(slot: CombatSlot): CharacterAction {
  return slot.pact ? { type: 'spendSpellSlot', pool: 'pact' } : { type: 'spendSpellSlot', pool: slot.created ? 'created' : 'regular', level: slot.level };
}
type CastOptions = Omit<Extract<ClassCombatSelection, { ability: 'cast-spell' }>, 'ability' | 'spellId' | 'pool' | 'slotLevel'> & { slot?: CombatSlot };
export function castCombatSpell(character: CharacterRecord, spellId: string, options: CastOptions = {}): CharacterAction {
  const { slot, ...choices } = options;
  return { type: 'resolveClassAction', expectedRevision: character.revision!, requestId: crypto.randomUUID(),
    selection: { ability: 'cast-spell', spellId, ...(slot ? slot.psionicSorcery ? {psionicSorcery:true as const,slotLevel:slot.level} : slot.shadowDarkness ? {shadowDarkness:true as const,slotLevel:2} : slot.wizardCasting ? {wizardCasting:slot.wizardCasting,slotLevel:slot.level} : { pool: combatSlotPool(slot), slotLevel: slot.level } : {}), ...choices, ...(slot?.psionicSorcery||slot?.shadowDarkness?{castingClass:'sorcerer'}:slot?.wizardCasting?{castingClass:'wizard'}:{}) } };
}

export function spellCastCost(cast: SpellCastRecord, zh: boolean) {
  const costs: string[] = [];
  if (cast.pool) {
    const pool = cast.pool === 'regular' ? '' : spellPoolName(cast.pool, zh);
    costs.push(zh ? `1 个 ${cast.castLevel} 环${pool}法术位` : `1 level ${cast.castLevel}${pool ? ` ${pool.toLowerCase()}` : ''} slot`);
  }
  if (cast.sorceryPoints > 0) costs.push(zh ? `${cast.sorceryPoints} 术法点` : `${cast.sorceryPoints} SP`);
  return costs.length ? (zh ? `消耗 ${costs.join('、')}` : `Spent ${costs.join(' and ')}`) : '';
}

export function combatSpellCasts(state: CombatState) {
  const { spellCasts, spellGlyphs, spellSummons, spellFaithfulHounds, spellRolls, spellSaves, spellTwins, sorcerer } = state.classState;
  const casts = new Map(spellCasts.map(cast => [cast.id, cast]));
  for (const { cast } of [...spellRolls, ...spellSaves, ...spellTwins, ...spellSummons, ...spellFaithfulHounds, ...sorcerer.healing]) {
    if (!casts.has(cast.id)) casts.set(cast.id, cast);
  }
  for (const glyph of spellGlyphs) {
    if (!casts.has(glyph.cast.id)) casts.set(glyph.cast.id, glyph.cast);
    if (glyph.state.phase === 'triggered' && glyph.state.released && !casts.has(glyph.state.released.id)) casts.set(glyph.state.released.id, glyph.state.released);
  }
  return [...casts.values()];
}

export function combatResource(character: CharacterRecord, action: CombatAction) {
  if (action.sourceType !== 'feature' || !action.sourceId) return undefined;
  const resources = parseJson<Record<string, CharacterResourceState>>(character.feature_resources_json, {});
  const matches = Object.entries(resources).filter(([, resource]) => resource.sourceId
    && (action.sourceId === resource.sourceId || action.sourceId.startsWith(`${resource.sourceId}-`)));
  if (matches.length !== 1) return undefined;
  const [id, resource] = matches[0];
  return { ...resource, id, remaining: Math.max(0, resource.max - resource.used) };
}
