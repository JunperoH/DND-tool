import {spellVisualTargetAvailable} from './spell-visible-targets.js';
import {surgeSightTargetAvailable} from './surge-sight-target.js';
import { surgeBlocksVerbal } from './wild-surge-state.js';
import {readCombatState} from './combat.js';
import {knowsAdeptMetamagic} from './metamagic-points.js';
import { isMarkSpell, markBaseSeconds } from './target-mark-state.js';
import { saveMetamagicErrors, spellTargetsError } from './spell-save-rules.js';
import type { SpellTargetsChoice } from './spell-save-state.js';
import type { CharacterRecord } from './character-document.js';
import { hasCombatFeature, parseCombatJson } from './combat-character.js';
import { SORCERY_POINTS } from './sorcerer-combat.js';
import type { CastMetamagic, ExtendedSpellMode } from './spell-cast-state.js';
import { spellDamageConversionSchema, type SpellDamageConversion } from './spell-transmutation-state.js';
import { transmutableDamageTypes } from './spell-transmutation.js';
import { spellTwinChoiceSchema, twinEligibility, type SpellTwinChoice } from './spell-twin-choice.js';
import { activeConditions } from './conditions.js';

export const castMetamagicProfiles = {
  twinned: { feature: 'metamagic-twinned-spell', cost: 0, name: '孪生法术', nameEn: 'Twinned Spell' },
  transmuted: { feature: 'tcoe2020--sorcerer-metamagic-transmuted-spell', cost: 1, name: '转化法术', nameEn: 'Transmuted Spell' },
  careful: { feature: 'metamagic-careful-spell', cost: 1, name: '谨慎法术', nameEn: 'Careful Spell' },
  heightened: { feature: 'metamagic-heightened-spell', cost: 3, name: '升阶法术', nameEn: 'Heightened Spell' },
  distant: { feature: 'metamagic-distant-spell', cost: 1, name: '远程法术', nameEn: 'Distant Spell' },
  extended: { feature: 'metamagic-extended-spell', cost: 1, name: '延效法术', nameEn: 'Extended Spell' },
  quickened: { feature: 'metamagic-quickened-spell', cost: 2, name: '瞬发法术', nameEn: 'Quickened Spell' },
  subtle: { feature: 'metamagic-subtle-spell', cost: 1, name: '精妙法术', nameEn: 'Subtle Spell' },
} as const;
const choices = [
  { owner: 'metamagic-1', level: 3, count: 2 },
  { owner: 'metamagic-2', level: 10, count: 1 },
  { owner: 'metamagic-3', level: 17, count: 1 },
] as const;
export const isMetamagicFeature = (id: string) => /^metamagic-(?:[123]|(?:careful|distant|empowered|extended|heightened|quickened|subtle|twinned)-spell)$/.test(id)
  || /^tcoe2020--sorcerer-metamagic-(?:seeking|transmuted)-spell$/.test(id);

/** Legacy feature lists may contain options that were never selected. */
export function knowsMetamagicFeature(character: CharacterRecord, feature: string) {
  if(knowsAdeptMetamagic(character,feature))return true;
  if (!hasCombatFeature(character, 'sorcerer', 3, 'font-of-magic') || !hasCombatFeature(character, 'sorcerer', 3, feature)) return false;
  return choices.some(({ owner, level, count }) => {
    if (!hasCombatFeature(character, 'sorcerer', level, owner)) return false;
    const selected = character.ruleChoices.filter((row) => row.choice_id === `choice--core--metamagic--${level}`
      && row.owner_type === 'class_feature' && row.owner_id === owner && row.class_id === 'sorcerer'
      && row.option_type === 'class_feature' && row.level === level);
    return selected.length <= count && selected.some((row) => row.option_id === feature);
  });
}
export const knowsCastMetamagic = (character: CharacterRecord, option: CastMetamagic) => knowsMetamagicFeature(character, castMetamagicProfiles[option].feature);
export const knowsEmpoweredSpell = (character: CharacterRecord) => knowsMetamagicFeature(character, 'metamagic-empowered-spell');
export const knowsSeekingSpell = (character: CharacterRecord) => knowsMetamagicFeature(character, 'tcoe2020--sorcerer-metamagic-seeking-spell');
export const knownCastMetamagic = (character: CharacterRecord) => (Object.keys(castMetamagicProfiles) as CastMetamagic[]).filter((option) => knowsCastMetamagic(character, option));
export function availableSorceryPoints(character: CharacterRecord) {
  const resource = parseCombatJson<Record<string, { max: number; used: number }>>(character.feature_resources_json, {})[SORCERY_POINTS];
  return Math.max(0, (resource?.max ?? 0) - (resource?.used ?? 0));
}

