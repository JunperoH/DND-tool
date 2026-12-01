import {polymorphFormFor,originalPolymorphCharacter} from './polymorph-view-state.js';
import {veilSelfActive} from './surge-veil-state.js';
import {endSurgePlant} from './wild-surge-state.js';
import {tidesReady} from './tides-chaos.js';
import { availableGlimmer } from './infiltrator-glimmer.js';
import { OTHERWORLDLY_WINGS, ownsSorcererOriginFeature } from './sorcerer-origin.js';
import { reconcileTargetMark } from './target-marks.js';
import { setConcentration } from './concentration.js';
import { armorDisadvantage } from './armor-rules.js';
import { reconcileCreation } from './creation-state.js';
import type { CharacterRecord } from './character-document.js';
import { inspectCombatState, type CombatState } from './combat.js';
import { hasCombatFeature } from './combat-character.js';
import type { Condition, SelfEffect } from './effect-state.js';
import { reconcileGlamourConcentration } from './glamour-state.js';

const incapacitating: Condition[] = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'];
const autoFailure: Condition[] = ['paralyzed', 'petrified', 'stunned', 'unconscious'];
export function permanentImmunities(character: CharacterRecord) {
  if(polymorphFormFor(character)||inspectCombatState(character.combat_state_json).classState.polymorph)return {poison:false,disease:false};
  const purity = hasCombatFeature(character, 'monk', 10, 'purity-of-body');
  return { poison: purity, disease: purity || hasCombatFeature(character, 'paladin', 3, 'divine-health') };
}
/** Existing poisons/diseases remain recorded while petrified and resume after
 * it ends. Do not delete their source just because its conditions are suspended. */
