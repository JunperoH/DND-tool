import {requiresFogSpellTargets} from '../../../shared/spell-visible-targets';
import {useDimensionDoor} from './useDimensionDoor';
import {DimensionDoorChoice} from './DimensionDoorChoice';
import {useMistyStep} from './useMistyStep';
import {MistyStepChoice} from './MistyStepChoice';
import {spellActionIssue,spellActionChoice} from '../../../shared/spell-action';
import {SpellActionChoice} from './SpellActionChoice';
import { SpellTargetControls } from './SpellTargetControls';
import { spellSavingThrow } from '../../../shared/spell-save-rules';
import { psionicEffectiveSpell } from '../../../shared/psionic-sorcery';
import {availableMetamagicPoints} from '../../../shared/metamagic-points';
import {isClockworkSpell} from '../../../shared/clockwork-spells.js';
import {usePsionicMaterials} from './usePsionicMaterials';
import {isPsionicSpell} from '../../../shared/psionic-spells.js';
import {hasShadowDarkness} from '../../../shared/shadow-magic';
import {ShadowDarknessStatus} from './ShadowDarknessStatus';
import {useHeartStorm} from './useHeartStorm';
import {HeartStormControls} from './HeartStormControls';
import {useTempestuousMagic} from './useTempestuousMagic';
import {TempestuousControls} from './TempestuousControls';
import { CustomAttackControls } from './CustomAttackControls';
import { isArtificerPrepared } from '../../../shared/artificer-preparation';
import { withArtificerMaterialComponent } from '../../../shared/artificer-focus';
import { useArtificerFocus } from './useArtificerFocus';
import { ArtificerFocusControls } from './ArtificerFocusControls';
import { isWizardPrepared } from '../../../shared/wizard-spells';
import { combatSpellMethods, combatSlotAvailability } from '../../lib/combat-costs';
import { MarkTargetFields, TargetMarkLifecycle } from './TargetMarkControls';
import { emptyMarkDraft, markDraftChoice } from '../../lib/target-mark-draft';
import { isMarkSpell } from '../../../shared/target-mark-state';
import { armorSpellIssue } from '../../../shared/armor-rules';
import { wildShapeSpellIssue } from '../../../shared/druid-spells';
import { emptyTwinDraft, twinChoice } from '../../../shared/spell-twin-choice';
import type { SpellDamageConversion } from '../../../shared/spell-transmutation-state';
import { SpellRollResults } from './SpellRollResults';
import { hasSpellRollProfile } from '../../../shared/spell-roll-rules';
import { isDivineMagicGrant, isUnpreparedSpell } from '../../../shared/spell-source';
import { emptySpellTargets } from '../../../shared/spell-save-state';
import { isSaveMetamagic } from '../../../shared/spell-save-rules';
import { SpellSaveResults } from './SpellSaveResults';
import type { CastMetamagic, ExtendedSpellMode } from '../../../shared/spell-cast-state';
import { isMetamagicFeature, prepareCastMetamagic, availableSorceryPoints } from '../../../shared/spell-metamagic';
import { MetamagicControls, SpellCastReceipt, MetamagicFeatureSummary, CastingClassControl } from './MetamagicControls';
import { castingSources, isMagicalSecret } from '../../../shared/spell-source';
import { combatSlotLabel } from '../../lib/combat-costs';
import { domainDamageReady } from '../../../shared/cleric-domain-effects';
import { DomainDamageOptions, GuidedStrikeControl } from './DomainDamageOptions';
import { clericDamageChoiceSchema } from '../../../shared/cleric-domain-state';
import { useCombatResolution } from './useCombatResolution';
import { spellTimingError } from '../../../shared/spell-timing';
import { readCombatState } from '../../../shared/combat';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { attackContextSchema, type AttackContext } from '../../../shared/effect-state';
import { AttackConditionControls } from './AttackConditionControls';
import { RollResult } from './RollResult';
export { RollResult } from './RollResult';
import { WeaponActionControls } from './WeaponActionControls';
import type { DicePreset } from '../../../shared/combat';
import { isRaging } from '../../../shared/combat-character';
import { useRef, useState } from 'react';
import { Dices, BookmarkPlus, Copy } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { RollRecord } from '../../../shared/combat';
import { ClassActionControls } from './ClassActionControls';
import { castCombatSpell } from '../../lib/combat-costs';
import { damageLabels, partFormula, rollAction, signed, type CombatAction } from '../../lib/combat-presets';
import { localizeSpellCastingTime, localizeSpellRange } from '../../lib/spell-presentation';
import { CombatDialog } from './CombatDialog';
import { combatButton, combatInput, combatPrimary } from './styles';
import { cn } from '../../lib/utils';

