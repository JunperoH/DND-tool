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

export function reconcileSorcererLearning(character: CharacterRecord, previous: CharacterRecord | null | undefined, rules: Database) {
  const level = classLevel(character,'sorcerer');
  const saved = readCombatState(previous?.combat_state_json ?? character.combat_state_json).classState.sorcerer.learning;
  if (!level && !saved) return null;
  const current = sorcererKnowledge(character,rules);
  const baseline = previous && classLevel(previous,'sorcerer') > 0 ? sorcererKnowledge(previous,rules) : current;
  const state = saved ?? initialSorcererLearning(previous && classLevel(previous,'sorcerer') > 0 ? classLevel(previous,'sorcerer') : level, baseline.knowledge,baseline.review);
  if(hasShadowDarkness(character))for(const slot of state.slots)if(slot.spell==='darkness'){slot.spell=null;slot.trainedAt=Math.max(3,slot.trainedAt);}
  if (!saved && baseline.defaultSpell && !state.divine) state.divine = {spell:baseline.defaultSpell,trainedAt:state.level};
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
