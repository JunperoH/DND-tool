import {polymorphFormFor} from './polymorph-view-state.js';
import { surgeVisualAdvantage } from './wild-surge-state.js';
import {tranceMinimum} from './trance-order-state.js';
import {resolveBalance} from './restore-balance.js';
import {tidesReady,consumeTides} from './tides-chaos.js';
import {dragonInteractionSchema,dragonInteractionBonus} from './dragon-ancestor.js';
import { activeArmorModel } from './armor-model.js';
import { toolCheckChoiceSchema } from './tool-check-state.js';
import { resolveToolCheck } from './tool-checks.js';
import { favoredEnemyCheck } from './ranger-enemies.js';
import { enemyCheckChoiceSchema } from './ranger-enemy-state.js';
import { hunterTrackingEvidence, hexCheckEvidence, hexTargetCheckMode } from './mark-checks.js';
import { armorDisadvantage } from './armor-rules.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState, type RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatAbilityModifier, combatProficiency, hasCombatFeature, isRaging, wearsHeavyArmor, parseCombatJson } from './combat-character.js';
import { activeConditions } from './conditions.js';
import { SORCERY_POINTS } from './sorcerer-combat.js';
import { currentAbilityCheckResult, abilityCheckOutcome, abilityCheckSchema, markSearchSchema, CHECK_ABILITIES, CHECK_SKILLS, MAX_ABILITY_CHECKS, checkDiceSchema, checkModeSchema, type AbilityCheck } from './ability-check-state.js';

export const MAGICAL_GUIDANCE = 'tcoe2020--sorcerer-magical-guidance';
export const hasMagicalGuidance = (c: CharacterRecord) => hasCombatFeature(c, 'sorcerer', 5, MAGICAL_GUIDANCE) && hasCombatFeature(c, 'sorcerer', 2, 'font-of-magic');
export function cannotMakeCheck(c: CharacterRecord, combat?: CombatState) {
  const conditions = activeConditions(c, combat);
  return (c.current_hp ?? 0) <= 0 || c.life_status === 'dead' || conditions.has('unconscious') || conditions.has('petrified');
}
export const checkLabels = { str: ['力量', 'Strength'], dex: ['敏捷', 'Dexterity'], con: ['体质', 'Constitution'], int: ['智力', 'Intelligence'], wis: ['感知', 'Wisdom'], cha: ['魅力', 'Charisma'] } as const;
export const checkSkillInfo = {
  acrobatics: ['dex', '体操', 'Acrobatics'], 'animal-handling': ['wis', '驯兽', 'Animal Handling'], arcana: ['int', '奥秘', 'Arcana'], athletics: ['str', '运动', 'Athletics'],
  deception: ['cha', '欺瞒', 'Deception'], history: ['int', '历史', 'History'], insight: ['wis', '洞察', 'Insight'], intimidation: ['cha', '威吓', 'Intimidation'], investigation: ['int', '调查', 'Investigation'],
  medicine: ['wis', '医药', 'Medicine'], nature: ['int', '自然', 'Nature'], perception: ['wis', '察觉', 'Perception'], performance: ['cha', '表演', 'Performance'], persuasion: ['cha', '游说', 'Persuasion'],
  religion: ['int', '宗教', 'Religion'], 'sleight-of-hand': ['dex', '巧手', 'Sleight of Hand'], stealth: ['dex', '隐匿', 'Stealth'], survival: ['wis', '求生', 'Survival'],
} as const;
export const rollAbilityCheckSchema = z.object({ ability: z.literal('roll-ability-check'), restoreBalance:z.object({visible:z.literal(true)}).optional(), dragonInteraction:dragonInteractionSchema.optional(), tool: toolCheckChoiceSchema.optional(), favoredEnemy: enemyCheckChoiceSchema.optional(), markSearch: markSearchSchema.optional(), attribute: z.enum(CHECK_ABILITIES), skill: z.enum(CHECK_SKILLS).optional(), context: z.string().trim().max(200).default(''),
  extraBonus: z.number().int().min(-1000).max(1000).default(0), extraReason: z.string().trim().max(200).default(''),
  mode: checkModeSchema.default('normal'), fearSourceVisible: z.boolean().default(false), sightOnly: z.boolean().default(false), sightBased: z.boolean().default(false), hearingOnly: z.boolean().default(false),
  dc: z.number().int().min(1).max(1000).optional(), rolls: checkDiceSchema.optional() });
