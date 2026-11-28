import {isClockworkSpell} from '../shared/clockwork-spells.js';
import {isPsionicSpell} from '../shared/psionic-spells.js';
import {hasShadowDarkness} from '../shared/shadow-magic.js';
import type { Database } from 'sql.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { readCombatState } from '../shared/combat.js';
import { classLevel } from '../shared/combat-character.js';
import { DIVINE_MAGIC, DIVINE_AFFINITY_SPELLS, divineAffinityOwner, ownsSorcererOriginFeature } from '../shared/sorcerer-origin.js';
import { advanceSorcererLearning, initialSorcererLearning, type SorcererKnowledge } from '../shared/sorcerer-learning.js';
import { queryAll, queryOne } from './db.js';
import { CharacterRuntimeError } from '../shared/character-runtime.js';
import { getSingleClassSlots } from '../src/engine/spell-slots.js';
import type { ClassData } from '../src/engine/types.js';

export function sorcererSpellReview(character: CharacterRecord, rules: Database) {
  const classes = character.classes.length ? character.classes : [
    { class_id: character.class_id ?? '', subclass_id: character.subclass_id, level: character.level },
  ];
  const casters = classes.flatMap(entry => {
    const data = queryOne(rules, 'SELECT * FROM classes WHERE id=?', [entry.class_id]);
    if (!data) return [];
    const slots = getSingleClassSlots(data as unknown as ClassData, entry.level, entry.subclass_id ?? undefined);
    return [{ ...entry, maxSpellLevel: slots.reduce((max, count, index) => count > 0 ? index + 1 : max, 0) }];
  });
  const divine = ownsSorcererOriginFeature(character, 'divine-soul', 1, DIVINE_MAGIC);
  return character.spells.flatMap(spell => {
    const id = spell.spell_id;
    if (spell.casting_origin === 'feature' || spell.grant_owner_id || isPsionicSpell(character, id)
      || isClockworkSpell(character, id) || (id === 'darkness' && hasShadowDarkness(character))) return [];
    const level = Number(queryOne(rules, 'SELECT level FROM spells WHERE id=?', [id])?.level);
    if (!level) return [];
    const listed = new Set(queryAll(rules, 'SELECT class_id FROM spell_classes WHERE spell_id=?', [id]).map(row => row.class_id));
    if (!listed.has('sorcerer') && !(divine && listed.has('cleric'))) return [];
    const expanded = new Set(queryAll(rules, "SELECT owner_id FROM spell_lists WHERE spell_id=? AND owner_type='subclass' AND access_type='expanded_list'", [id]).map(row => row.owner_id));
    const sources = casters.filter(caster => caster.maxSpellLevel >= level && (
      listed.has(caster.class_id) || expanded.has(caster.subclass_id) ||
      (caster.class_id === 'sorcerer' && divine && listed.has('cleric')) ||
      (['eldritch-knight', 'arcane-trickster'].includes(caster.subclass_id ?? '') && listed.has('wizard'))
    )).map(caster => caster.class_id);
    return [{ spell, sources }];
  });
}

export function planSorcererLearningRepair(character: CharacterRecord, rules: Database, selections: Record<string, string | null>) {
  const candidates = sorcererSpellReview(character, rules);
  if (Object.keys(selections).length !== candidates.length || candidates.some(({ spell, sources }) =>
    !Object.hasOwn(selections, spell.spell_id) ||
    (selections[spell.spell_id] !== null && !sources.includes(selections[spell.spell_id]!)))) {
    throw new CharacterRuntimeError('请为待核对法术选择有效施法职业或移除 / Choose a valid casting source or removal for each spell under review');
  }
  const spells = character.spells.flatMap(spell => {
    if (!Object.hasOwn(selections, spell.spell_id)) return [spell];
    const source = selections[spell.spell_id];
    return source === null ? [] : [{ ...spell, spellcasting_source: source }];
  });
  const { knowledge, review } = sorcererKnowledge({ ...character, spells }, rules);
  const state = initialSorcererLearning(classLevel(character, 'sorcerer'), knowledge, review);
  if (state.review.length) throw new CharacterRuntimeError(state.review[0]);
  return spells;
}