export type CombatRollSetup = {
  context?: AttackContext;
  mode: RollRecord['mode']; beam: number; manual: boolean;
  outcomes: Record<number, 'pending' | 'hit' | 'miss' | 'critical'>;
  enabledByBeam: Record<number, string[]>;
};

export function ActionRoller({ action, initialKind, initialSetup, character, zh, busy, onRecord, onAction, onSavePreset, onClose }: {
  action: CombatAction; initialKind: RollRecord['kind']; character: CharacterRecord; zh: boolean; busy: boolean;
  initialSetup?: CombatRollSetup;
  onRecord: (record: RollRecord) => Promise<boolean>; onAction: (action: CharacterAction) => Promise<boolean>;
  onSavePreset: (enabled: string[], copy: boolean, weaponOptions?: DicePreset['weaponOptions']) => void; onClose: () => void;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const [domainChoice, setDomainChoice] = useState(() => clericDamageChoiceSchema.parse(undefined));
  const enhanced = useCombatResolution(character, busy, onAction);
  const [enhancedCurrent, setEnhancedCurrent] = useState(false);
  const combat = readCombatState(character.combat_state_json);
  const [context, setContext] = useState(() => attackContextSchema.parse(initialSetup?.context));
  const cannotRoll = cannotAct(character) || (activeConditions(character).has('charmed') && action.attackBonus !== undefined && !context.targetNotCharmer);
  const [kind, setKind] = useState(initialKind);
  const [mode, setMode] = useState<RollRecord['mode']>(initialSetup?.mode ?? 'normal');
  const [beam, setBeam] = useState(initialSetup?.beam ?? 1);
  const [outcomes, setOutcomes] = useState<Record<number, 'pending' | 'hit' | 'miss' | 'critical'>>(initialSetup?.outcomes ?? {});
  const outcome = outcomes[beam] ?? 'pending';
  const [enabledByBeam, setEnabledByBeam] = useState<Record<number, string[]>>(initialSetup?.enabledByBeam ?? {});
  const enabled = enabledByBeam[beam] ?? action.parts.filter((p) => p.optional && p.enabled).map((p) => p.id);
  const setEnabled = (parts: string[]) => setEnabledByBeam((previous) => ({ ...previous, [beam]: parts }));
  const [manual, setManual] = useState(initialSetup?.manual ?? false);
  const [manualValues, setManualValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<RollRecord | null>(null);
  const shownResult = enhancedCurrent ? combat.history.find((entry) => entry.id === enhanced.lastId) : result;
  const originalAttack = combat.history.find((entry) => entry.kind === 'attack' && !entry.adjustmentOf && entry.sourceActionId === action.id);
  const [error, setError] = useState('');
  const [slot, setSlot] = useState('');
  const [wildActionId,setWildActionId]=useState('');
  const [markDraft, setMarkDraft] = useState(emptyMarkDraft);
  const [cast, setCast] = useState(false);
  const [metamagic, setMetamagic] = useState<CastMetamagic>();
  const [extendedMode, setExtendedMode] = useState<ExtendedSpellMode>();
  const [damageConversion, setDamageConversion] = useState<Partial<SpellDamageConversion>>({});
  const [spellTargets, setSpellTargets] = useState(emptySpellTargets);
  const [twin, setTwin] = useState(emptyTwinDraft);
  const fogTargets=!!action.spell&&requiresFogSpellTargets(action.spell,combat)&&!isSaveMetamagic(metamagic)&&metamagic!=='twinned';
  const surgeTargets = (combat.classState.sorcerer.surge?.nextSave?.seconds??0)>0 && !!action.spell && !!spellSavingThrow(action.spell) && !isSaveMetamagic(metamagic) && metamagic!=='twinned';
  const targetChoice = isSaveMetamagic(metamagic) ? spellTargets : (surgeTargets||fogTargets) ? {...spellTargets,targets:spellTargets.targets.map(target=>({...target,metamagic:false}))} : undefined;
  const [castingClass, setCastingClass] = useState('');
  const castLock = useRef(false);
  const critical = outcome === 'critical';
  const included = action.parts.filter((part) => !part.optional || enabled.includes(part.id));
  const spell = action.spell;
  const trackedCustomAttack = action.sourceType === 'custom' && !!action.preset?.attack;
  const trackedSpellRoll = !!spell && hasSpellRollProfile(spell);
  const markingSpell = !!spell && isMarkSpell(spell.spell_id);
  const markChoice = spell ? markDraftChoice(markDraft, spell.spell_id, character) : undefined;
  const markBlocked = markingSpell && !markChoice;
  const metamagicFeature = action.sourceType === 'feature' && isMetamagicFeature(action.sourceId);
  const methods = combatSpellMethods(character, spell?.spell_id ?? '', spell?.level ?? 0);
  const selectedSlot = methods.find((m) => m.id === slot);
  const sources = spell ? castingSources(character, spell) : [];
  const sourceRequired = sources.length > 1;
  const selectedClass = selectedSlot?.psionicSorcery||selectedSlot?.shadowDarkness ? 'sorcerer' : selectedSlot?.wizardCasting ? 'wizard' : sources.includes(castingClass) ? castingClass : undefined;
  const effectiveSource=selectedClass ?? (sources.length===1?sources[0]:spell?.spellcasting_source);
  const psionic=usePsionicMaterials(character,spell,!!selectedSlot?.psionicSorcery,zh);
  const artificerFocus = useArtificerFocus(character, spell, effectiveSource);
  const focusSpell = spell && selectedSlot?.psionicSorcery ? psionicEffectiveSpell(spell) : spell && effectiveSource === 'artificer' ? withArtificerMaterialComponent(spell) : spell;
  const metamagicPreview = spell ? prepareCastMetamagic(character, focusSpell!, metamagic, { castLevel: spell.level ? selectedSlot?.level ?? spell.level : 0, twin: metamagic === 'twinned' ? twinChoice(twin) : undefined, extendedMode: metamagic === 'extended' ? extendedMode : undefined, targets: targetChoice, damageConversion: metamagic === 'transmuted' ? damageConversion : undefined }) : null;
  const heart=useHeartStorm(character,spell,metamagicPreview?.damageConversion);
  const dimension=useDimensionDoor(character,spell?.spell_id,metamagic==='distant');
  const landing=useMistyStep(character,spell?.spell_id);
  const tempest=useTempestuousMagic(character,spell?.spell_id,spell?.level??0,metamagicPreview?.spell.casting_time??spell?.casting_time??'');
  const metamagicBlocked = !!metamagicPreview?.error || (metamagicPreview?.cost ?? 0)+(selectedSlot?.psionicSorcery?selectedSlot.level:selectedSlot?.shadowDarkness?2:0) > availableMetamagicPoints(character) || (selectedSlot?.psionicSorcery?selectedSlot.level:selectedSlot?.shadowDarkness?2:0) > availableSorceryPoints(character);
  const unprepared=!!spell&&!!spell.level&&(effectiveSource==='artificer'?!isArtificerPrepared(character,spell.spell_id):effectiveSource==='wizard'?!isWizardPrepared(character,spell.spell_id,effectiveSource):isUnpreparedSpell(spell,effectiveSource));
  const shapeSpellIssue = spell ? wildShapeSpellIssue(character, spell, selectedClass ?? (sources.length === 1 ? sources[0] : null)) : null;
  const canCastSource = (!sourceRequired || !!selectedClass) && !unprepared && !armorSpellIssue(character);
  const featureCasting = spell?.casting_origin === 'feature' && !isMagicalSecret(character, spell.spell_id) && !isDivineMagicGrant(character, spell.spell_id) && !isPsionicSpell(character,spell.spell_id)&&!isClockworkSpell(character,spell.spell_id) && !(spell.spell_id==='darkness'&&hasShadowDarkness(character)) && !isArtificerPrepared(character, spell.spell_id);
  const spellTimingIssue = spell ? spellTimingError(readCombatState(character.combat_state_json), spell.level ?? 0, metamagicPreview?.spell.casting_time ?? spell.casting_time ?? '') : null;
  const spellTimingHint = spellTimingIssue === 'Confusion requires its single designated melee attack'
    ? l('本回合动作用于困惑术指定的一次近战攻击。','Your action is committed to Confusion’s single designated melee attack.')
    : spellTimingIssue === 'Resolve your start-of-turn Confusion behavior first'
    ? l('请先结算本人回合开始的困惑行为。','Resolve your start-of-turn Confusion behavior first.')
    : spellTimingIssue === 'Confusion prevents actions this turn'
    ? l('困惑行为禁止本回合执行动作。','Confusion prevents actions this turn.')
    : spellTimingIssue === 'Confusion prevents reactions'
    ? l('困惑术影响期间不能使用反应。', 'Confusion prevents reactions.')
    : spellTimingIssue === 'Your reaction was already used'
    ? l('反应已使用，等待自己的回合开始。', 'Your reaction is spent until your next turn starts.')
    : spellTimingIssue === 'A bonus action was already used this turn'
    ? l('本回合附赠动作已使用。', 'Your bonus action was already used this turn.')
    : spellTimingIssue === 'Bonus action spells require your own turn'
    ? l('附赠动作法术只能在自己的回合施放。', 'Bonus action spells can only be cast on your own turn.')
    : l('本回合附赠动作施法只允许再施放单动作戏法。', 'A bonus action spell only allows other one-action cantrips this turn.');
  const wildActionBlocked=!!spell&&!!spellActionIssue(combat,metamagicPreview?.spell.casting_time??spell.casting_time??'',spellActionChoice(wildActionId));
  async function performCast() {
    if (wildActionBlocked || markBlocked || busy || cast || castLock.current || !spell || (!!spell.level && !selectedSlot?.remaining) || !canCastSource || !!shapeSpellIssue || metamagicBlocked || spellTimingIssue || featureCasting || artificerFocus.blocked || psionic.blocked) return;
    castLock.current = true;
    try {
      if (await onAction(castCombatSpell(character, spell.spell_id, { ...spellActionChoice(wildActionId),slot: selectedSlot, presetId: trackedSpellRoll ? action.preset?.id : undefined, castingClass: selectedClass, dimensionDoor:dimension.choice, teleport:landing.choice, heartStorm:heart.choice, tempestuous:tempest.choice, artificerFocus: artificerFocus.choice, psionicMaterials:psionic.choice, metamagic: metamagic, extendedMode: metamagic === 'extended' ? extendedMode : undefined, targets: targetChoice, twin: metamagic === 'twinned' ? twinChoice(twin) : undefined, damageConversion: metamagicPreview?.damageConversion, targetMark: markChoice }))) setCast(true);
      else setError(l('施法未保存，请重试。', 'The cast was not saved. Please retry.'));
    } catch { setError(l('施法未保存，请重试。', 'The cast was not saved. Please retry.')); }
    finally { castLock.current = false; }
  }
  const manualKeys = kind === 'attack' ? ['attack'] : included.map((part) => part.id);
  const manualNumbers = manualKeys.map((key) => manualValues[key]?.trim() ? Number(manualValues[key]) : NaN);
  const validManual = manualNumbers.every((n) => Number.isInteger(n) && Math.abs(n) <= 100000 && (kind === 'attack' || n >= 0));
  const canRoll = kind === 'attack' ? action.attackBonus !== undefined : included.length > 0 && outcome !== 'miss' && domainDamageReady(character, combat, domainChoice, outcome === 'hit' || critical, action.id);
  async function performRoll() {
    if (trackedSpellRoll || trackedCustomAttack) return;
    setError('');
    try {
      if (kind === 'damage' && (domainChoice.maximize || domainChoice.graveId)) {
        const saved = await enhanced.run({ ability: 'cleric-domain-damage', actionId: action.id, enabled, critical, hit: outcome === 'hit' || critical, beam, context, choice: { ...domainChoice, attackId: combat.classState.cleric.domains.graves.find((grave) => grave.id === domainChoice.graveId && grave.status === 'hit' && grave.self)?.attackId ?? originalAttack?.id }, manual: manual ? manualNumbers : undefined });
        if (saved) { setEnhancedCurrent(true); if (domainChoice.graveId) setDomainChoice({ ...domainChoice, graveId: undefined, firstHit: false, modifiers: [] }); }
        return;
      }
      setEnhancedCurrent(false);
      const record = rollAction(action, character, { kind, mode, context, critical, enabled, zh, beam, ...(manual ? { manual: manualNumbers } : {}) });
      if (await onRecord(record)) {
        setResult(record);
        if (kind === 'attack' && !manual) {
          const dice = record.rows[0].dice;
          const kept = record.mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
          setOutcomes({ ...outcomes, [beam]: kept === 20 ? 'critical' : kept === 1 ? 'miss' : 'pending' });
        }
      } else setError(l('结果未保存，请重试。', 'The roll was not saved. Please retry.'));
    } catch { setError(l('请检查骰组与录入数值。', 'Check the dice groups and entered values.')); }
  }
  return <CombatDialog title={zh ? action.name : action.nameEn} closeLabel={l('关闭行动', 'Close action')} onClose={onClose}>
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-[#615c54]">
      {spell?.casting_time && <span>{localizeSpellCastingTime(spell.casting_time, zh ? 'zh' : 'en')}</span>}
      {action.range && <span>{localizeSpellRange(action.range, zh ? 'zh' : 'en')}</span>}
      {spell?.concentration === 1 && <strong className="text-[#355a50]">{l('需要专注', 'Concentration')}</strong>}
    </div>
    {action.unavailable && <p role="alert" className="rounded-md bg-[#fff1ef] p-3 text-sm text-[#a81f2b]">{l('此预设的来源已移除。请重新学习法术或恢复装备，或创建自定义预设。', 'This preset’s source is no longer available. Restore it or create a custom preset.')}</p>}
    {!trackedSpellRoll && !trackedCustomAttack && !action.weapon && (action.parts.length > 0 || action.attackBonus !== undefined) ? <>
      <div className="flex gap-2" aria-label={l('掷骰类型', 'Roll type')}>
        {action.attackBonus !== undefined && <button className={kind === 'attack' ? combatPrimary : combatButton} aria-pressed={kind === 'attack'} onClick={() => { setKind('attack'); setResult(null); }}>{l('命中', 'Attack')} {signed(action.attackBonus)}</button>}
        {action.parts.length > 0 && <button className={kind === 'damage' ? combatPrimary : combatButton} aria-pressed={kind === 'damage'} onClick={() => { setKind('damage'); setResult(null); }}>{l('伤害', 'Damage')}</button>}
        <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={manual} onChange={(e) => { setManual(e.target.checked); setManualValues({}); }} />{l('实体骰录入', 'Physical dice')}</label>
      </div>
      {action.beams > 1 && <div className="space-y-2"><label className="flex items-center gap-3 text-sm font-semibold">{l('本次光束', 'Current beam')}<select className={`${combatInput} w-auto`} value={beam} onChange={(e) => { setBeam(Number(e.target.value)); setResult(null); setManualValues({}); }}>{Array.from({ length: action.beams }, (_,i) => <option value={i+1} key={i}>{l(`第 ${i+1} 束 / 共 ${action.beams} 束`, `Beam ${i+1} of ${action.beams}`)}</option>)}</select></label><p className="text-sm text-[#615c54]">{l('每束分别确认命中、暴击与附伤；一次施放只消耗一次资源。', 'Resolve attack, critical and extra damage separately for each beam. Pay casting costs once.')}</p></div>}
      {kind === 'attack' && <div className="flex flex-wrap gap-2" aria-label={l('优势与劣势', 'Advantage and disadvantage')}>{(['normal','advantage','disadvantage'] as const).map((m,i) => <button key={m} aria-pressed={mode === m} className={cn(combatButton, mode === m && 'border-[#355a50] bg-[#edf3ef] text-[#254d42]')} onClick={() => setMode(m)}>{(zh ? ['普通','优势','劣势'] : ['Normal','Advantage','Disadvantage'])[i]}</button>)}</div>}
      {kind === 'damage' && <div className="space-y-3">
        {action.attackBonus !== undefined && <label className="flex flex-wrap items-center gap-3 text-sm">{l('命中情况', 'Attack outcome')}<select className={`${combatInput} w-auto`} value={outcome} onChange={(e) => setOutcomes({ ...outcomes, [beam]: e.target.value as typeof outcome })}>{(['pending','hit','miss','critical'] as const).map((v,i) => <option value={v} key={v}>{(zh ? ['手动确认','命中','未命中','暴击'] : ['Manual confirmation','Hit','Miss','Critical hit'])[i]}</option>)}</select></label>}
        {action.attackBonus === undefined && !action.save && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={critical} onChange={(e) => setOutcomes({ ...outcomes, [beam]: e.target.checked ? 'critical' : 'pending' })} />{l('暴击', 'Critical hit')}</label>}
        {action.save && <p className="text-sm font-semibold">{l('目标豁免', 'Target save')} · {action.save.ability.toUpperCase()} DC {action.save.dc}</p>}
        <div className="divide-y divide-[#d6d0c7] rounded-lg border border-[#d6d0c7]">
          {action.parts.map((part) => <div className="space-y-1 px-4 py-3" key={part.id}>
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2">{part.optional && <input type="checkbox" checked={enabled.includes(part.id)} onChange={(e) => setEnabled(e.target.checked ? [...enabled,part.id] : enabled.filter((id) => id !== part.id))} />}{zh ? part.name : part.nameEn || part.name}</span><strong className="shrink-0 tabular-nums">{partFormula(part,character,critical)}</strong></label>
            <p className="text-sm text-[#615c54]">{damageLabels[part.damageType][zh ? 0 : 1]}{part.condition ? ` · ${zh ? part.condition : part.conditionEn || part.condition}` : ''}</p>
          </div>)}
        </div>
        {action.sourceId === 'eldritch-blast' && character.features.some((f) => f.feature_id === 'eldritch-invocation-repelling-blast') && <p className="text-sm text-[#615c54]">{l('斥退冲击：命中后可推离目标至多 10 尺。', 'Repelling Blast: on a hit, you can push the target up to 10 feet away.')}</p>}
        {outcome === 'miss' && <p className="text-sm text-[#a81f2b]">{l('本束／本次攻击未命中，不结算伤害。', 'This attack missed; no damage is rolled.')}</p>}
      </div>}
      <DomainDamageOptions actionId={action.id} character={character} zh={zh} disabled={busy} parts={included} attack={action.attackBonus !== undefined} value={domainChoice} onChange={(choice) => { setDomainChoice(clericDamageChoiceSchema.parse(choice)); const selected = combat.classState.cleric.domains.graves.find((grave) => grave.id === choice?.graveId); if (selected?.natural === 20) setOutcomes({ ...outcomes, [beam]: 'critical' }); else if ((choice?.firstHit || selected?.status === 'hit') && outcome === 'pending') setOutcomes({ ...outcomes, [beam]: 'hit' }); }} />
      <GuidedStrikeControl character={character} zh={zh} busy={busy} onAction={onAction} attackId={originalAttack?.id} />
      {enhanced.error && <p role="alert">{l('请检查命中、诅咒与剩余次数。', 'Check the hit, curse and remaining uses.')}</p>}
      {manual && <div className="space-y-3 rounded-md bg-[#f0ede7] p-3"><p className="text-sm">{l('录入包含加值的最终结果；混合伤害按分项录入。', 'Enter final values including modifiers; enter mixed damage separately.')}</p>{manualKeys.map((key, i) => <label className="flex items-center justify-between gap-3 text-sm" key={key}>{kind === 'attack' ? l('命中总值','Attack total') : `${zh ? included[i].name : included[i].nameEn || included[i].name} · ${damageLabels[included[i].damageType][zh ? 0 : 1]}`}<input className={`${combatInput} w-28`} type="number" min={kind === 'damage' ? 0 : -100000} max={100000} value={manualValues[key] ?? ''} onChange={(e) => setManualValues({ ...manualValues,[key]: e.target.value })} /></label>)}</div>}
      {action.attackBonus !== undefined && <AttackConditionControls character={character} zh={zh} context={context} onChange={setContext} mode={mode} disabled={busy} />}
      <button data-testid="roll-action" className={`${combatPrimary} w-full`} disabled={busy || action.unavailable || cannotRoll || !canRoll || (manual && !validManual)} onClick={() => void performRoll()}><Dices className="size-5" />{busy ? l('正在保存…','Saving…') : manual ? l('记录结果','Record result') : kind === 'attack' ? l('掷命中骰','Roll attack') : l('掷伤害骰','Roll damage')}</button>
      {shownResult && <RollResult record={shownResult} zh={zh} />}
    </> : !trackedSpellRoll && !trackedCustomAttack && !metamagicFeature && !action.classAbility && !action.weapon && <p className="text-sm text-[#615c54]">{l('查看规则后处理此行动。需要伤害骰时，可从此来源添加自定义骰组。', 'Resolve this action using its rules. Add custom damage groups from this source if needed.')}</p>}
    {metamagicFeature && <MetamagicFeatureSummary character={character} featureId={action.sourceId} zh={zh} />}
    {trackedCustomAttack && <CustomAttackControls character={character} presetId={action.preset!.id} zh={zh} busy={busy} onAction={onAction}/>}
    {action.weapon && <WeaponActionControls action={action} character={character} zh={zh} busy={busy} onAction={onAction} onConfigure={(enabled, options) => onSavePreset(enabled, false, options)} />}
    {action.classAbility && <ClassActionControls ability={action.classAbility} character={character} zh={zh} busy={busy} onAction={onAction} />}
    {spell && <section className="space-y-3 rounded-lg border border-[#c8d5d0] bg-[#f3f6f3] p-4">
      {spell?.spell_id==='darkness'&&<ShadowDarknessStatus character={character} zh={zh} busy={busy} onAction={onAction}/>}
      <h3 className="font-semibold">{l('施法消耗', 'Casting cost')}</h3>
      {markingSpell && <><MarkTargetFields spellId={spell.spell_id} character={character} value={markDraft} onChange={setMarkDraft} zh={zh} busy={busy || cast} /><TargetMarkLifecycle spellId={spell.spell_id} character={character} zh={zh} busy={busy} onAction={onAction} /></>}
      <p className="text-sm text-[#615c54]">{l('掷骰与施法分开结算。选择本次施放方式；重掷伤害不会再次扣费。', 'Resolve casting separately from rolls. Choose the casting method; rerolling damage never pays the casting cost again.')}</p>
    {(surgeTargets||fogTargets)&&spell&&targetChoice&&<div className="space-y-2">{surgeTargets&&<p>{l('狂野浪涌将使本次法术的目标豁免具有劣势。','Wild Surge will impose disadvantage on saves against this spell.')}</p>}<SpellTargetControls character={character} spell={spell} value={targetChoice} onChange={setSpellTargets} zh={zh} busy={busy}/></div>}
      {!featureCasting && <MetamagicControls castLevel={spell.level ? selectedSlot?.level ?? spell.level : 0} twin={twin} onTwinChange={setTwin} character={character} spell={focusSpell!} zh={zh} busy={busy || cast} value={metamagic} onChange={(value) => { setMetamagic(value); setExtendedMode(undefined); setDamageConversion({}); setSpellTargets(emptySpellTargets()); setTwin(emptyTwinDraft()); }} targets={spellTargets} onTargetsChange={setSpellTargets} extendedMode={extendedMode} onExtendedModeChange={setExtendedMode} damageConversion={damageConversion} onDamageConversionChange={setDamageConversion} />}
      {psionic.control}<ArtificerFocusControls character={character} draft={artificerFocus} zh={zh} busy={busy || cast}/>
      <DimensionDoorChoice character={character} draft={dimension} zh={zh}/><MistyStepChoice draft={landing} zh={zh}/><TempestuousControls character={character} onAction={onAction} draft={tempest} zh={zh} busy={busy}/>
      <HeartStormControls draft={heart} zh={zh} busy={busy||cast}/>
      {sourceRequired && <CastingClassControl sources={sources} value={selectedClass} onChange={setCastingClass} zh={zh} busy={busy || cast || !!selectedSlot?.wizardCasting || !!selectedSlot?.shadowDarkness || !!selectedSlot?.psionicSorcery} />}
      {!!spell.level && <select aria-label={l('选择法术位', 'Choose spell slot')} className={combatInput} disabled={busy || cast || featureCasting} value={slot} onChange={(e) => setSlot(e.target.value)}><option value="">{l('选择本次使用的资源池', 'Choose the pool for this cast')}</option>{methods.map((m) => <option key={m.id} value={m.id} disabled={m.remaining === 0}>{combatSlotLabel(m, zh)} · {l(`${m.level} 环`, `Level ${m.level}`)} · {combatSlotAvailability(m,zh)}</option>)}</select>}
      {spell && armorSpellIssue(character) && <p className="text-sm" data-testid="armor-casting-issue">{armorSpellIssue(character, zh)}</p>}
      {shapeSpellIssue && <p className="text-sm">{l('当前形态不满足此法术的施法要求。', shapeSpellIssue)}</p>}
      {spellTimingIssue && <p className="text-sm">{spellTimingHint}</p>}
      {!cast&&(!!wildActionId||/^1 action$/i.test((metamagicPreview?.spell.casting_time??spell?.casting_time??'').trim()))&&<SpellActionChoice character={character} zh={zh} value={wildActionId} onChange={setWildActionId}/>}
      {!cast&&wildActionBlocked&&<p role="alert">{l('本次施法没有可用的所选动作，请选择有效来源或开始下一回合。','The selected action is unavailable for this cast. Choose an available source or start your next turn.')}</p>}
      <button data-testid="cast-action" className={combatButton} disabled={wildActionBlocked || busy || cast || !canCastSource || !!shapeSpellIssue || (!!spell.level && !selectedSlot?.remaining) || featureCasting || isRaging(character) || cannotAct(character) || !!spellTimingIssue || metamagicBlocked || markBlocked || artificerFocus.blocked || psionic.blocked || tempest.blocked || heart.blocked || landing.blocked || dimension.blocked} onClick={(e) => { if (e.detail < 2) void performCast(); }}>{cast ? selectedSlot?.psionicSorcery ? l('本次已消耗术法点','Sorcery points spent') : selectedSlot?.shadowDarkness ? l('本次已消耗2术法点','Spent 2 SP for this cast') : selectedSlot?.wizardCasting ? l('本次免位施法已记录','Slot-free cast recorded') : spell.level ? l('本次已扣除法术位','Slot spent for this cast') : l('本次已施放','Cast recorded') : selectedSlot?.psionicSorcery ? l(`施放并消耗${selectedSlot.level}术法点`,`Cast and spend ${selectedSlot.level} SP`) : selectedSlot?.shadowDarkness ? l('施放并消耗2术法点','Cast and spend 2 SP') : selectedSlot?.wizardCasting ? l('确认免位施放','Cast without a slot') : spell.level ? l('确认施放并扣除法术位','Cast and spend slot') : l('施放戏法','Cast cantrip')}</button>
      {unprepared && <p className="text-sm text-[#8d4035]" role="status">{l('尚未准备此法术，请先在法术页准备。', 'This spell is not prepared. Prepare it in Spells first.')}</p>}
    <SpellRollResults character={character} spellId={spell.spell_id} zh={zh} busy={busy} onAction={onAction} />
      <SpellSaveResults character={character} spellId={spell.spell_id} zh={zh} busy={busy} onAction={onAction} />
      <SpellCastReceipt character={character} spellId={spell.spell_id} zh={zh} />
      {featureCasting && <p className="text-sm">{l('此法术由特性授予，请按特性中的次数与资源规则结算。', 'This spell is feature-granted. Resolve its usage and resource rules from that feature.')}</p>}
    </section>}
    {error && <p role="alert" className="text-sm text-[#a81f2b]">{error}</p>}
    {(action.description || action.descriptionEn) && <details className="rounded-md border border-[#d6d0c7] px-4" open={action.parts.length === 0}><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">{l('规则说明', 'Rules')}</summary><p className="whitespace-pre-line pb-4 text-sm leading-6 text-[#615c54]">{zh ? action.description : action.descriptionEn}</p></details>}
    <div className="flex flex-wrap gap-2"><button className={combatButton} disabled={busy || (action.unavailable && !action.preset)} onClick={() => onSavePreset(enabled, false)}><BookmarkPlus className="size-4" />{action.preset ? l('编辑预设','Edit preset') : l('保存为预设','Save as preset')}</button>{action.preset && <button className={combatButton} disabled={busy} onClick={() => onSavePreset(enabled,true)}><Copy className="size-4" />{l('复制预设','Duplicate preset')}</button>}</div>
  </CombatDialog>;
}