export const checkSelectionSchemas = [
  z.object({ ability: z.literal('roll-hex-target-check'), castId: z.string().uuid(), target: z.string().trim().min(1).max(100),
    attribute: z.enum(CHECK_ABILITIES), skill: z.enum(CHECK_SKILLS).optional(), targetModifier: z.number().int().min(-1000).max(1000),
    targetCanCheck: z.literal(true), otherMode: z.enum(['normal', 'advantage', 'disadvantage', 'both']).default('normal'), context: z.string().trim().max(200).default(''),
    dc: z.number().int().min(1).max(1000).optional(), rolls: checkDiceSchema.optional() }),
  rollAbilityCheckSchema,
  z.object({ ability: z.literal('ability-check-outcome'), checkId: z.string().uuid(), resultId: z.string().uuid(), outcome: z.enum(['passed', 'failed']), adjudicated: z.literal(true) }),
  z.object({ ability: z.literal('magical-guidance'), checkId: z.string().uuid(), resultId: z.string().uuid(), dieIndex: z.number().int().min(0).max(1), stillResolving: z.literal(true), roll: z.number().int().min(1).max(20).optional() }),
  z.object({ ability: z.literal('close-ability-check'), checkId: z.string().uuid(), resolvedOrCancelled: z.literal(true) }),
] as const;
const schema = z.discriminatedUnion('ability', checkSelectionSchemas);
type Selection = z.infer<typeof schema>;
export const checkFollowups = ['ability-check-outcome', 'close-ability-check'] as const;
export const isCheckBookkeeping = (key: string) => [...checkFollowups, 'flash-of-genius-after', 'wizard-new-day', 'foe-slayer-after', 'close-foe-slayer-roll', 'configure-favored-enemy', 'roll-hex-target-check', 'magical-guidance', 'roll-saving-throw'].includes(key);
export const isCheckSelection = (s: { ability: string }): s is Selection => checkSelectionSchemas.some(def => def.shape.ability.value === s.ability);
const fail = (message: string): never => { throw new CharacterRuntimeError(message); };
const chosen = (dice: number[], mode: AbilityCheck['mode']) => mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
export const checkTotal = (check: Pick<AbilityCheck, 'mode' | 'floor' | 'bonus'>, dice: number[]) => Math.max(check.floor, chosen(dice, check.mode)) + check.bonus;
export function abilityCheckBonus(character: CharacterRecord, attribute: AbilityCheck['attribute'], skill?: typeof CHECK_SKILLS[number]) {
  const polymorph=polymorphFormFor(character);if(polymorph){const beastBonus=skill?polymorph.proficiencies[`skill-${skill}`]:undefined;return {bonus:beastBonus===undefined?combatAbilityModifier(character,attribute):beastBonus-combatAbilityModifier(character,checkSkillInfo[skill!][0])+combatAbilityModifier(character,attribute),floor:1};}
  const snapshot = character.derived?.snapshot;
  const ownProficiency = skill && (snapshot?.skillProficiencies ?? parseCombatJson<string[]>(character.skill_prof_json, [])).includes(skill);
  const shape = readCombatState(character.combat_state_json).classState.druid.shape;
  const beastBonus = skill ? shape?.form.proficiencies[`skill-${skill}`] : undefined;
  const proficient = ownProficiency || beastBonus !== undefined;
  const pb = combatProficiency(character);
  const jack = hasCombatFeature(character, 'bard', 2, 'jack-of-all-trades') ? Math.floor(pb / 2) : 0;
  const remarkable = ['str', 'dex', 'con'].includes(attribute) && hasCombatFeature(character, 'fighter', 7, 'remarkable-athlete') ? Math.ceil(pb / 2) : 0;
  const skillBonus = skill ? snapshot?.skillBonuses[skill] : undefined;
  const baseline = combatAbilityModifier(character, attribute);
  const oldHalf = skill && snapshot?.skillHalfProficiency[skill] ? (snapshot.skillHalfProficiency[skill] === 'up' ? Math.ceil(pb / 2) : Math.floor(pb / 2)) : 0;
  let bonus = skillBonus === undefined ? baseline + (proficient ? pb : Math.max(jack, remarkable))
    : skillBonus - combatAbilityModifier(character, checkSkillInfo[skill!][0]) + baseline + (proficient ? 0 : Math.max(jack, remarkable) - oldHalf);
  if (shape && skill) {
    // The stored snapshot describes the original body; remove its ability modifier
    // before adding the active one. A newly gained proficiency replaces half proficiency.
    const baseScores = snapshot?.abilityScores ?? { ...parseCombatJson<Record<string, number>>(character.ability_scores_json, {}), ...parseCombatJson<Record<string, number>>(character.custom_ability_scores_json, {}) };
    const baseModifier = Math.floor(((baseScores[checkSkillInfo[skill][0]] ?? 10) - 10) / 2);
    const ownBonus = (skillBonus ?? baseModifier + (ownProficiency ? pb : oldHalf)) - baseModifier;
    const proficiencyBonus = ownProficiency ? ownBonus : beastBonus !== undefined ? pb : ownBonus - oldHalf + Math.max(jack, remarkable);
    bonus = Math.max(baseline + proficiencyBonus, beastBonus === undefined ? -Infinity : beastBonus + baseline - combatAbilityModifier(character, checkSkillInfo[skill][0]));
  }
  const reliable = proficient && hasCombatFeature(character, 'rogue', 11, 'reliable-talent');
  const silver = attribute === 'cha' && ['deception', 'persuasion'].includes(skill ?? '') && hasCombatFeature(character, 'bard', 3, 'eloquence--silver-tongue--lvl3');
  return { bonus, floor: reliable || silver ? 10 : 1 };
}
export function abilityCheckSources(character: CharacterRecord, combat: CombatState, attribute: AbilityCheck['attribute'], mode: AbilityCheck['mode'], fearSourceVisible: boolean, skill?: string, markedTracking = false, sightBased = false) {
  const conditions = activeConditions(character, combat);
  const advantage = surgeVisualAdvantage(combat,attribute,skill,sightBased) || tidesReady(character,combat,'check') || (attribute === 'dex' && skill === 'stealth' && activeArmorModel(character, combat)?.model === 'infiltrator') || markedTracking || mode === 'advantage' || (attribute === 'str' && isRaging(character, combat) && !wearsHeavyArmor(character));
  const disadvantage = mode === 'disadvantage' || armorDisadvantage(character, attribute, skill) || conditions.has('poisoned') || (conditions.has('frightened') && fearSourceVisible);
  return {advantage,disadvantage};
}
export function abilityCheckMode(character: CharacterRecord, combat: CombatState, attribute: AbilityCheck['attribute'], mode: AbilityCheck['mode'], fearSourceVisible: boolean, skill?: string, markedTracking = false, sightBased = false) {
  const {advantage,disadvantage}=abilityCheckSources(character,combat,attribute,mode,fearSourceVisible,skill,markedTracking,sightBased);
  return advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
}
export function closeAbilityCheckWindows(combat: CombatState) {
  combat.classState.abilityChecks.forEach(check => { check.opportunity = false; check.geniusOpen = false; });
}
export function rememberAbilityCheck(combat: CombatState, values: z.input<typeof abilityCheckSchema>) {
  closeAbilityCheckWindows(combat);
  const checks = combat.classState.abilityChecks;
  if (checks.length >= MAX_ABILITY_CHECKS) {
    // Keep the active encounter's check available for its initiative result.
    const activeInitiative = combat.initiative?.encounters.find(encounter => encounter.id === combat.initiative?.active);
    const contests = new Set(combat.classState.spellSummons.flatMap(summon => summon.devil?.pending ? [summon.devil.pending.checkId] : []));
    const oldest = checks.findIndex(check => check.id !== activeInitiative?.checkId && !contests.has(check.id));
    if (oldest === -1) fail('Settle an ongoing check before rolling another');
    checks.splice(oldest, 1);
  }
  const entry = abilityCheckSchema.parse({...values, geniusOpen: true});
  if (entry.dc !== null || entry.opponentTotal !== undefined) entry.outcome = abilityCheckOutcome(entry, entry.original.total);
  checks.push(entry);
  return entry;
}
export function recordAbilityCheckHistory(combat: CombatState, check: AbilityCheck, result: AbilityCheck['original'], adjustment: false | 'guidance' | 'genius' = false, adjustmentOf?: string) {
  const raw = chosen(result.dice, check.mode), effective = Math.max(check.floor, raw);
  const d20 = check.mode === 'normal' ? '1d20' : check.mode === 'advantage' ? '2d20kh1' : '2d20kl1';
  const name = adjustment === 'genius' ? '灵光一闪' : adjustment ? '魔法指引' : check.name, nameEn = adjustment === 'genius' ? 'Flash of Genius' : adjustment ? 'Magical Guidance' : check.nameEn;
  const baseBonus = check.bonus - (check.genius?.bonus ?? 0) - (check.dragonInteraction?.bonus ?? 0);
  const rows: RollRecord['rows'] = [{ name: check.name, nameEn: check.nameEn, damageType: '', dice: result.dice, bonus: baseBonus, total: raw + baseBonus }];
  if (check.dragonInteraction) rows.push({name: '龙族先祖 · '+check.dragonInteraction.target, nameEn: 'Dragon Ancestor · '+check.dragonInteraction.target, damageType: '', dice: [], bonus: check.dragonInteraction.bonus, total: check.dragonInteraction.bonus});
  if (effective > raw) rows.push({ name: '特性最低骰值', nameEn: 'Feature die minimum', damageType: '', dice: [], bonus: effective - raw, total: effective - raw });
  if (check.genius) rows.push({name: '灵光一闪', nameEn: 'Flash of Genius', damageType: '', dice: [], bonus: check.genius.bonus, total: check.genius.bonus});
  combat.history = [{ id: result.id, ...(check.genius ? {genius: {...check.genius, baseTotal: result.total-check.genius.bonus, outcome: check.outcome}} : {}), favoredEnemy: check.favoredEnemy, ...(check.favoredEnemy ? {target:check.favoredEnemy.target.target} : {}), ...(check.markEvidence ? { markCheck: check.markEvidence, target: check.markEvidence.target } : {}), ...(adjustment ? { adjustmentOf: adjustmentOf ?? check.original.id } : {}), tool: check.tool, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'check', mode: check.mode,
    critical: false, manual: result.manual, formula: `${check.floor > 1 ? `max(${check.floor}, ${d20})` : d20} ${check.bonus < 0 ? '-' : '+'} ${Math.abs(check.bonus)}`, total: result.total, rows } satisfies RollRecord, ...combat.history].slice(0, 20);
}
export function abilityCheckPlan(character: CharacterRecord, combat: CombatState, selection: z.output<typeof rollAbilityCheckSchema>, contestAdvantage = false) {
  if (selection.tool && (selection.skill || selection.markSearch || selection.favoredEnemy)) fail('Choose a tool check or a skill check; do not add proficiency twice');
  const conditions = activeConditions(character, combat);
  if (cannotMakeCheck(character, combat)) fail('A conscious character is required for this check');
  if ((selection.sightOnly && conditions.has('blinded')) || (selection.hearingOnly && conditions.has('deafened'))) fail('This check automatically fails because its required sense is unavailable');
  if (selection.extraBonus && !selection.extraReason) fail('Describe the extra check modifier');

  const {attribute, skill} = selection;
  const favoredEnemy = favoredEnemyCheck(character, combat, attribute, skill, selection.favoredEnemy);
  const markEvidence = hunterTrackingEvidence(character, combat, attribute, skill, selection.markSearch);
  const sightBased = selection.sightOnly || selection.sightBased;
  const sources = abilityCheckSources(character, combat, attribute, selection.mode, selection.fearSourceVisible, skill, !!markEvidence || !!favoredEnemy, sightBased);
  const advantage = sources.advantage || contestAdvantage;
  const originalMode: AbilityCheck['mode'] = advantage === sources.disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
  if (selection.restoreBalance && originalMode === 'normal') fail('Restore Balance requires actual advantage or disadvantage on this check');

  const toolCheck = selection.tool ? resolveToolCheck(character, combat, attribute, selection.tool) : undefined;
  const base = toolCheck ?? abilityCheckBonus(character, attribute, skill);
  const dragonInteraction = dragonInteractionBonus(character, attribute, skill, selection.dragonInteraction, toolCheck?.tool);
  return {
    originalMode, mode: selection.restoreBalance ? 'normal' as const : originalMode,
    bonus: base.bonus + selection.extraBonus + (dragonInteraction?.bonus ?? 0),
    floor: Math.max(base.floor, tranceMinimum(character, combat)),
    dragonInteraction, tool: toolCheck?.tool, favoredEnemy, markEvidence,
    surgeEyeId: surgeVisualAdvantage(combat, attribute, skill, sightBased) ? combat.classState.sorcerer.surge?.eye?.sourceId : undefined,
  };
}