export const metamagicErrors = {
  surgeVerbal: ['浪涌使你无法说话：需要移除言语成分才能施放', 'Wild Surge prevents speech: remove verbal components before casting'],
  twinMode: ['两个孪生目标仅适用于本次孪生法术。', 'Two twin targets require Twinned Spell for this cast.'],
  twinLevel: ['先选择本次实际施放的法术位。', 'Choose the actual spell slot for this cast.'],
  twinSelf: ['自身射程的法术不能孪生。', 'A spell with a range of Self cannot be twinned.'],
  twinObject: ['此法术可以选择物件；按 2014 官方答疑不适用孪生。', 'This spell can target objects and is ineligible under the 2014 Sage Advice interpretation.'],
  twinMultiple: ['此法术在本次等级或持续期间能影响多个生物，不能孪生。', 'At this level or during its duration, this spell can affect multiple creatures and cannot be twinned.'],
  twinUnknown: ['此法术尚未核对为仅能作用于一个生物，暂不能孪生。', 'This spell has not been verified to affect only one creature; Twinned Spell is unavailable.'],
  twinTargets: ['填写两个不同生物，并确认二者满足射程及法术目标条件。', 'Name two different creatures and confirm both meet the spell’s range and target requirements.'],
  twinCharmed: ['请确认两个目标均未违反当前魅惑限制。', 'Confirm both targets respect your current charmed restriction.'],
  transmutationType: ['此法术没有已识别的可转化伤害类型。', 'This spell has no identified damage type eligible for Transmuted Spell.'],
  transmutationChoice: ['选择该法术可造成的元素伤害，以及另一种转换后的类型。', 'Choose an elemental damage type this spell can deal and a different replacement type.'],
  transmutationMode: ['只有本次使用转化法术时才能替换伤害类型。', 'Damage conversion requires Transmuted Spell for this cast.'],
  ...saveMetamagicErrors,
  source: ['先在角色编辑中选择符合等级的超魔选项。', 'Select an eligible Metamagic option when editing your character.'],
  action: ['瞬发只能用于施法时间为一个动作的法术。', 'Quickened Spell requires a casting time of one action.'],
  range: ['远程需要接触射程或至少 5 尺的明确射程。', 'Distant Spell requires touch or a specified range of at least 5 feet.'],
  durationChoice: ['先确认本次选择持续一小时的效果，再使用延效。', 'Choose a one-hour lasting effect for this cast before applying Extended Spell.'],
  durationMode: ['持续效果选择仅适用于此法术的延效施放。', 'The lasting-effect choice only applies to Extended Spell on a spell with that duration choice.'],
  duration: ['延效需要至少 1 分钟、且未达 24 小时上限的明确时长。', 'Extended Spell requires a specified duration of at least 1 minute and below the 24-hour cap.'],
} as const;
type SpellProperties = { level?: number | null; damage_json?: string | null; dc_json?: string | null; desc_en?: string | null; desc_zh?: string | null; id?: string | number; spell_id?: string; casting_time?: string | null; range?: string | null; duration?: string | null; components?: string | null };
const normalizeDuration = (duration?: string | null) => (duration ?? '').trim().replace(/\.$/, '').trim();
const durationChoiceSpells = new Set(['control-flames', 'mold-earth', 'shape-water']);
/** These spells have both immediate and one-hour modes; the player chooses the effect. */
export function hasExtendedDurationChoice(spell: SpellProperties) {
  return durationChoiceSpells.has(spell.spell_id ?? (typeof spell.id === 'string' ? spell.id : ''))
    && /^Instantaneous or 1 hour \(see below\)$/i.test(normalizeDuration(spell.duration));
}

