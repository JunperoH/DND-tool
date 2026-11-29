import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { advanceWildShapeLife, applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatAbilityModifier, combatPactLevel } from './combat-character.js';
import type { GlyphInscription, StoredGlyphSpell } from './spell-glyph-state.js';
import type { spellGlyphRecordSchema } from './spell-glyph-record.js';
import { glyphPlacementChoice, glyphPlacementReceipt, glyphSummonFormation, spellGlyphPlacementKind } from './spell-glyph-placement.js';
import { spellCastRecordSchema } from './spell-cast-state.js';
import { glyphSpellTargetings, preparedGlyphSources, type GlyphSpellRules } from './spell-glyph-options.js';
import { rememberSpellCast } from './spell-cast-history.js';
import { spellCastingSaveDC, spellSavingThrow } from './spell-save-rules.js';
import { openSpellRolls } from './spell-rolls.js';
import { openSpellSaves } from './spell-saves.js';
import { openSpellHealing } from './spell-healing.js';
import { planSpellTempHp, reconcileSpellTempHp } from './spell-temp-hp.js';
import type { SpellData } from '../src/engine/types.js';
import { advanceCombatTime } from './combat-time.js';
import { isDemonSpell } from './spell-summon-state.js';
import { startSpellSummon } from './spell-summons.js';
import { startSpellWard } from './spell-wards.js';
import { startSpellFaithfulHound } from './spell-faithful-hound.js';
import { faithfulHoundSpellId } from './spell-faithful-hound-options.js';

const reference = {castId: z.string().uuid()};
const name = z.string().trim().min(1).max(100);
export const spellGlyphSelections = [
  z.object({ability: z.literal('spell-glyph-trigger'), ...reference, target: name, triggerOccurred: z.literal(true),
    affected: z.array(name).max(40).optional()}),
  z.object({ability: z.literal('spell-glyph-place'), ...reference, placement: glyphPlacementChoice}),
  z.object({ability: z.literal('spell-glyph-end'), ...reference, reason: z.enum(['moved', 'dispelled']), confirmed: z.literal(true)}),
  z.object({ability: z.literal('spell-glyph-time'), ...reference, seconds: z.number().int().min(1).max(86400), elapsedConfirmed: z.literal(true)}),
  z.object({ability: z.literal('spell-glyph-close'), ...reference, resolvedOrCancelled: z.literal(true)}),
] as const;
const glyphSelectionSchema = z.discriminatedUnion('ability', spellGlyphSelections);
type GlyphSelection = z.input<typeof glyphSelectionSchema>;
export const spellGlyphFollowups = spellGlyphSelections.map(schema => schema.shape.ability.value);
export const isSpellGlyphSelection = (selection: {ability: string}): selection is GlyphSelection => spellGlyphFollowups.some(key => key === selection.ability);

function fail(message: string): never { throw new CharacterRuntimeError(message); }

export function prepareStoredGlyph(character: CharacterRecord, combat: CombatState, inscription: GlyphInscription, glyphLevel: number, rules?: GlyphSpellRules): StoredGlyphSpell | undefined {
  if (inscription.kind !== 'stored') return;
  const choice = inscription.spell;
  if (choice.spellId === faithfulHoundSpellId && !choice.faithfulHoundPassword)
    fail('Choose the Faithful Hound password when storing the spell');
  if (choice.spellId !== faithfulHoundSpellId && choice.faithfulHoundPassword)
    fail('Only Faithful Hound needs a password');
  const data = rules?.spell(choice.spellId);
  const known = character.spells.find(row => row.spell_id === choice.spellId);
  if (!known || !data || !data.level || data.level > choice.slotLevel || choice.slotLevel > glyphLevel)
    fail('Choose a prepared spell and a slot no higher than the Glyph of Warding slot');
  const definition = {...known, level: data.level, range: data.range, casting_time: data.casting_time, desc_en: data.desc_en, dc_json: data.dc_json};
  if (!glyphSpellTargetings(definition).includes(choice.targeting)) fail('A glyph can only store a spell that targets one creature or an area');
  if (!preparedGlyphSources(character, combat, definition, rules).includes(choice.castingClass)) fail('The stored spell must be available and prepared for its chosen casting class');
  const stats = spellCastingSaveDC(character, choice.castingClass);
  if (!stats) fail('Choose a casting source for the stored spell');
  if (choice.pool === 'pact' && combatPactLevel(character) !== choice.slotLevel) fail('Stored spell pact slot level does not match');
  return {...choice, name: data.name_zh || data.name_en, nameEn: data.name_en, baseLevel: data.level,
    caster: {level: character.level, ...stats, modifier: combatAbilityModifier(character, stats.castingAbility)}};
}