export function effectiveSelfEffects(character: CharacterRecord, combat = inspectCombatState(character.combat_state_json)) {
  const immune = permanentImmunities(character);
  const base = combat.selfEffects.filter((effect) => !(effect.alcoholIntoxication&&(combat.classState.sorcerer.surge?.alcohol?.seconds??0)>0) && !(effect.kind === 'poison' && immune.poison) && !(effect.kind === 'disease' && immune.disease));
  const formImmunities = polymorphFormFor(character)?.conditionImmunities ?? combat.classState.polymorph?.form.conditionImmunities ?? combat.classState.druid.shape?.form.conditionImmunities ?? [];
  const petrified = !formImmunities.includes('petrified') && base.some((effect) => effect.conditions.includes('petrified'));
  return base.filter((effect) => !petrified || !['poison', 'disease'].includes(effect.kind) || effect.conditions.includes('petrified'))
    .map((effect) => ({ ...effect, conditions: effect.conditions.filter((condition) => !formImmunities.includes(condition) && !(condition === 'poisoned' && (immune.poison || petrified))) }));
}
export function activeConditions(character: CharacterRecord, combat = inspectCombatState(character.combat_state_json)): Set<Condition> {
  const result = new Set(effectiveSelfEffects(character, combat).flatMap((effect) => effect.conditions));
  if ((character.current_hp ?? character.max_hp ?? 0) <= 0 || character.life_status === 'dead') result.add('unconscious');
  if (combat.classState.monk.emptyBodyRounds > 0 && hasCombatFeature(character, 'monk', 18, 'empty-body')) result.add('invisible');
  if(combat.classState.sorcerer.surge?.plant?.active)result.add('incapacitated');
  if(veilSelfActive(combat)||(combat.classState.sorcerer.surge?.invisibility?.seconds??0)>0)result.add('invisible');
  if (incapacitating.some((condition) => result.has(condition))) result.add('incapacitated');
  return result;
}
export const cannotAct = (character: CharacterRecord, combat?: CombatState) => activeConditions(character, combat).has('incapacitated');
export function automaticallyFailsSave(character: CharacterRecord, save: string, combat?: CombatState) {
  const conditions = activeConditions(character, combat);
  return ['str', 'dex'].includes(save) && autoFailure.some((condition) => conditions.has(condition));
}
export function conditionImmunities(character: CharacterRecord, combat?: CombatState) {
  const immune = permanentImmunities(character);
  const petrified = activeConditions(character, combat).has('petrified');
  return { poison: immune.poison || petrified, disease: immune.disease || petrified };
}
export function applyConditionConsequences(character: CharacterRecord, combat: CombatState) {
  const source=originalPolymorphCharacter(character);
  if((character.current_hp??character.max_hp??0)<=0||character.life_status==='dead')endSurgePlant(combat,'zero-hp');
  const conditions = activeConditions(character, combat);
  if(!ownsSorcererOriginFeature(source,'aberrant-mind',14,'aberrant-mind--revelation-in-flesh--lvl14'))for(const form of combat.classState.sorcerer.flesh??[])form.remaining=0;
  const speech=combat.classState.sorcerer.speech;
  if(speech&&!speech.ended&&(conditions.has('incapacitated')||!ownsSorcererOriginFeature(source,'aberrant-mind',1,'aberrant-mind--telepathic-speech--lvl1'))){speech.remaining=0;speech.ended=conditions.has('incapacitated')?'incapacitated':'source-lost';}
  const umbral=combat.classState.sorcerer.umbral;
  if(umbral&&!umbral.ended&&(conditions.has('incapacitated')||!ownsSorcererOriginFeature(source,'shadow-magic',18,'shadow-magic--umbral-form--lvl18'))){umbral.remaining=0;umbral.ended=conditions.has('incapacitated')?'incapacitated':'source-lost';}
  if(conditions.has('incapacitated')||!ownsSorcererOriginFeature(source,'storm-sorcery',1,'storm-sorcery--tempestuous-magic--lvl1'))combat.classState.sorcerer.tempestuousWindow=undefined;
  if(combat.classState.sorcerer.stormGuide&&!ownsSorcererOriginFeature(source,'storm-sorcery',6,'storm-sorcery--storm-guide--lvl6'))combat.classState.sorcerer.stormGuide=undefined;
  if(combat.classState.sorcerer.presence?.aura&&!combat.classState.sorcerer.presence.aura.ended&&!ownsSorcererOriginFeature(source,'draconic',18,'draconic-presence'))setConcentration(combat,'');
  if(combat.classState.sorcerer.dragonWings&&!ownsSorcererOriginFeature(source,'draconic',14,'dragon-wings')){
    combat.classState.sorcerer.dragonWings=undefined;
    combat.classState.events=[{id:crypto.randomUUID(),at:new Date().toISOString(),name:'龙翼来源失效',nameEn:'Dragon Wings source unavailable',summary:'龙族血脉或龙翼特性已移除。',summaryEn:'Draconic Bloodline or the Dragon Wings feature was removed.'},...combat.classState.events].slice(0,20);
  }
  if (combat.classState.sorcerer.wings && (conditions.has('incapacitated') || !ownsSorcererOriginFeature(source, 'divine-soul', 14, OTHERWORLDLY_WINGS))) {
    combat.classState.sorcerer.wings = null;
    combat.classState.events = [{ id: crypto.randomUUID(), at: new Date().toISOString(), name: '神圣之翼结束', nameEn: 'Otherworldly Wings ended',
      summary: conditions.has('incapacitated') ? '失能或死亡，神圣之翼消失。' : '神圣之翼的职业来源已失效。',
      summaryEn: conditions.has('incapacitated') ? 'Incapacitation or death ended your wings.' : 'The class source for Otherworldly Wings is no longer available.' }, ...combat.classState.events].slice(0, 20);
  }
  if (conditions.has('incapacitated')) {
    if (combat.classState.attacks.action) combat.classState.attacks.action.expired = true;
    if (combat.classState.attacks.magic) combat.classState.attacks.magic.expired = true;
    if (combat.classState.attacks.priest) combat.classState.attacks.priest.expired = true;
    if (combat.classState.twoWeapon) combat.classState.twoWeapon.expired = true;
    combat.classState.bard.countercharmEnds = 0;
    setConcentration(combat, '');
    combat.classState.monk.dodge = false;
    combat.classState.monk.sequence = null;
    combat.classState.monk.missile = null;
  }
  if (conditions.has('unconscious')) combat.classState.effects.rage = null;
  reconcileGlamourConcentration(combat, conditions.has('incapacitated'));
  reconcileCreation(combat, character.life_status === 'dead');
  reconcileTargetMark(character, combat);
  if (conditions.has('grappled') || conditions.has('restrained')) combat.classState.monk.dodge = false;
}
export function advanceSelfEffects(combat: CombatState, boundary: 'start-own-turn' | 'end-own-turn') {
  combat.selfEffects = combat.selfEffects.filter((effect) => !effect.expiry || effect.expiry.boundary !== boundary || --effect.expiry.remaining > 0);
}
export function isSpellEffect(effect: SelfEffect) { return effect.kind === 'spell' || effect.fromSpell; }
export function curableSelfEffects(combat: CombatState) { return combat.selfEffects.filter((effect) => effect.kind === 'disease' || effect.kind === 'poison'); }
export function restorativeEffects(character: CharacterRecord, combat: CombatState, ability: 'stillness-of-mind' | 'cleansing-touch') {
  return ability === 'cleansing-touch' ? combat.selfEffects.filter(isSpellEffect)
    : effectiveSelfEffects(character, combat).filter((effect) => effect.conditions.includes('charmed') || effect.conditions.includes('frightened'));
}
export function attackConditionMode(character: CharacterRecord, combat: CombatState, input: 'normal' | 'advantage' | 'disadvantage', reckless: boolean,
  context: { attackTarget?: {target: string; creature: boolean}; attribute?: string; fearSourceVisible?: boolean; ignoreInvisibility?: boolean; advantage?: boolean; disadvantage?: boolean } = {}) {
  const conditions = activeConditions(character, combat);
  const advantage = tidesReady(character,combat,'attack') || input === 'advantage' || !!(context.attackTarget && availableGlimmer(combat, context.attackTarget.target, context.attackTarget.creature)) || reckless || !!context.advantage || (conditions.has('invisible') && !context.ignoreInvisibility);
  const conditionDisadvantage = (['blinded', 'poisoned', 'prone', 'restrained'] as const).some((condition) => conditions.has(condition))
    || (conditions.has('frightened') && context.fearSourceVisible);
  const armorPenalty = armorDisadvantage(character, context.attribute);
  const disadvantage = input === 'disadvantage' || conditionDisadvantage || !!context.disadvantage || armorPenalty;
  return { mode: advantage === disadvantage ? 'normal' as const : advantage ? 'advantage' as const : 'disadvantage' as const, conditionDisadvantage, armorPenalty,
    invisibleAdvantage: conditions.has('invisible') && !context.ignoreInvisibility };
}