export function sorcererKnowledge(character: CharacterRecord, rules: Database) {
  if (!classLevel(character,'sorcerer')) return {knowledge:[] as SorcererKnowledge[],review:[] as string[],divineAvailable:false,defaultSpell:null};
  const divine = ownsSorcererOriginFeature(character,'divine-soul',1,DIVINE_MAGIC);
  const affinities = character.features.filter(feature=>!feature.is_custom && divineAffinityOwner(feature.feature_id ?? ''));
  const affinity = divine && affinities.length === 1 ? affinities[0].feature_id! : null;
  const defaultSpell = affinity ? DIVINE_AFFINITY_SPELLS[affinity.replace('divine-soul--option--','') as keyof typeof DIVINE_AFFINITY_SPELLS] : null;
  const knowledge: SorcererKnowledge[] = [], review: string[] = [];
  for (const known of character.spells) {
    if(isPsionicSpell(character,known.spell_id)||isClockworkSpell(character,known.spell_id))continue;
    if(known.spell_id==='darkness'&&hasShadowDarkness(character))continue;
    const spell = queryOne(rules,'SELECT level FROM spells WHERE id=?',[known.spell_id]);
    if (!spell || Number(spell.level) === 0) continue;
    const listed = queryAll(rules,'SELECT class_id FROM spell_classes WHERE spell_id=?',[known.spell_id]).map(row=>String(row.class_id));
    const source = known.spellcasting_source?.trim().toLowerCase();
    const gift = !!affinity && known.grant_owner_id === affinity;
    if (source && source !== 'sorcerer') continue;
    if (known.casting_origin === 'feature' && !gift) continue;
    const eligible = listed.includes('sorcerer') || (divine && listed.includes('cleric'));
    if (!source && !gift && character.classes.length > 1) {
      if (eligible) review.push(`法术 ${known.spell_id} 尚未分配施法职业 / Assign a casting class to ${known.spell_id}`);
      continue;
    }
    if (!eligible || (gift && !listed.includes('cleric'))) continue;
    knowledge.push({spell:known.spell_id,minLevel:Math.max(1,Number(spell.level)*2-1),divine:gift});
  }
  return {knowledge,review,divineAvailable:!!affinity,defaultSpell};
}

export function reconcileSorcererLearning(character: CharacterRecord, previous: CharacterRecord | null | undefined, rules: Database, repairing = false) {
  const level = classLevel(character,'sorcerer');
  const saved = readCombatState(previous?.combat_state_json ?? character.combat_state_json).classState.sorcerer.learning;
  if (!level && !saved) return null;
  const current = sorcererKnowledge(character,rules);
  const baseline = previous && classLevel(previous,'sorcerer') > 0 ? sorcererKnowledge(previous,rules) : current;
  const state = saved ?? initialSorcererLearning(previous && classLevel(previous,'sorcerer') > 0 ? classLevel(previous,'sorcerer') : level, baseline.knowledge,baseline.review);
  if(hasShadowDarkness(character))for(const slot of state.slots)if(slot.spell==='darkness'){slot.spell=null;slot.trainedAt=Math.max(3,slot.trainedAt);}
  if (!saved && baseline.defaultSpell && !state.divine) state.divine = {spell:baseline.defaultSpell,trainedAt:state.level};
  if (repairing) {
    if (!saved?.review.length || !previous || level < 1 || level !== classLevel(previous, 'sorcerer')) {
      throw new CharacterRuntimeError('角色当前没有可修复的术士记录 / This character has no Sorcerer record to repair');
    }
    const repaired = initialSorcererLearning(Math.max(level, state.highestLevel), current.knowledge, current.review);
    repaired.level = level;
    repaired.replacedLevels = state.replacedLevels;
    repaired.pendingLevels = state.pendingLevels.filter(at => at <= level);
    repaired.changes = state.changes;
    return advanceSorcererLearning(repaired, level, current.knowledge, current.divineAvailable);
  }
  if (!previous) {
    if (!saved || state.review.length) return state;
    if (current.review.length) throw new CharacterRuntimeError(current.review.join('; '));
    return advanceSorcererLearning(state,level,current.knowledge,current.divineAvailable);
  }
  const before = sorcererKnowledge(previous,rules);
  const unchanged = JSON.stringify(before.knowledge) === JSON.stringify(current.knowledge);
  // Malformed/ambiguous legacy builds remain editable without pretending they have a verified ledger.
  if (state.review.length) {
    if (!unchanged) {
      if (current.review.length || level !== state.level || current.knowledge.some(row=>!previous.spells.some(spell=>spell.spell_id===row.spell)))
        throw new CharacterRuntimeError('请先在原等级保留并分配已有法术，完成来源核对后再升级或换法 / First assign and retain existing spells at the original level; then advance or replace spells');
      const repaired = initialSorcererLearning(state.highestLevel,current.knowledge);
      if (repaired.review.length) throw new CharacterRuntimeError('术士法术数量仍需核对 / The sorcerer spell count still needs review');
      repaired.level=level; repaired.replacedLevels=state.replacedLevels; repaired.pendingLevels=state.pendingLevels; repaired.changes=state.changes;
      return repaired;
    }
    return state;
  }
  if (current.review.length) {
    throw new CharacterRuntimeError(current.review.join('; '));
  }
  return advanceSorcererLearning(state,level,current.knowledge,current.divineAvailable);
}