const properties = (spell: SpellData) => ({castingTime: spell.casting_time ?? '', range: spell.range ?? '',
  duration: spell.duration ?? '', components: spell.components ?? null, material: spell.material ?? null, concentration: !!spell.concentration});
const targets = (names: string[]) => ({targets: names.map(name => ({name, metamagic: false})),
  eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false});
function fixedDurationSeconds(duration: string) {
  const match = /^(\d+)\s+(round|minute|hour|day)s?\.?$/i.exec(duration.trim());
  const units: Record<string, number> = {round: 6, minute: 60, hour: 3600, day: 86400};
  return match ? Number(match[1]) * units[match[2].toLowerCase()] : undefined;
}

export function resolveSpellGlyph(character: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState, input: GlyphSelection,
  requestId: string, die: (sides: number) => number, rules?: GlyphSpellRules) {
  const selection = glyphSelectionSchema.parse(input);
  const record = combat.classState.spellGlyphs.find(row => row.cast.id === selection.castId);
  if (!record) fail('Choose a recorded Glyph of Warding');
  const {cast, inscription} = record;
  if (selection.ability === 'spell-glyph-time') {
    if (record.state.phase !== 'triggered' || !record.state.remainingSeconds) fail('This stored effect has no remaining time');
    advanceCombatTime(combat, selection.seconds);
    return {runtime: reconcileSpellTempHp(combat, advanceWildShapeLife(runtime, selection.seconds)), name: cast.name, nameEn: cast.nameEn,
      summary: `已推进 ${selection.seconds} 秒游戏时间`, summaryEn: `Advanced ${selection.seconds} seconds of game time`};
  }
  if (selection.ability === 'spell-glyph-close') {
    if (record.state.phase === 'inscribed') fail('Trigger or end the glyph before closing its record');
    if (record.state.phase === 'awaiting-placement') fail('Place the released glyph effect before closing its record');
    if (record.state.phase === 'triggered' && record.state.remainingSeconds) fail('Keep this glyph record until its stored effect ends');
    combat.classState.spellGlyphs = combat.classState.spellGlyphs.filter(row => row !== record);
    return {runtime, name: cast.name, nameEn: cast.nameEn, summary: '已关闭刻纹记录', summaryEn: 'Glyph record closed'};
  }
  const saved = record.savedSpell, spell = saved && rules?.spell(saved.spellId);
  if (selection.ability === 'spell-glyph-place') {
    const state = record.state;
    if (state.phase !== 'awaiting-placement' || !saved || !spell) fail('This glyph has no effect awaiting placement');
    if ((state.kind === 'summon') !== !!selection.placement.summoned) fail('Name the actual creature or group summoned by this glyph');
    if (selection.placement.ward && !isDemonSpell(saved.spellId)) fail('This stored spell cannot draw a protective circle');
    if (selection.placement.devil && saved.spellId !== 'infernal-calling') fail('Only Infernal Calling validates a devil and talisman');
    const placement = glyphPlacementReceipt.parse({...selection.placement, kind: state.kind, formation: state.formation});
    const affected = placement.summoned ? [placement.summoned] : placement.kind === 'weapon' ? [state.target] : [];
    return releaseStoredGlyph(character, runtime, combat, record, saved, spell, state.target, affected, requestId, die, placement);
  }
  if (record.state.phase !== 'inscribed') fail('This glyph has already triggered or ended');
  if (selection.ability === 'spell-glyph-end') {
    if (selection.reason === 'moved' && inscription.medium !== 'object') fail('Only moving an inscribed object can break a glyph this way');
    record.state = {phase: 'ended', reason: selection.reason};
    return {runtime, name: cast.name, nameEn: cast.nameEn, summary: '守卫刻纹已结束', summaryEn: 'Glyph of Warding ended'};
  }
  const hit = selection.affected ?? [selection.target];
  if (new Set(hit.map(name => name.toLowerCase())).size !== hit.length) fail('List each affected creature once');
  if (inscription.kind === 'runes') {
    const spell = rules?.spell('glyph-of-warding');
    if (!spell) fail('Glyph of Warding rules are unavailable');
    if (hit.length) {
      openSpellSaves(character, combat, spell, cast, targets(hit));
      openSpellRolls(character, combat, spell, cast);
    }
    record.state = {phase: 'triggered', target: selection.target};
    return {runtime, name: cast.name, nameEn: cast.nameEn, summary: '爆炸符文已触发', summaryEn: 'Explosive runes triggered'};
  }
  if (!saved || !spell) fail('The stored spell rules are unavailable');
  const placement = spellGlyphPlacementKind(saved.spellId);
  if (placement) {
    if (selection.affected?.length) fail('Place the summoned creature, trap, or object before confirming its actual effects');
    const formation = glyphSummonFormation(saved.spellId, saved.slotLevel, die);
    record.state = {phase: 'awaiting-placement', target: selection.target, kind: placement, formation};
    if (formation?.die !== undefined) {
      const rolled = formation.die;
      const roll: RollRecord = {
        id: requestId, name: `${saved.name} · 召唤数量`, nameEn: `${saved.nameEn} · number summoned`,
        sourceActionId: `spell:${saved.spellId}`, spellLevel: saved.slotLevel, target: selection.target,
        at: new Date().toISOString(), kind: 'attack', purpose: 'check', mode: 'normal', critical: false, manual: false,
        formula: '1d6', total: rolled, rows: [{name: '召唤数量', nameEn: 'Number summoned', damageType: '', dice: [rolled], bonus: 0, total: rolled}],
      };
      combat.history = [roll, ...combat.history].slice(0, 20);
    }
    return {runtime, name: cast.name, nameEn: cast.nameEn, summary: `已触发，等待在 ${selection.target} 附近放置`,
      summaryEn: `Triggered. Awaiting placement near ${selection.target}`};
  }
  if (saved.targeting === 'creature' && (hit.length !== 1 || hit[0] !== selection.target)) fail('The stored spell targets only the creature that triggered the glyph');
  return releaseStoredGlyph(character, runtime, combat, record, saved, spell, selection.target, hit, requestId, die);
}