/** Pure projection shared by the preview and authoritative cast transaction. */
function prepareMetamagic<T extends SpellProperties>(character: CharacterRecord, original: T, option?: CastMetamagic,
  options: { castLevel?: number; twin?: SpellTwinChoice; extendedMode?: ExtendedSpellMode; targets?: SpellTargetsChoice; damageConversion?: Partial<SpellDamageConversion> } = {}):
  { spell: T; cost: number; error: keyof typeof metamagicErrors | null; damageConversion?: SpellDamageConversion; twinTargets?: [string, string] } {
  const { extendedMode, targets, damageConversion, twin, castLevel = original.level ?? 0 } = options;
  const spell = { ...original };
  const spellId = original.spell_id ?? (typeof original.id === 'string' ? original.id : '');
  if (isMarkSpell(spellId) && Number.isInteger(castLevel) && castLevel >= 1 && castLevel <= 9) spell.duration = `Up to ${markBaseSeconds(castLevel) / 3600} hours`;
  const cost = option === 'twinned' ? Math.max(1, castLevel) : option ? castMetamagicProfiles[option].cost : 0;
  let error: keyof typeof metamagicErrors | null = null;
  if (twin && option !== 'twinned') return { spell, cost, error: 'twinMode' };
  if (damageConversion && option !== 'transmuted') return { spell, cost, error: 'transmutationMode' };
  if (extendedMode && (option !== 'extended' || !hasExtendedDurationChoice(original))) return { spell, cost, error: 'durationMode' as const };
  if (!option) return { spell, cost, error: spellTargetsError(character, original, option, targets) };
  if (!knowsCastMetamagic(character, option)) return { spell, cost, error: 'source' as const };
  if (option === 'twinned') {
    const eligibility = twinEligibility(original, castLevel, character.level);
    if (eligibility) return { spell, cost, error: eligibility };
    const parsed = spellTwinChoiceSchema.safeParse(twin);
    if (!parsed.success || targets) return { spell, cost, error: 'twinTargets' };
    if(parsed.data.surgeSight?.some((sight,index)=>sight&&!surgeSightTargetAvailable(character,readCombatState(character.combat_state_json),sight,parsed.data.targets[index])))return {spell,cost,error:'sight'};
    if(parsed.data.targets.some((name,index)=>!spellVisualTargetAvailable(character,readCombatState(character.combat_state_json),original,{name,visual:parsed.data.visual?.[index]??undefined,surgeSight:parsed.data.surgeSight?.[index]??undefined})))return {spell,cost,error:'sight'};
    if (activeConditions(character).has('charmed') && !parsed.data.respectsCharmed) return { spell, cost, error: 'twinCharmed' };
    return { spell, cost, error: null, twinTargets: parsed.data.targets };
  }
  const targetError = spellTargetsError(character, original, option, targets);
  if (targetError) return { spell, cost, error: targetError };
  if (option === 'transmuted') {
    const types = transmutableDamageTypes(original);
    if (!types.length) return { spell, cost, error: 'transmutationType' };
    const parsed = spellDamageConversionSchema.safeParse({ ...damageConversion, from: damageConversion?.from ?? (types.length === 1 ? types[0] : undefined) });
    return parsed.success && types.includes(parsed.data.from)
      ? { spell, cost, error: null, damageConversion: parsed.data } : { spell, cost, error: 'transmutationChoice' };
  }
  if (option === 'quickened') {
    if (!/^1 action$/i.test((spell.casting_time ?? '').trim())) error = 'action';
    else spell.casting_time = '1 bonus action';
  } else if (option === 'distant') {
    const range = (spell.range ?? '').trim();
    const numeric = range.match(/^(\d+(?:\.\d+)?)\s+(feet|foot|miles?)$/i);
    if (/^touch$/i.test(range)) spell.range = '30 feet';
    else if (numeric && Number(numeric[1]) * (/mile/i.test(numeric[2]) ? 5280 : 1) >= 5) {
      spell.range = `${Number(numeric[1]) * 2} ${/mile/i.test(numeric[2]) ? 'miles' : 'feet'}`;
    } else error = 'range';
  } else if (option === 'extended') {
    const conditional = hasExtendedDurationChoice(original);
    if (conditional && !extendedMode) return { spell, cost, error: 'durationChoice' as const };
    const duration = (conditional ? '1 hour' : normalizeDuration(spell.duration)).match(/^(Concentration,\s*up to\s+|Up to\s+)?(\d+)\s+(minutes?|hours?|days?)$/i);
    const seconds = duration ? Number(duration[2]) * (/day/i.test(duration[3]) ? 86400 : /hour/i.test(duration[3]) ? 3600 : 60) : 0;
    if (seconds < 60 || seconds >= 86400) error = 'duration';
    else {
      const extended = Math.min(86400, seconds * 2), hours = extended % 3600 === 0;
      const amount = extended / (hours ? 3600 : 60), unit = hours ? 'hour' : 'minute';
      spell.duration = `${duration![1] ?? ''}${amount} ${unit}${amount === 1 ? '' : 's'}`;
    }
  } else if (option === 'subtle') {
    let components: string[];
    try { const parsed: unknown = JSON.parse(spell.components || '[]'); components = Array.isArray(parsed) ? parsed.map(String) : [String(parsed)]; }
    catch { components = (spell.components ?? '').split(',').map((part) => part.trim()); }
    spell.components = JSON.stringify(components.filter((part) => part && !/^[VS]$/i.test(part)));
  }
  return { spell, cost, error };
}

export function prepareCastMetamagic<T extends SpellProperties>(...args:Parameters<typeof prepareMetamagic<T>>){
 const [character,original,option,options]=args;
 const combat=readCombatState(character.combat_state_json);
 const effective=(combat.classState.sorcerer.surge?.bonusCasting?.seconds??0)>0&&/^1 action$/i.test((original.casting_time??'').trim())?{...original,casting_time:'1 bonus action'}:original;
 const result=prepareMetamagic(character,effective,option,options);
 if(!result.error&&surgeBlocksVerbal(readCombatState(args[0].combat_state_json),result.spell))return {...result,error:'surgeVerbal' as const};
 return result;
}