export function resolveAbilityCheck(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: Selection, requestId: string,
  die: (sides: number) => number, contest?: {opponentTotal: number; advantage: boolean}) {
  const selection = schema.parse(input); let runtime = current;
  let name = '属性检定', nameEn = 'Ability check', summary: string, summaryEn: string;
  if (selection.ability === 'roll-hex-target-check') {
    const evidence = hexCheckEvidence(character, combat, selection.castId, selection.target, selection.attribute);
    const mode = hexTargetCheckMode(selection.attribute, evidence.affectedAbility!, selection.otherMode);
    const dice = selection.rolls ?? Array.from({ length: mode === 'normal' ? 1 : 2 }, () => die(20));
    if (dice.length !== (mode === 'normal' ? 1 : 2) || dice.some(value => !Number.isInteger(value) || value < 1 || value > 20)) fail('Enter the correct raw d20 results for the target check');
    name = `${selection.target} · ${checkLabels[selection.attribute][0]}${selection.skill ? `（${checkSkillInfo[selection.skill][1]}）` : ''}`;
    nameEn = `${selection.target} · ${checkLabels[selection.attribute][1]}${selection.skill ? ` (${checkSkillInfo[selection.skill][2]})` : ''}`;
    const entry = rememberAbilityCheck(combat, { id: requestId, subject: 'target', markEvidence: evidence, name, nameEn, attribute: selection.attribute, skill: selection.skill,
      mode, bonus: selection.targetModifier, floor: 1, dc: selection.dc, context: selection.context, opportunity: false,
      original: { id: requestId, dice, total: checkTotal({ mode, bonus: selection.targetModifier, floor: 1 }, dice), manual: !!selection.rolls } });
    recordAbilityCheckHistory(combat, entry, entry.original);
    summary = `${name}：${entry.original.total}；使用目标加值，${evidence.effect === 'disadvantage' ? 'Hex 检定劣势已参与结算' : '此属性不受 Hex 影响'}`;
    summaryEn = `${nameEn}: ${entry.original.total}; using the target’s modifier, ${evidence.effect === 'disadvantage' ? 'Hex check disadvantage included' : 'this ability is unaffected by Hex'}`;
  } else if (selection.ability === 'roll-ability-check') {
    const {originalMode, ...plan} = abilityCheckPlan(character, combat, selection, contest?.advantage);
    if (selection.restoreBalance && originalMode !== 'normal') {
      resolveBalance(character,current,combat,{ability:'restore-balance',target:character.name,kind:'check',context:selection.context||`${selection.attribute}${selection.skill?` (${selection.skill})`:''}`,feet:0,visible:true,beforeRoll:true,originalMode,targetNotCharmer:true},requestId,die);
    }
    const {mode, tool} = plan;
    const dice = selection.rolls ?? Array.from({ length: mode === 'normal' ? 1 : 2 }, () => die(20));
    if (dice.length !== (mode === 'normal' ? 1 : 2)) fail('Enter the correct number of d20 results for this check mode');
    name = selection.skill ? `${checkLabels[selection.attribute][0]}（${checkSkillInfo[selection.skill][1]}）` : checkLabels[selection.attribute][0];
    nameEn = selection.skill ? `${checkLabels[selection.attribute][1]} (${checkSkillInfo[selection.skill][2]})` : checkLabels[selection.attribute][1];
    if (tool) { name += `（${tool.name}）`; nameEn += ` (${tool.nameEn})`; }
    const entry = rememberAbilityCheck(combat, { id: requestId, subject: 'self', ...plan, restoreBalanceId:selection.restoreBalance?requestId:undefined, name, nameEn, attribute: selection.attribute, skill: selection.skill, dc: selection.dc,
      context: selection.context, extraReason: selection.extraReason, opponentTotal: contest?.opponentTotal,
      original: { id: requestId, dice, total: checkTotal(plan, dice), manual: !!selection.rolls } });
    if(selection.restoreBalance){const balance=combat.classState.sorcerer.balance!.records.find(r=>r.id===requestId)!;balance.roll=dice[0];balance.manual=!!selection.rolls;balance.applied=true;balance.linkedCheckId=entry.id;}
    consumeTides(character,combat,'check',requestId);
    recordAbilityCheckHistory(combat, entry, entry.original);
    summary = `${name}：${entry.original.total}${entry.dc ? ` / DC ${entry.dc}` : '；等待裁定成功或失败'}`;
    summaryEn = `${nameEn}: ${entry.original.total}${entry.dc ? ` / DC ${entry.dc}` : '; awaiting success or failure adjudication'}`;
  } else {
    const check = combat.classState.abilityChecks.find(entry => entry.id === selection.checkId) ?? fail('This ability check record is unavailable');
    if (selection.ability === 'close-ability-check') {
      if (combat.classState.spellSummons.some(summon => summon.devil?.pending?.checkId === check.id))
        fail('Settle this check in the active Infernal Calling contest');
      combat.classState.abilityChecks = combat.classState.abilityChecks.filter(entry => entry !== check);
      summary = '已关闭检定记录，不退还术法点'; summaryEn = 'Ability check record closed without refunding sorcery points';
    } else {
      const result = currentAbilityCheckResult(check);
      if (result.id !== selection.resultId) fail('Use the current result of this ability check');
      if (selection.ability === 'ability-check-outcome') {
        if (check.dc !== null || check.outcome !== 'pending') fail('This check already has an adjudicated result');
        check.outcome = selection.outcome;
        if (check.genius) {
          check.genius.outcome = selection.outcome;
          const stored = combat.history.find(entry => entry.id === result.id);
          if (stored?.genius) stored.genius.outcome = selection.outcome;
        }
        summary = `本次检定已裁定${selection.outcome === 'passed' ? '成功' : '失败'}`; summaryEn = `Check adjudicated ${selection.outcome}`;
      } else {
        if (check.subject === 'target') fail('Magical Guidance cannot reroll another creature’s check');
        if (!hasMagicalGuidance(character)) fail('Magical Guidance requires the selected sorcerer level 5 feature and Font of Magic');
        if (cannotMakeCheck(character, combat)) fail('Magical Guidance requires a conscious character');
        if (!check.opportunity || check.outcome !== 'failed' || check.guidance) fail('Use Magical Guidance once while resolving this failed check');
        if (selection.dieIndex >= result.dice.length) fail('Choose an existing d20 to reroll');
        const rolled = selection.roll ?? die(20);
        if (!Number.isInteger(rolled) || rolled < 1 || rolled > 20) fail('Invalid replacement d20');
        runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: SORCERY_POINTS });
        const dice = result.dice.map((value, index) => index === selection.dieIndex ? rolled : value);
        check.guidance = { id: requestId, dieIndex: selection.dieIndex, dice, total: checkTotal(check, dice), manual: selection.roll !== undefined };
        check.outcome = abilityCheckOutcome(check, check.guidance.total);
        check.geniusResult = null;
        if (check.genius) { check.genius.baseTotal = check.guidance.total - check.genius.bonus; check.genius.outcome = check.outcome; }
        recordAbilityCheckHistory(combat, check, check.guidance, 'guidance', result.id);
        name = '魔法指引'; nameEn = 'Magical Guidance';
        summary = `消耗 1 术法点；第 ${selection.dieIndex + 1} 颗 d20：${result.dice[selection.dieIndex]} → ${rolled}；合计 ${result.total} → ${check.guidance.total}，必须使用新结果`;
        summaryEn = `Spent 1 sorcery point; d20 ${selection.dieIndex + 1}: ${result.dice[selection.dieIndex]} → ${rolled}; total ${result.total} → ${check.guidance.total}; must use the new result`;
      }
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