function releaseStoredGlyph(character: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState, record: z.infer<typeof spellGlyphRecordSchema>,
  saved: StoredGlyphSpell, spell: SpellData, target: string, affected: string[], requestId: string, die: (sides: number) => number,
  placement?: z.infer<typeof glyphPlacementReceipt>) {
  const {cast} = record;
  const original = properties(spell);
  const released = spellCastRecordSchema.parse({id: requestId, at: new Date().toISOString(), turn: combat.classState.turn,
    spellId: saved.spellId, name: saved.name, nameEn: saved.nameEn, castingClass: saved.castingClass, availableSources: [saved.castingClass],
    baseLevel: saved.baseLevel, castLevel: saved.slotLevel, pool: null, metamagic: null, sorceryPoints: 0, original,
    effective: {...original, concentration: false, duration: original.duration.replace(/^concentration,?\s*(?:up to\s+)?/i, '')},
    glyphRelease: {glyphId: cast.id, target, targeting: placement ? 'placement' : saved.targeting, caster: saved.caster, placement},
    prismaticSpray: saved.spellId === 'prismatic-spray' ? true : undefined});
  if (!startSpellWard(character, combat, spell, released) &&
      !startSpellFaithfulHound(character,combat,released,undefined,saved.faithfulHoundPassword)) {
    if (!startSpellSummon(character, combat, released, die) && spellSavingThrow(spell))
      openSpellSaves(character, combat, spell, released, targets(affected), affected.length === 0);
    openSpellRolls(character, combat, spell, released);
  }
  openSpellHealing(character, combat, released);
  runtime = planSpellTempHp(character, combat, reconcileSpellTempHp(combat, runtime), released,
    saved.spellId === 'heroism' ? {target: target === character.name ? 'self' : 'other'} : undefined, die);
  rememberSpellCast(character, combat, released);
  record.state = {phase: 'triggered', target, released,
    remainingSeconds: original.concentration || placement ? fixedDurationSeconds(released.effective.duration) : undefined};
  return {runtime, name: cast.name, nameEn: cast.nameEn, summary: `刻纹释放${released.name} · ${target}`, summaryEn: `Glyph released ${released.nameEn} · ${target}`};
}

export function spendStoredGlyphSlot(runtime: CharacterRuntimeState, stored: StoredGlyphSpell) {
  return stored.pool === 'pact' ? applyCharacterRuntimeAction(runtime, {type: 'spendSpellSlot', pool: 'pact'})
    : applyCharacterRuntimeAction(runtime, {type: 'spendSpellSlot', pool: stored.pool, level: stored.slotLevel});
}
