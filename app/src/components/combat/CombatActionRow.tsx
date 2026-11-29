import { SpellTempHpCastFields } from './SpellTempHp';
import { useSpellTempHpCast } from './useSpellTempHpCast';
import { CombatRulesPopover } from './CombatRulesPopover';
import { SorceryPointUses } from './SorceryPointUses';
import { useGlyphInscription } from './SpellGlyphControls';
import { useFaithfulHoundSetup } from './SpellFaithfulHoundControls';
import { useSymbolInscription } from './SpellSymbolControls';
import {requiresFogSpellTargets,requiresVisibleSpellTargets} from '../../../shared/spell-visible-targets';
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
import {ElementalAffinityResistance} from './ElementalAffinity';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {AlliedHealingControls} from './AlliedHealingControls';
import {EMPOWERED_HEALING} from '../../../shared/spell-healing';
import { CustomAttackControls } from './CustomAttackControls';
import { TOOL_EXPERTISE } from '../../../shared/tool-check-state';
import { hasToolExpertise } from '../../../shared/tool-checks';
import { ArtificerRitualControls } from './ArtificerRitualControls';
import { isArtificerPrepared } from '../../../shared/artificer-preparation';
import { withArtificerMaterialComponent } from '../../../shared/artificer-focus';
import { useArtificerFocus } from './useArtificerFocus';
import { ArtificerFocusControls } from './ArtificerFocusControls';
import { WizardRitualControls } from './WizardRitualControls';
import { isWizardPrepared } from '../../../shared/wizard-spells';
import { combatSpellMethods, combatSlotAvailability } from '../../lib/combat-costs';
import { tableSpellTargets } from '../../lib/quick-spell';
import { MarkTargetFields, TargetMarkLifecycle } from './TargetMarkControls';
import { emptyMarkDraft, markDraftChoice } from '../../lib/target-mark-draft';
import { isMarkSpell } from '../../../shared/target-mark-state';
import { armorSpellIssue } from '../../../shared/armor-rules';
import { DRUID_FEATURES } from '../../../shared/wild-shape-forms';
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
import { combatSlotLabel } from '../../lib/combat-costs';
import { DomainDamageOptions, GuidedStrikeControl } from './DomainDamageOptions';
import { clericDamageChoiceSchema } from '../../../shared/cleric-domain-state';
import { currentAttack, domainDamageReady } from '../../../shared/cleric-domain-effects';
import { useCombatResolution } from './useCombatResolution';
import { isClericPassive, destroyUndeadCR } from '../../../shared/cleric-combat';
import { isAttackFeature } from '../../../shared/attack-actions';
import { BATTLE_MAGIC, castingSources, isMagicalSecret } from '../../../shared/spell-source';
import { SWORDS_STYLE, characterFightingStyles } from '../../../shared/weapon-styles';
import { MOTE, CRESCENDO } from '../../../shared/bard-creation';
import { spellTimingError } from '../../../shared/spell-timing';
import { readCombatState } from '../../../shared/combat';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { attackContextSchema } from '../../../shared/effect-state';
import { AttackConditionControls } from './AttackConditionControls';
import { WeaponActionControls } from './WeaponActionControls';
import { isRaging } from '../../../shared/combat-character';
import { useRef, useState } from 'react';
import { Bookmark, Dices, SlidersHorizontal, Star } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { ClassActionControls } from './ClassActionControls';
import type { DicePreset, RollRecord } from '../../../shared/combat';
import { damageLabels, partFormula, rollAction, signed, type CombatAction } from '../../lib/combat-presets';
import { combatResource, castCombatSpell } from '../../lib/combat-costs';
import { localizeSpellRange } from '../../lib/spell-presentation';
import { cn } from '../../lib/utils';
import { combatButton, combatInput, combatPrimary } from './styles';
import { RollResult, type CombatRollSetup } from './ActionRoller';

type Outcome = 'pending' | 'hit' | 'miss' | 'critical';
type Props = {
  action: CombatAction; character: CharacterRecord; zh: boolean; busy: boolean; favorite: boolean;
  onFavorite: () => void; onDetails: (kind: RollRecord['kind'], setup?: CombatRollSetup) => void;
  onConfigure: (enabled: string[], weaponOptions?: DicePreset['weaponOptions']) => void;
  onRecord: (record: RollRecord) => Promise<boolean>; onAction: (action: CharacterAction) => Promise<boolean>;
  onChoosePointUse?: (actionId: string) => void;
  onOpenChecks?: () => void;
  actionError?: string;
  inlineCast?: { slot: string; setSlot: (slot: string) => void; onRecorded: (castId: string, slotId?: string) => void };
};

export function CombatActionRow({ action, character, zh, busy, favorite, onFavorite, onDetails, onConfigure, onRecord, onAction, onChoosePointUse, onOpenChecks, actionError, inlineCast }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const name = zh ? action.name : action.nameEn;
  const [domainChoice, setDomainChoice] = useState(() => clericDamageChoiceSchema.parse(undefined));
  const enhanced = useCombatResolution(character, busy, onAction);
  const [enhancedCurrent, setEnhancedCurrent] = useState(false);
  const combat = readCombatState(character.combat_state_json);
  const [context, setContext] = useState(() => attackContextSchema.parse(undefined));
  const cannotRoll = cannotAct(character) || (activeConditions(character).has('charmed') && action.attackBonus !== undefined && !context.targetNotCharmer);
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<RollRecord['mode']>('normal');
  const [beam, setBeam] = useState(1);
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({});
  const [enabledByBeam, setEnabledByBeam] = useState<Record<number, string[]>>({});
  const [result, setResult] = useState<RollRecord | null>(null);
  const shownResult = enhancedCurrent ? combat.history.find((entry) => entry.id === enhanced.lastId) : result;
  const originalAttack = combat.history.find((entry) => entry.kind === 'attack' && !entry.adjustmentOf && entry.sourceActionId === action.id);
  const [notice, setNotice] = useState<{ cn: string; en: string } | null>(null);
  const [error, setError] = useState(false);
  const [localSlot, setLocalSlot] = useState('');
  const slot = inlineCast?.slot ?? localSlot;
  const setSlot = inlineCast?.setSlot ?? setLocalSlot;
  const [markDraft, setMarkDraft] = useState(emptyMarkDraft);
  const [wildActionId,setWildActionId]=useState('');
  const [castingClass, setCastingClass] = useState('');
  const [metamagic, setMetamagic] = useState<CastMetamagic>();
  const [extendedMode, setExtendedMode] = useState<ExtendedSpellMode>();
  const [damageConversion, setDamageConversion] = useState<Partial<SpellDamageConversion>>({});
  const [sightTargetsSelected,setSightTargetsSelected]=useState(false);
  const fogTargets=!!action.spell&&requiresFogSpellTargets(action.spell,combat);
  const sightTargets=(sightTargetsSelected||fogTargets)&&!!action.spell&&(!!spellSavingThrow(action.spell)||requiresVisibleSpellTargets(action.spell))&&!isSaveMetamagic(metamagic)&&metamagic!=='twinned';
  const [spellTargets, setSpellTargets] = useState(emptySpellTargets);
  const [twin, setTwin] = useState(emptyTwinDraft);
  const surgeTargets = (combat.classState.sorcerer.surge?.nextSave?.seconds??0)>0 && !!action.spell && !!spellSavingThrow(action.spell) && !isSaveMetamagic(metamagic) && metamagic!=='twinned';
  const inscribesGlyph = action.spell?.spell_id === 'glyph-of-warding';
  const inscribesSymbol = action.spell?.spell_id === 'symbol';
  const targetChoice = inscribesSymbol || inscribesGlyph ? undefined : isSaveMetamagic(metamagic) ? spellTargets : (surgeTargets||sightTargets) ? {...spellTargets,targets:spellTargets.targets.map(target=>({...target,metamagic:false}))}
    : inlineCast && action.spell && metamagic !== 'twinned' ? tableSpellTargets(character, action.spell, zh) : undefined;
  const [amount, setAmount] = useState('1');
  const inFlight = useRef(false);
  // A level edit can reduce the number of beams while the row stays mounted.
  const currentBeam = Math.min(beam, action.beams);
  const outcome = outcomes[currentBeam] ?? 'pending';
  const enabled = enabledByBeam[currentBeam] ?? action.parts.filter((part) => part.optional && part.enabled).map((part) => part.id);
  const included = action.parts.filter((part) => !part.optional || enabled.includes(part.id));
  const formula = included.map((part) => partFormula(part, character, outcome === 'critical')).join(' + ');
  const trackedCustomAttack = action.sourceType === 'custom' && !!action.preset?.attack;
  const trackedSpellRoll = !!action.spell && hasSpellRollProfile(action.spell);
  const rollable = !trackedSpellRoll && !trackedCustomAttack && !action.weapon && (action.parts.length > 0 || action.attackBonus !== undefined);
  const affinityPassive=action.sourceType==='feature'&&!action.preset&&action.sourceId==='elemental-affinity';
  const psionicPassive=action.sourceType==='feature'&&!action.preset&&['clockwork-soul--clockwork-magic--lvl1','aberrant-mind--psionic-spells--lvl1','aberrant-mind--psionic-sorcery--lvl6'].includes(action.sourceId??'');
  const psychicPassive=action.sourceType==='feature'&&!action.preset&&action.sourceId==='aberrant-mind--psychic-defenses--lvl6';
  const chaosPassive=action.sourceType==='feature'&&!action.preset&&action.sourceId==='wild-magic--controlled-chaos--lvl14';
  const bombardmentPassive=action.sourceType==='feature'&&!action.preset&&action.sourceId==='wild-magic--spell-bombardment--lvl18';
  const gravePassive=action.sourceType==='feature'&&!action.preset&&action.sourceId==='shadow-magic--strength-of-the-grave--lvl1';
  const shadowPassive=action.sourceType==='feature'&&!action.preset&&action.sourceId==='shadow-magic--eyes-of-the-dark--lvl1';
  const stormPassive=action.sourceType==='feature'&&!action.preset&&['storm-sorcery--tempestuous-magic--lvl1','storm-sorcery--wind-speaker--lvl1','storm-sorcery--heart-of-the-storm--lvl6'].includes(action.sourceId??'');
  const draconicPassive=action.sourceType==='feature'&&!action.preset&&action.sourceId==='draconic-resilience';
  const toolPassive = action.sourceType === 'feature' && !action.preset && action.sourceId === TOOL_EXPERTISE;
  const druidPassive = action.sourceType === 'feature' && !action.preset && [DRUID_FEATURES.circleForms, DRUID_FEATURES.primalStrike].some(id => id === action.sourceId);
  const clericPassive = action.sourceType === 'feature' && !action.preset && isClericPassive(action.sourceId);
  const creationPassive = action.sourceType === 'feature' && [MOTE, CRESCENDO].includes(action.sourceId);
  const weaponStylePassive = action.sourceType === 'feature' && !action.preset && (action.sourceId === SWORDS_STYLE || /(?:^|-)fighting-style-(?:dueling|two-weapon-fighting)$/.test(action.sourceId));
  const fightingStyles = weaponStylePassive ? characterFightingStyles(character) : null;
  const attackFeature = action.sourceType === 'feature' && !action.preset && isAttackFeature(action.sourceId);
  const spell = action.spell;
  const spellTempHp = useSpellTempHpCast(spell?.spell_id, metamagic === 'twinned');
  const markingSpell = !!spell && isMarkSpell(spell.spell_id);
  const markChoice = spell ? markDraftChoice(markDraft, spell.spell_id, character) : undefined;
  const markBlocked = markingSpell && !markChoice;
  const metamagicFeature = action.sourceType === 'feature' && isMetamagicFeature(action.sourceId);
  const slottedSpell = (spell?.level ?? 0) > 0 && (spell?.casting_origin !== 'feature' || isDivineMagicGrant(character, spell.spell_id) || isPsionicSpell(character,spell.spell_id) || isClockworkSpell(character,spell.spell_id) || (spell.spell_id==='darkness'&&hasShadowDarkness(character)) || isMagicalSecret(character, spell.spell_id) || isArtificerPrepared(character, spell.spell_id));
  const slots = slottedSpell ? combatSpellMethods(character, spell?.spell_id ?? '', spell?.level ?? 0) : [];
  // Multiple resource pools always require an explicit choice. Never switch pools after exhaustion.
  const slotId = slot || (slots.length === 1 ? slots[0].id : '');
  const selectedSlot = slots.find((item) => item.id === slotId);
  const sources = spell ? castingSources(character, spell) : [];
  const sourceRequired = sources.length > 1;
  const selectedClass = selectedSlot?.psionicSorcery||selectedSlot?.shadowDarkness ? 'sorcerer' : selectedSlot?.wizardCasting ? 'wizard' : sources.includes(castingClass) ? castingClass : undefined;
  const effectiveSource=selectedClass ?? (sources.length===1?sources[0]:spell?.spellcasting_source);
  const psionic=usePsionicMaterials(character,spell,!!selectedSlot?.psionicSorcery,zh);
  const artificerFocus = useArtificerFocus(character, spell, effectiveSource);
  const focusSpell = spell && selectedSlot?.psionicSorcery ? psionicEffectiveSpell(spell) : spell && effectiveSource === 'artificer' ? withArtificerMaterialComponent(spell) : spell;
  const metamagicPreview = spell ? prepareCastMetamagic(character, focusSpell!, metamagic, { castLevel: spell.level ? selectedSlot?.level ?? spell.level : 0, twin: metamagic === 'twinned' ? twinChoice(twin) : undefined, extendedMode: metamagic === 'extended' ? extendedMode : undefined, targets: targetChoice, damageConversion: metamagic === 'transmuted' ? damageConversion : undefined }) : null;
  const heart=useHeartStorm(character,spell,metamagicPreview?.damageConversion);
  const glyph = useGlyphInscription(spell?.spell_id, character, combat, selectedSlot, zh, busy);
  const faithfulHound = useFaithfulHoundSetup(spell?.spell_id,zh,busy);
  const symbol = useSymbolInscription(spell?.spell_id, zh, busy);
  const dimension=useDimensionDoor(character,spell?.spell_id,metamagic==='distant');
  const landing=useMistyStep(character,spell?.spell_id);
  const tempest=useTempestuousMagic(character,spell?.spell_id,spell?.level??0,metamagicPreview?.spell.casting_time??spell?.casting_time??'');
  const metamagicBlocked = !!metamagicPreview?.error || (metamagicPreview?.cost ?? 0)+(selectedSlot?.psionicSorcery?selectedSlot.level:selectedSlot?.shadowDarkness?2:0) > availableMetamagicPoints(character) || (selectedSlot?.psionicSorcery?selectedSlot.level:selectedSlot?.shadowDarkness?2:0) > availableSorceryPoints(character);
  const unprepared=!!spell&&!!spell.level&&(effectiveSource==='artificer'?!isArtificerPrepared(character,spell.spell_id):effectiveSource==='wizard'?!isWizardPrepared(character,spell.spell_id,effectiveSource):isUnpreparedSpell(spell,effectiveSource));
  const shapeSpellIssue = spell ? wildShapeSpellIssue(character, spell, selectedClass ?? (sources.length === 1 ? sources[0] : null)) : null;
  const canCastSource = (!sourceRequired || !!selectedClass) && !unprepared && !armorSpellIssue(character);
  const wildActionBlocked=!!spell&&!!spellActionIssue(combat,metamagicPreview?.spell.casting_time??spell.casting_time??'',spellActionChoice(wildActionId));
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
  const resource = action.classAbility || clericPassive || druidPassive || toolPassive || draconicPassive || affinityPassive || stormPassive || shadowPassive || gravePassive || bombardmentPassive || chaosPassive || psychicPassive || psionicPassive ? undefined : combatResource(character, action);
  const resourceAmount = Number(amount);
  const canSpend = resource && amount.trim() && Number.isInteger(resourceAmount) && resourceAmount > 0 && resourceAmount <= resource.remaining;
  const updateOutcome = (value: Outcome) => setOutcomes((previous) => ({ ...previous, [currentBeam]: value }));

  async function perform(work: () => Promise<void>) {
    if (busy || inFlight.current || action.unavailable) return;
    inFlight.current = true;
    setError(false);
    try { await work(); }
    catch { setError(true); }
    finally { inFlight.current = false; }
  }

  function quickRoll(kind: RollRecord['kind']) {
    if (trackedSpellRoll || trackedCustomAttack) return;
    return perform(async () => {
      if (kind === 'damage' && (domainChoice.maximize || domainChoice.graveId)) {
        const saved = await enhanced.run({ ability: 'cleric-domain-damage', actionId: action.id, enabled, critical: outcome === 'critical', hit: outcome === 'hit' || outcome === 'critical', beam: currentBeam, context, choice: { ...domainChoice, attackId: combat.classState.cleric.domains.graves.find((grave) => grave.id === domainChoice.graveId && grave.status === 'hit' && grave.self)?.attackId ?? originalAttack?.id } });
        if (saved) { setEnhancedCurrent(true); if (domainChoice.graveId) setDomainChoice({ ...domainChoice, graveId: undefined, firstHit: false, modifiers: [] }); }
        return;
      }
      setEnhancedCurrent(false);
      const record = rollAction(action, character, { kind, mode, context, critical: outcome === 'critical', enabled, zh, beam: currentBeam });
      if (!await onRecord(record)) throw new Error('Not saved');
      setResult(record);
      if (kind === 'attack') {
        const dice = record.rows[0].dice;
        const kept = record.mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
        updateOutcome(kept === 20 ? 'critical' : kept === 1 ? 'miss' : 'pending');
      }
    });
  }

  function spend(command: CharacterAction, message: { cn: string; en: string }) {
    return perform(async () => {
      if (!await onAction(command)) throw new Error('Not saved');
      if (inlineCast && command.type === 'resolveClassAction' && command.selection.ability === 'cast-spell') {
        inlineCast.onRecorded(command.requestId, selectedSlot?.id);
      } else setNotice(message);
    });
  }

  return <article data-testid={`combat-action-${action.id}`} className={inlineCast ? 'v3-inline-action-form min-w-0 space-y-2' : 'min-w-0 space-y-2 px-4 py-3 hover:bg-card sm:px-5'}>
    {!trackedSpellRoll && !trackedCustomAttack && !action.weapon && action.attackBonus !== undefined && <AttackConditionControls character={character} zh={zh} context={context} onChange={setContext} mode={mode} disabled={busy} />}
    {!inlineCast && <div className="grid min-w-0 grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto]">
      <button aria-label={l(`${favorite ? '取消收藏' : '收藏'} ${name}`, `${favorite ? 'Unfavorite' : 'Favorite'} ${name}`)} aria-pressed={favorite} disabled={busy}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-warning hover:bg-warning-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40" onClick={onFavorite}><Star className={cn('size-4', favorite && 'fill-current')} /></button>
      <button data-testid="action-details" aria-label={l(`${name} 规则与高级操作`, `${name} rules and advanced options`)} className="min-h-11 min-w-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onDetails(action.attackBonus !== undefined ? 'attack' : 'damage')}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold leading-6 [overflow-wrap:anywhere]"><CombatRulesPopover action={action} character={character} zh={zh} />{action.preset && <Bookmark className="size-3 shrink-0 text-warning" />}<span className={`rounded border px-1.5 py-0.5 text-xs font-medium ${action.category === 'reaction' ? 'border-success-edge bg-success-surface text-success' : 'border-border bg-recess text-muted-foreground'}`}>{({ action: l('动作', 'Action'), bonus: l('附赠', 'Bonus'), reaction: l('反应', 'Reaction'), other: l('其他', 'Other') })[action.category]}</span></span>
        <span className="mt-1 block text-sm text-muted-foreground">{action.unavailable ? l('来源已失效', 'Source unavailable') : [action.sourceType === 'weapon' ? l('武器', 'Weapon') : spell ? spell.level ? l(`${spell.level} 环法术`, `Level ${spell.level}`) : l('戏法', 'Cantrip') : action.sourceType === 'feature' ? l('特性', 'Feature') : l('自定义', 'Custom'), action.range ? localizeSpellRange(action.range, zh ? 'zh' : 'en') : '', action.beams > 1 ? l(`${action.beams} 束，分别掷骰`, `${action.beams} beams, separate rolls`) : '', action.save ? `DC ${action.save.dc}` : ''].filter(Boolean).join(' · ')}</span>
      </button>
      <div className="col-start-2 flex min-w-0 flex-wrap gap-2 sm:col-start-3">
        {!trackedSpellRoll && !trackedCustomAttack && !action.weapon && action.attackBonus !== undefined && <button data-testid="quick-attack" className={cn(combatButton, 'min-w-20 tabular-nums')} disabled={busy || action.unavailable || cannotRoll} onClick={(event) => { if (event.detail < 2) void quickRoll('attack'); }} aria-label={l(`${name} 掷命中`, `${name} roll attack`)}>{l('命中', 'Hit')} <span data-testid={action.sourceType === 'weapon' && !action.preset ? `weapon-attack-${action.sourceId}` : undefined}>{signed(action.attackBonus)}</span></button>}
        {!trackedSpellRoll && !trackedCustomAttack && !action.weapon && action.parts.length > 0 && <button data-testid="quick-damage" className={cn(combatButton, 'min-w-24 tabular-nums border-success-edge bg-success-surface text-success')} disabled={busy || action.unavailable || cannotRoll || !included.length || outcome === 'miss' || !domainDamageReady(character, combat, domainChoice, outcome === 'hit' || outcome === 'critical', action.id)} title={formula} aria-label={l(`${name} 掷伤害`, `${name} roll damage`)} onClick={(event) => { if (event.detail < 2) void quickRoll('damage'); }}><Dices className="size-4 shrink-0" /><span data-testid={action.sourceType === 'weapon' && !action.preset ? `weapon-damage-${action.sourceId}` : undefined} className="max-w-32 truncate">{formula || l('伤害', 'Damage')}</span></button>}
        {(trackedSpellRoll || trackedCustomAttack) && <button className={combatButton} disabled={busy || action.unavailable} onClick={() => onConfigure(enabled)}>{action.preset ? l('编辑预设', 'Edit preset') : l('保存预设', 'Save preset')}</button>}
        {rollable && <button data-testid="quick-options" className={cn(combatButton, 'w-11 px-2')} aria-label={l(`${name} 掷骰设置`, `${name} roll settings`)} aria-expanded={expanded} aria-controls={`quick-options-${action.id}`} onClick={() => setExpanded(!expanded)}><SlidersHorizontal className="size-4" /></button>}
        {!metamagicFeature && !psionicPassive && !psychicPassive && !chaosPassive && !bombardmentPassive && !gravePassive && !shadowPassive && !stormPassive && !draconicPassive && !affinityPassive && !toolPassive && !druidPassive && !clericPassive && !creationPassive && !weaponStylePassive && !attackFeature && !trackedCustomAttack && !rollable && !slottedSpell && !resource && !action.classAbility && !action.weapon && <button className={combatButton} disabled={busy || action.unavailable} onClick={() => onConfigure(enabled)}>{l('配置骰组', 'Add dice')}</button>}
      </div>
    </div>}

    {rollable && <div className="ml-14 space-y-2"><DomainDamageOptions actionId={action.id} character={character} zh={zh} disabled={busy} parts={included} attack={action.attackBonus !== undefined} value={domainChoice} onChange={(choice) => { setDomainChoice(clericDamageChoiceSchema.parse(choice)); const selected = combat.classState.cleric.domains.graves.find((grave) => grave.id === choice?.graveId); if (selected?.natural === 20) updateOutcome('critical'); else if ((choice?.firstHit || selected?.status === 'hit') && outcome === 'pending') updateOutcome('hit'); }} /><GuidedStrikeControl character={character} zh={zh} busy={busy} onAction={onAction} attackId={(currentAttack(combat)?.sourceActionId === action.id ? currentAttack(combat)?.id : originalAttack?.id)} /></div>}
    {enhanced.error && <p role="alert" className="ml-14 text-sm text-primary">{l('请检查命中、诅咒目标、骰组与引导神力次数。', 'Check the hit, curse target, dice and Channel Divinity uses.')}</p>}
    {!trackedSpellRoll && !trackedCustomAttack && action.beams > 1 && <label className="ml-14 flex min-w-0 items-center gap-2 text-sm">{l('本次光束', 'Current beam')}<select aria-label={l('本次光束', 'Current beam')} className={cn(combatInput, 'w-auto max-w-full')} value={currentBeam} onChange={(event) => setBeam(Number(event.target.value))}>{Array.from({ length: action.beams }, (_, i) => <option key={i} value={i + 1}>{l(`第 ${i + 1} 束 / ${action.beams}`, `Beam ${i + 1} / ${action.beams}`)}</option>)}</select></label>}
    {rollable && <p className="ml-14 text-sm text-muted-foreground">{[mode !== 'normal' && action.attackBonus !== undefined ? mode === 'advantage' ? l('优势命中', 'Attack with advantage') : l('劣势命中', 'Attack with disadvantage') : '', outcome === 'critical' ? l('本次伤害按暴击结算', 'Critical damage selected') : outcome === 'miss' ? l('本次未命中；可在设置中调整', 'Miss; adjust in roll settings if needed') : '', ...included.filter((part) => part.optional).map((part) => zh ? part.name : part.nameEn || part.name)].filter(Boolean).join(' · ')}</p>}

    {weaponStylePassive && <p className="ml-14 text-sm" data-testid="weapon-style-summary">{fightingStyles?.dueling ? l('对决已接入武器伤害，按持握和装备自动判断。', 'Dueling applies to weapon damage when the grip and equipment qualify.') : fightingStyles?.twoWeapon ? l('双武器战斗已接入附赠攻击，请在武器行选择本击用途。', 'Two-Weapon Fighting applies to bonus attacks; choose the attack use in the weapon row.') : l('请在角色编辑中选择战斗风格。', 'Choose a fighting style when editing your character.')}</p>}
    {creationPassive && <p className="ml-14 text-sm">{action.sourceId === MOTE ? l('自动联动诗人激励：检定重掷、攻击雷鸣与豁免临时生命，在授予及使用激励时选择。', 'Linked to Bardic Inspiration: check rerolls, attack thunder and save temporary HP; choose when granting and using inspiration.') : l('造物表演已应用当前数量、体型与无金币上限规则。', 'Performance of Creation applies the current quantity, size and unlimited-value rules.')}</p>}
    {trackedCustomAttack && <div className="ml-0 sm:ml-14"><CustomAttackControls character={character} presetId={action.preset!.id} zh={zh} busy={busy} onAction={onAction}/></div>}
    {action.weapon && <div className="ml-14"><WeaponActionControls action={action} character={character} zh={zh} busy={busy} onAction={onAction} onConfigure={onConfigure} /></div>}
    {action.classAbility && <div className="ml-14"><ClassActionControls ability={action.classAbility} character={character} zh={zh} busy={busy} onAction={onAction} onOpenChecks={onOpenChecks} /></div>}
    {action.classAbility === 'font-of-magic' && onChoosePointUse && <SorceryPointUses character={character} zh={zh} busy={busy} onChoose={onChoosePointUse} />}
    {metamagicFeature && <div className="ml-14"><MetamagicFeatureSummary character={character} featureId={action.sourceId} zh={zh} /></div>}
    {!inscribesGlyph && !inscribesSymbol && spell&&(spellSavingThrow(spell)||requiresVisibleSpellTargets(spell))&&!isSaveMetamagic(metamagic)&&metamagic!=='twinned'&&(combat.classState.sorcerer.surge?.seeInvisible||sightTargetsSelected)&&<label className="flex min-h-11 items-center gap-2"><input data-testid="spell-use-sight-targets" type="checkbox" checked={sightTargetsSelected} onChange={e=>{setSightTargetsSelected(e.target.checked);setSpellTargets(emptySpellTargets());}}/>{l('记录本次施法的可见目标与浪涌视力','Record visible targets and surge sight for this cast')}</label>}
    {symbol.control}
    {glyph.control}
    {faithfulHound.control}
    {!inscribesGlyph && !inscribesSymbol && (surgeTargets||sightTargets)&&spell&&targetChoice&&<div className="space-y-2">{surgeTargets&&<p>{l('狂野浪涌将使本次法术的目标豁免具有劣势。','Wild Surge will impose disadvantage on saves against this spell.')}</p>}<SpellTargetControls character={character} spell={spell} value={targetChoice} onChange={setSpellTargets} zh={zh} busy={busy}/></div>}
    {spell && (slottedSpell || spell.level === 0) && <div className="ml-14 space-y-2"><MetamagicControls castLevel={spell.level ? selectedSlot?.level ?? spell.level : 0} twin={twin} onTwinChange={setTwin} character={character} spell={focusSpell!} zh={zh} busy={busy} value={metamagic} onChange={(value) => { setMetamagic(value); setExtendedMode(undefined); setDamageConversion({}); setSpellTargets(emptySpellTargets()); setTwin(emptyTwinDraft()); }} targets={spellTargets} onTargetsChange={setSpellTargets} extendedMode={extendedMode} onExtendedModeChange={setExtendedMode} damageConversion={damageConversion} onDamageConversionChange={setDamageConversion} /></div>}
    {spell && <div className="ml-14">{psionic.control}<ArtificerFocusControls character={character} draft={artificerFocus} zh={zh} busy={busy}/></div>}
    {spell&&<div className="ml-14"><DimensionDoorChoice character={character} draft={dimension} zh={zh}/><MistyStepChoice draft={landing} zh={zh}/><TempestuousControls character={character} onAction={onAction} draft={tempest} zh={zh} busy={busy}/></div>}
    {spell&&<div className="ml-14"><HeartStormControls draft={heart} zh={zh} busy={busy}/></div>}
    {spellTempHp.kind && <div className="ml-14"><SpellTempHpCastFields draft={spellTempHp} zh={zh} busy={busy} /></div>}
    {sourceRequired && <div className="ml-14"><CastingClassControl sources={sources} value={selectedClass} onChange={setCastingClass} zh={zh} busy={busy || !!selectedSlot?.wizardCasting || !!selectedSlot?.shadowDarkness || !!selectedSlot?.psionicSorcery} /></div>}
    {spell && armorSpellIssue(character) && <p className="text-sm" data-testid="armor-casting-issue">{armorSpellIssue(character, zh)}</p>}
    {shapeSpellIssue && <p className="ml-14 text-sm text-muted-foreground">{l('当前形态不能施放此法术；需要符合野兽施法／大德鲁伊的职业与材料要求。', shapeSpellIssue)}</p>}
    {markingSpell && <div className="ml-14"><MarkTargetFields spellId={spell!.spell_id} character={character} value={markDraft} onChange={setMarkDraft} zh={zh} busy={busy} /></div>}
    {markingSpell && <div className="ml-14"><TargetMarkLifecycle spellId={spell!.spell_id} character={character} zh={zh} busy={busy} onAction={onAction} /></div>}
    {spell?.spell_id==='darkness'&&<div className="ml-14"><ShadowDarknessStatus character={character} zh={zh} busy={busy} onAction={onAction}/></div>}
    {spell&&(!!wildActionId||/^1 action$/i.test((metamagicPreview?.spell.casting_time??spell.casting_time??'').trim()))&&<SpellActionChoice character={character} zh={zh} value={wildActionId} onChange={setWildActionId}/>}
    {wildActionBlocked&&<p role="alert">{l('本次施法没有可用的所选动作，请选择有效来源或开始下一回合。','The selected action is unavailable for this cast. Choose an available source or start your next turn.')}</p>}
    {slottedSpell && <div className="ml-14 grid max-w-lg min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2">
      <select data-testid="quick-slot" aria-label={l(`${name} 法术位`, `${name} spell slot`)} className={combatInput} value={slotId} disabled={busy || action.unavailable} onChange={(event) => setSlot(event.target.value)}>
        <option value="">{slots.length ? l('选择法术位', 'Choose spell slot') : l('无可用法术位', 'No spell slots')}</option>
        {slots.map((item) => <option key={item.id} value={item.id} disabled={!item.remaining}>{combatSlotLabel(item, zh)} · {l(`${item.level} 环`, `Level ${item.level}`)} · {combatSlotAvailability(item,zh)}</option>)}
      </select>
      <button data-testid="quick-cast" className={combatPrimary} disabled={busy || !canCastSource || !!shapeSpellIssue || action.unavailable || !selectedSlot?.remaining || isRaging(character) || cannotAct(character) || wildActionBlocked || !!spellTimingIssue || metamagicBlocked || markBlocked || spellTempHp.blocked || artificerFocus.blocked || symbol.blocked || glyph.blocked || faithfulHound.blocked || psionic.blocked || tempest.blocked || heart.blocked || landing.blocked || dimension.blocked} onKeyDown={(event) => { if (event.repeat) event.preventDefault(); }} onClick={(event) => { if (event.detail < 2 && selectedSlot?.remaining) void spend(castCombatSpell(character, spell!.spell_id, { ...spellActionChoice(wildActionId),slot: selectedSlot, presetId: trackedSpellRoll ? action.preset?.id : undefined, castingClass: selectedClass, symbol: symbol.choice, glyph: glyph.choice, faithfulHound: faithfulHound.choice, dimensionDoor:dimension.choice, teleport:landing.choice, heartStorm:heart.choice, tempestuous:tempest.choice, artificerFocus: artificerFocus.choice, psionicMaterials:psionic.choice, metamagic: metamagic, extendedMode: metamagic === 'extended' ? extendedMode : undefined, targets: targetChoice, twin: metamagic === 'twinned' ? twinChoice(twin) : undefined, damageConversion: metamagicPreview?.damageConversion, targetMark: markChoice, temporaryHp: spellTempHp.choice }), { cn: selectedSlot.psionicSorcery?`已施放 · 灵能术法消耗${selectedSlot.level}术法点`:selectedSlot.shadowDarkness?'已施放 · 幽暗之瞳消耗2术法点':selectedSlot.wizardCasting?`已施放 · ${combatSlotLabel(selectedSlot,true)} ${selectedSlot.level} 环`:`已施放 · 消耗${combatSlotLabel(selectedSlot, true)} ${selectedSlot.level} 环法术位`, en: selectedSlot.psionicSorcery?`Cast · Psionic Sorcery spent ${selectedSlot.level} SP`:selectedSlot.shadowDarkness?'Cast · Eyes of the Dark spent 2 SP':selectedSlot.wizardCasting?`Cast · ${combatSlotLabel(selectedSlot,false)} level ${selectedSlot.level}`:`Cast · spent ${combatSlotLabel(selectedSlot, false).toLowerCase()} level ${selectedSlot.level} slot` }); }}>{l('施放', 'Cast')}</button>
      {spellTimingIssue && <p className="col-span-2 text-sm">{spellTimingHint}</p>}
    </div>}
    {spell?.level === 0 && <div className="ml-14"><button data-testid="quick-cast-cantrip" className={combatPrimary} disabled={busy || !canCastSource || !!shapeSpellIssue || action.unavailable || isRaging(character) || cannotAct(character) || wildActionBlocked || !!spellTimingIssue || metamagicBlocked || markBlocked || spellTempHp.blocked || artificerFocus.blocked || symbol.blocked || glyph.blocked || faithfulHound.blocked || psionic.blocked || tempest.blocked || heart.blocked || landing.blocked || dimension.blocked} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void spend(castCombatSpell(character, spell.spell_id, { ...spellActionChoice(wildActionId),presetId: trackedSpellRoll ? action.preset?.id : undefined, castingClass: selectedClass, symbol: symbol.choice, glyph: glyph.choice, faithfulHound: faithfulHound.choice, dimensionDoor:dimension.choice, teleport:landing.choice, heartStorm:heart.choice, tempestuous:tempest.choice, artificerFocus: artificerFocus.choice, psionicMaterials:psionic.choice, metamagic: metamagic, extendedMode: metamagic === 'extended' ? extendedMode : undefined, targets: targetChoice, twin: metamagic === 'twinned' ? twinChoice(twin) : undefined, damageConversion: metamagicPreview?.damageConversion, targetMark: markChoice, temporaryHp: spellTempHp.choice }), { cn: '已施放戏法', en: 'Cantrip cast' }); }}>{l('施放戏法', 'Cast cantrip')}</button></div>}
    {spell?.ritual===1&&<ArtificerRitualControls character={character} zh={zh} busy={busy} onAction={onAction} spellId={spell.spell_id}/>}
    {spell?.ritual===1&&<WizardRitualControls character={character} zh={zh} busy={busy} onAction={onAction} spellId={spell.spell_id}/>}
    {unprepared && <p className="text-sm text-destructive" role="status">{l('尚未准备此法术，请先在法术页准备。', 'This spell is not prepared. Prepare it in Spells first.')}</p>}
    {trackedSpellRoll && action.parts.some(part => !part.optional && part.damageType !== 'healing') && <p className="sm:ml-14 text-sm">{l('基础骰组', 'Base dice')}: {action.parts.filter(part => !part.optional && part.damageType !== 'healing').map(part => partFormula(part, character, false)).join(' + ')}</p>}
    {!inlineCast && trackedSpellRoll && <p className="sm:ml-14 text-sm">{l('施放后在本次记录中结算伤害与目标；符合条件的攻击自动加入标记附伤。', 'Cast, then resolve damage and targets in that record; qualifying attacks add mark damage automatically.')}</p>}
    {!inlineCast && spell && <div className="sm:ml-14"><SpellRollResults character={character} spellId={spell.spell_id} zh={zh} busy={busy} onAction={onAction} /></div>}
    {!inlineCast && spell && <div className="sm:ml-14"><SpellSaveResults character={character} spellId={spell.spell_id} zh={zh} busy={busy} onAction={onAction} /></div>}
    {!inlineCast && spell && (slottedSpell || spell.level === 0) && <div className="ml-14"><SpellCastReceipt character={character} spellId={spell.spell_id} zh={zh} /></div>}
    {inlineCast && trackedSpellRoll && <button className={combatButton} disabled={busy || action.unavailable} onClick={() => onConfigure(enabled)}>
      {action.preset ? l('编辑预设', 'Edit preset') : l('保存预设', 'Save preset')}</button>}
    {action.sourceId===EMPOWERED_HEALING&&<AlliedHealingControls character={character} zh={zh} busy={busy} onAction={onAction}/>}
    {psionicPassive&&<p className="ml-14 text-sm">{action.sourceId==='clockwork-soul--clockwork-magic--lvl1'?l('赠法自动加入列表；在法术页选择秩序显现并进行升级替换。','Bonus spells are added automatically; select a manifestation and level-up replacements on the Spells tab.'):action.sourceId==='aberrant-mind--psionic-spells--lvl1'?l('赠法自动加入法术列表；升级替换请到法术页的灵能法术面板。','Bonus spells are added automatically; use the Psionic Spells panel on the Spells tab for level-up replacements.'):l('在对应灵能法术的施放方式中选择灵能术法，按环级支付术法点；消耗材料仍需选择并支付。','Choose Psionic Sorcery in a psionic spell’s casting method to pay its level in sorcery points; select and pay consumed materials when required.')}</p>}
    {psychicPassive&&<p className="ml-14 text-sm">{l('心灵伤害抗性自动结算；在自身豁免中选择抵抗魅惑／恐慌以获得优势。','Psychic damage resistance is automatic; choose charmed/frightened in your saving throw to apply advantage.')}</p>}
    {chaosPassive&&<p className="ml-14 text-sm">{l('触发浪涌时在浪涌记录中掷两次d100，再选择其中一个。','When a surge triggers, roll two d100 results in its record and choose one.')}</p>}
    {bombardmentPassive&&<p className="ml-14 text-sm">{l('在本次法术伤害记录中选择最大骰值并追加法术轰击骰，每回合一次。','Choose a maximum die in the spell damage record to add Spell Bombardment, once per turn.')}</p>}
    {gravePassive&&<p className="ml-14 text-sm">{l('在生命区的伤害类型与修正中，选择本次归零时尝试终焉之力。仅成功消耗长休次数。','In HP damage modifiers, choose to attempt Strength of the Grave when this damage drops you to 0. Only success spends the long-rest use.')}</p>}
    {shadowPassive&&<p className="ml-14 text-sm">{l('黑暗视觉120尺；术士3级起赠送黑暗术。在黑暗术行选择法术位或2术法点施放。','Darkvision 120 ft. From sorcerer level 3, Darkness is a bonus spell; choose a slot or 2 sorcery points in its spell row.')}</p>}
    {stormPassive&&<p>{action.sourceId==='storm-sorcery--heart-of-the-storm--lvl6'?l('闪电与雷鸣抗性参与受伤结算；在合格有环法术的施放入口选择风暴之心，记录10尺内可见目标的爆发伤害。','Lightning and thunder resistance applies when receiving damage. Select Heart of the Storm when casting a qualifying leveled spell to record eruption damage to visible creatures within 10 ft.'):action.sourceId==='storm-sorcery--wind-speaker--lvl1'?l('原初语已计入语言派生；可理解水族语、气族语、火族语和土族语，并被使用这些方言的生物理解。','Primordial is included in derived languages. You understand and are understood by speakers of Aquan, Auran, Ignan and Terran.'):l('在有环法术的施放入口选择暴风魔法，同时记录施法前／后的10尺内飞行并消耗附赠动作。','Choose Tempestuous Magic in a leveled spell’s casting controls to record flight up to 10 ft before/after casting and spend the bonus action.')}</p>}
    {affinityPassive&&<><p>{l('在本次施法伤害中选择元素亲和；一组伤害加魅力修正，可同时支出1术法点获得对应抗性1小时。','Choose Elemental Affinity with this cast’s damage: add Charisma to one roll, optionally spending 1 sorcery point for matching resistance for 1 hour.')}</p><ElementalAffinityResistance character={character} zh={zh} busy={busy} onAction={onAction}/></>}
    {draconicPassive&&<p data-testid="draconic-resilience-summary" className="text-sm">{ownsSorcererOriginFeature(character,'draconic',1,'draconic-resilience')?l('被动：每个术士等级使生命上限增加1；未穿甲时可用13＋敏捷修正计算AC，盾牌正常加成。已计入规则派生值，不需要掷骰或消耗资源。','Passive: +1 maximum HP per sorcerer level. While unarmored, AC can use 13 + Dexterity; shields add normally. Included in derived rules values; no roll or resource cost.'):l('需要龙族血脉术士的龙族韧性。','Requires Draconic Resilience from the Draconic Bloodline.')}</p>}
    {toolPassive && <p data-testid="tool-expertise-summary" className="text-sm">{hasToolExpertise(character) ? l('被动：工具检定使用已记录的工具熟练时，熟练加值翻倍一次。不消耗动作或次数。', 'Passive: tool checks using a recorded tool proficiency double proficiency once. No action or uses spent.') : l('需要真实的奇械师6级工具专精特性。', 'Requires the actual level 6 artificer Tool Expertise feature.')} <a className="inline-flex min-h-11 items-center underline" href="#ability-checks">{l('进行工具检定', 'Make a tool check')}</a></p>}
    {druidPassive && <p className="ml-14 text-sm" data-testid="druid-passive-summary">{action.sourceId === DRUID_FEATURES.circleForms ? l('结社形态提高可选野兽的 CR 上限，已计入荒野形态列表。', 'Circle Forms increases the beast CR limit used by the Wild Shape list.') : l('德鲁伊 6 级起，野兽形态的攻击在克服非魔法攻击抗性和免疫时视为魔法攻击；已标记在形态攻击记录中。', 'From druid level 6, beast-form attacks count as magical for overcoming resistance and immunity to nonmagical attacks; form attack records include this flag.')}</p>}
    {clericPassive && <p className="ml-14 text-sm" data-testid="cleric-passive-summary">{action.sourceId.startsWith('destroy-undead') ? l(`驱散不死生物时，豁免失败且 CR 不超过 ${destroyUndeadCR(character) ?? '—'} 的目标会被摧毁。`, `Turn Undead destroys targets with a failed save and CR up to ${destroyUndeadCR(character) ?? '—'}.`) : action.sourceId === 'divine-intervention-improvement' ? l('神圣干预在牧师 20 级自动成功，使用上方同名操作。', 'Divine Intervention automatically succeeds at cleric level 20; use its action row.') : l('所有引导神力效果共用次数；在具体能力行选择目标并结算。', 'All Channel Divinity effects share uses; choose targets and resolve in each ability row.')}</p>}
    {attackFeature && <p className="ml-14 text-sm" data-testid="attack-feature-summary">{[BATTLE_MAGIC, 'eldritch-knight--war-magic--lvl7', 'eldritch-knight--improved-war-magic--lvl18'].includes(action.sourceId) ? l('施放符合条件的法术后，可以从本次施法记录结算附赠武器攻击。', 'After casting a qualifying spell, resolve its bonus weapon attack from the cast record.') : l('从武器操作打开多次攻击，按当前职业等级逐击结算。', 'Open multiple attacks from a weapon’s controls to resolve each strike for your current class levels.')}</p>}
    {spell?.casting_origin === 'feature' && !isMagicalSecret(character, spell.spell_id) && !isDivineMagicGrant(character, spell.spell_id) && !isPsionicSpell(character,spell.spell_id)&&!isClockworkSpell(character,spell.spell_id) && !(spell.spell_id==='darkness'&&hasShadowDarkness(character)) && !isArtificerPrepared(character, spell.spell_id) && (spell.level ?? 0) > 0 && <p className="ml-14 text-sm text-muted-foreground">{l('特性施法：按来源次数结算。', 'Feature casting: use the source’s usage rules.')}</p>}
    {resource && <div className="ml-14 flex min-w-0 flex-wrap items-center gap-2 text-sm"><span className="tabular-nums">{l('剩余', 'Remaining')} {resource.remaining}/{resource.max}</span>
      <input aria-label={l(`${name} 消耗数量`, `${name} amount to spend`)} className={cn(combatInput, 'w-20')} type="number" min={1} max={resource.remaining} value={amount} onChange={(event) => setAmount(event.target.value)} />
      <button data-testid="quick-resource" className={combatButton} disabled={busy || action.unavailable || !canSpend} onKeyDown={(event) => { if (event.repeat) event.preventDefault(); }} onClick={(event) => { if (event.detail < 2 && canSpend) void spend({ type: 'useFeatureResource', resourceId: resource.id, amount: resourceAmount }, { cn: `已记录消耗 ${resourceAmount}`, en: `Recorded ${resourceAmount} spent` }); }}>{l('扣除', 'Spend')}</button>
    </div>}

    {expanded && <div id={`quick-options-${action.id}`} data-testid="quick-settings" className="ml-14 min-w-0 space-y-2 rounded-md border border-border bg-recess p-3">
      {action.attackBonus !== undefined && <label className="flex flex-wrap items-center gap-2 text-sm">{l('命中方式', 'Attack mode')}<select aria-label={l('命中方式', 'Attack mode')} className={cn(combatInput, 'w-auto')} value={mode} onChange={(event) => setMode(event.target.value as RollRecord['mode'])}>{['normal', 'advantage', 'disadvantage'].map((value, i) => <option key={value} value={value}>{(zh ? ['普通', '优势', '劣势'] : ['Normal', 'Advantage', 'Disadvantage'])[i]}</option>)}</select></label>}
      {action.parts.length > 0 && !action.save && <label className="flex flex-wrap items-center gap-2 text-sm">{l('命中情况', 'Attack outcome')}<select aria-label={l('命中情况', 'Attack outcome')} className={cn(combatInput, 'w-auto')} value={outcome} onChange={(event) => updateOutcome(event.target.value as Outcome)}>{['pending', 'hit', 'miss', 'critical'].map((value, i) => <option key={value} value={value}>{(zh ? ['手动确认', '命中', '未命中', '暴击'] : ['Manual confirmation', 'Hit', 'Miss', 'Critical hit'])[i]}</option>)}</select></label>}
      {action.parts.filter((part) => part.optional).map((part) => <label key={part.id} className="flex min-h-11 items-start gap-2 py-2 text-sm"><input className="mt-1" type="checkbox" checked={enabled.includes(part.id)} onChange={(event) => setEnabledByBeam((previous) => ({ ...previous, [currentBeam]: event.target.checked ? [...enabled, part.id] : enabled.filter((id) => id !== part.id) }))} /><span className="min-w-0 [overflow-wrap:anywhere]">{zh ? part.name : part.nameEn || part.name} · {partFormula(part, character, outcome === 'critical')} {damageLabels[part.damageType][zh ? 0 : 1]}{part.condition && <span className="block text-muted-foreground">{zh ? part.condition : part.conditionEn || part.condition}</span>}</span></label>)}
      <div className="flex flex-wrap gap-2"><button className={combatButton} onClick={() => onDetails(result?.kind ?? (action.parts.length ? 'damage' : 'attack'), { mode, beam: currentBeam, outcomes, enabledByBeam: { ...enabledByBeam, [currentBeam]: enabled }, context })}>{l('高级掷骰', 'Advanced rolling')}</button><button className={combatButton} disabled={busy || action.unavailable} onClick={() => onConfigure(enabled)}>{action.preset ? l('编辑预设', 'Edit preset') : l('保存预设', 'Save preset')}</button></div>
    </div>}
    {shownResult && <details data-testid="quick-result" className="ml-14 min-w-0 rounded-md border border-success-edge bg-success-surface px-3">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 text-sm"><span role="status">{zh ? shownResult.name : shownResult.nameEn || shownResult.name} · {shownResult.kind === 'attack' ? l('命中', 'Attack') : l('伤害', 'Damage')} <strong className="ml-2 text-xl tabular-nums text-success">{shownResult.total}</strong></span><span className="text-muted-foreground">{l('骰点明细', 'Dice breakdown')}</span></summary>
      <div className="pb-3"><RollResult record={shownResult} zh={zh} /></div>
    </details>}
    {notice && <p role="status" className="ml-14 text-sm text-success">{zh ? notice.cn : notice.en}</p>}
    {error && <p role="alert" className="ml-14 text-sm text-primary">{actionError || l('操作未保存，请重试。', 'Not saved. Please retry.')}</p>}
  </article>;
}
