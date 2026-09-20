import {attackNatural} from '../../../shared/attack-d20';
import {tranceMinimum} from '../../../shared/trance-order-state';
import {RESTORE_BALANCE} from '../../../shared/restore-balance';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {combatProficiency} from '../../../shared/combat-character';
import { GlimmerDamageReceipt } from './GlimmerControls';
import { glimmerRecords } from '../../../shared/infiltrator-glimmer';
import type { GuardianRecord } from '../../../shared/perfected-guardian-state';
import { armorWeaponById, THUNDER_GAUNTLETS, LIGHTNING_LAUNCHER, LIGHTNING_EXTRA } from '../../../shared/armor-model';
import { FoeSlayerChoiceFields,FoeSlayerAfterControls } from './FoeSlayerControls';
import { ownsFoeSlayer } from '../../../shared/foe-slayer';
import { FOE_SLAYER,type FoeSlayerChoice } from '../../../shared/foe-slayer-state';
import { FavoredFoeChoiceControl } from './FavoredFoeControls';
import type { FavoredFoeChoice } from '../../../shared/favored-foe-state';
import { ownsFavoredFoe } from '../../../shared/favored-foe';
import { recordedMarkAttack } from '../../../shared/mark-attack';
import { FormAttackConditions } from './FormAttackConditions';
import { formTargetSchema, hasFormAttackTraits } from '../../../shared/druid-battle-state';
import { combatSlotLabel } from '../../lib/combat-costs';
import { currentAttack, domainDamageReady } from '../../../shared/cleric-domain-effects';
import { divineStrikeReady } from '../../../shared/cleric-weapons';
import { DivineStrikeSelection } from './DivineStrikeSelection';
import { DomainDamageOptions, GuidedStrikeControl } from './DomainDamageOptions';
import { clericDamageChoiceSchema } from '../../../shared/cleric-domain-state';
import { characterFightingStyles, twoWeaponPair } from '../../../shared/weapon-styles';
import { BardWeaponSelection } from './BardWeaponSelection';
import { BLADE_FLOURISH, PSYCHIC_BLADES } from '../../../shared/bard-weapons';
import { useRef, useState } from 'react';
import { Dices, SlidersHorizontal } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { ClassCombatCommand, ClassCombatSelection } from '../../../shared/class-combat';
import { readCombatState, weaponOptionsSchema, type DicePreset, type CombatState } from '../../../shared/combat';
import { hasCombatFeature, parseCombatJson } from '../../../shared/combat-character';
import { planWeaponRoll, type WeaponRollSelection } from '../../../shared/weapon-combat';
import { inventoryItemKey, inventoryItemLabel } from '../../../shared/inventory-identity';
import { combatSlots } from '../../lib/combat-costs';
import { damageLabels, partFormula, signed, type CombatAction } from '../../lib/combat-presets';
import { cn } from '../../lib/utils';
import { combatButton, combatInput, combatPrimary } from './styles';
import { UNARMED_STRIKE } from '../../../shared/martial-arts';
import { kiSaveDC } from '../../../shared/stunning-strike';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { attackContextSchema } from '../../../shared/effect-state';
import { AttackConditionControls } from './AttackConditionControls';
import { RollResult } from './RollResult';

export function WeaponActionControls({ action, character, zh, busy, onAction, onConfigure, strike: monkStrike, missile, initialOptions, sequence, onSequenceResolved, warPriest, guardian }: {
  action: CombatAction; character: CharacterRecord; zh: boolean; busy: boolean; onAction: (command: CharacterAction) => Promise<boolean>;
  onConfigure?: (enabled: string[], options: DicePreset['weaponOptions']) => void;
  initialOptions?: DicePreset['weaponOptions'];
  warPriest?: boolean;
  guardian?: GuardianRecord;
  onSequenceResolved?: () => void;
  sequence?: { sequenceId: string; source: 'action' | 'magic' | 'priest'; index: number; strike: NonNullable<CombatState['classState']['attacks']['action']>['strikes'][number] };
  missile?: NonNullable<CombatState['classState']['monk']['missile']>;
  strike?: { sequenceId: string; index: number; attackId: string | null; damageId: string | null; outcome: 'pending' | 'hit' | 'miss' | 'critical' };
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const strike = sequence ? { ...sequence.strike, sequenceId: sequence.sequenceId, index: sequence.index, outcome: (['hit', 'miss', 'critical'].includes(sequence.strike.outcome) ? sequence.strike.outcome : 'pending') as 'hit' | 'miss' | 'critical' | 'pending' } : guardian ? {sequenceId:guardian.id,index:0,attackId:guardian.attackId,damageId:guardian.damageId,outcome:guardian.outcome} : monkStrike ?? (missile ? { ...missile, sequenceId: missile.id, index: 0 } : undefined);
  const weapon = action.weapon!;
  const armorWeapon = armorWeaponById(weapon.id);
  const [tranceRaw,setTranceRaw]=useState('');
  const [restoreBalance,setRestoreBalance]=useState(false),[balanceRaw,setBalanceRaw]=useState('');
  const [handFree, setHandFree] = useState(false), [extraLightning, setExtraLightning] = useState(false);
  const combat = readCombatState(character.combat_state_json);
  const physicalWeapons = character.inventory.filter(item => item.equipment_id === weapon.id && item.quantity > 0);
  const [physicalKey, setPhysicalKey] = useState('');
  const [slayerDraft,setSlayerDraft]=useState<{turn:number;value?:FoeSlayerChoice}>(),[slayerWhen,setSlayerWhen]=useState<'attack'|'damage'>('damage');
  const slayerChoice=slayerDraft?.turn===combat.classState.turn?slayerDraft.value:undefined;
  const setSlayerChoice=(value:FoeSlayerChoice|undefined)=>setSlayerDraft({turn:combat.classState.turn,value});
  const [favoredFoe, setFavoredFoe] = useState<FavoredFoeChoice>();
  const [options, setOptions] = useState(() => weaponOptionsSchema.parse(action.preset?.weaponOptions ?? initialOptions ?? (!sequence && combat.classState.twoWeapon?.weaponId === weapon.id ? { offhand: { otherWeaponId: combat.classState.twoWeapon.otherWeaponId }, ability: combat.classState.twoWeapon.attackAbility, delivery: combat.classState.twoWeapon.delivery } : {})));
  const [cleric, setCleric] = useState(() => clericDamageChoiceSchema.parse(undefined));
  const [divineCreatureTurn, setDivineCreatureTurn] = useState<number | null>(null);
  const divineCreature = divineCreatureTurn === combat.classState.turn;
  const [bardTarget, setBardTarget] = useState('');
  const [attackAction, setAttackAction] = useState(false);
  const [afterAttackTurn, setAfterAttackTurn] = useState<number | null>(null);
  const [nearby, setNearby] = useState('');
  const [move, setMove] = useState(false);
  const [context, setContext] = useState(() => attackContextSchema.parse(undefined));
  const [formTarget, setFormTarget] = useState(() => formTargetSchema.parse({}));
  const [expanded, setExpanded] = useState(Boolean(initialOptions && !initialOptions.divineStrike));
  const [enabled, setEnabled] = useState(() => action.parts.filter((part) => part.optional && part.enabled && part.id !== 'hex').map((part) => part.id));
  const [smiteEnabled, setSmiteEnabled] = useState(Boolean(options.smite));
  const [stunTarget, setStunTarget] = useState('');
  const [stunSave, setStunSave] = useState<'pending' | 'passed' | 'failed'>('pending');
  const [hostile, setHostile] = useState(true);
  const [outcomeOverride, setOutcome] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [manualKind, setManualKind] = useState<'attack' | 'damage'>('damage');
  const [values, setValues] = useState<Record<string, string>>({});
  const [lastId, setLastId] = useState('');
  const [attackId, setAttackId] = useState('');
  const [error, setError] = useState(false);
  const lock = useRef(false);
  const retry = useRef<ClassCombatCommand | null>(null);
  const slots = combatSlots(character, 1);
  const selectedSlotId = options.smite ? options.smite.pool === 'pact' ? 'pact' : `${options.smite.pool}:${options.smite.level}` : slots.length === 1 ? slots[0].id : '';
  const slot = slots.find((entry) => entry.id === selectedSlotId);
  const offhand = options.offhand;
  const offhandState = offhand && combat.classState.twoWeapon?.weaponId === weapon.id && combat.classState.twoWeapon.otherWeaponId === offhand.otherWeaponId ? combat.classState.twoWeapon : null;
  const afterAttack = (Boolean(offhandState) || afterAttackTurn === combat.classState.turn) && combat.classState.ownTurn;
  const styles = characterFightingStyles(character);
  const pairs = [...new Map(character.inventory.filter((item) => item.equipment_id && twoWeaponPair(character, weapon, item.equipment_id)).map((item) => [item.equipment_id!, item])).values()];
  const boundGrave = combat.classState.cleric.domains.graves.find((grave) => grave.id === cleric.graveId && grave.status === 'hit' && grave.self);
  const attack = combat.history.find((record) => record.id === (offhandState?.attackId ?? strike?.attackId ?? (attackId || combat.classState.cleric.domains.graves.find((grave) => grave.id === cleric.graveId && grave.status === 'hit' && grave.self)?.attackId))) ?? (currentAttack(combat)?.sourceActionId === action.id ? currentAttack(combat) : undefined);
  const shape = combat.classState.druid.shape;
  const formHit = combat.classState.druid.weaponHits.find(hit => hit.weaponId === weapon.id && hit.shapeId === shape?.id && !hit.completed && hit.turn === combat.classState.turn && (strike ? hit.id === strike.attackId : offhandState ? hit.id === offhandState.attackId : !hit.scope));
  const lastWeaponAttack = !strike && !offhand && !formHit ? combat.history.find(record => record.kind === 'attack' && !record.adjustmentOf && record.sourceActionId === action.id) : undefined;
  // Never reopen an older hit after finishing the newest one. A natural 1 has no
  // pending damage; another deliberate attack can start with a fresh target.
  const lastWeaponNatural = lastWeaponAttack ? attackNatural(lastWeaponAttack) : null;
  const hasInfusedWeapon = combat.classState.artificer.infusions.items.some(item => item.equipmentId === weapon.id);
  const pendingWeapon = lastWeaponAttack?.markAttack && (lastWeaponAttack.markAttack.target || lastWeaponAttack.markAttack.weaponInfusion?.infusionId || hasInfusedWeapon || lastWeaponAttack.favoredByGods) && outcomeOverride !== 'miss' && lastWeaponNatural !== 1 && !combat.history.some(damage => damage.weaponDamageOf === lastWeaponAttack.id) ? lastWeaponAttack : undefined;
  const markAttackId = strike?.attackId ?? offhandState?.attackId ?? formHit?.id ?? pendingWeapon?.id;
  const frozenMark = markAttackId ? recordedMarkAttack(combat, markAttackId) : undefined;
  const actualTarget = guardian ? {target:guardian.target,creature:true} : frozenMark ?? context.attackTarget ?? { target: '', creature: true };
  const foeSlayer=combat.classState.usedThisTurn.includes('foe-slayer')?undefined:slayerChoice?.source==='enemy'?{...slayerChoice,enemy:{...slayerChoice.enemy,target:actualTarget.target}}:slayerChoice;
  const formContext = { ...context, attackTarget: !hasFormAttackTraits(shape?.form) && actualTarget.target.trim() ? { target: actualTarget.target.trim(), creature: actualTarget.creature } : undefined, formTarget: formHit?.target ?? formTarget, formAttackId: formHit?.id };
  const kept = formHit?.natural ?? sequence?.strike.natural ?? offhandState?.natural ?? boundGrave?.natural ?? (attack ? attackNatural(attack) : null);
  const outcome = sequence && kept === 20 ? 'critical' : sequence && kept === 1 ? 'miss' : outcomeOverride ?? (strike?.damageId ? strike.outcome : kept === 20 ? 'critical' : kept === 1 ? 'miss' : strike?.outcome ?? 'pending');
  const effectiveOptions = { ...options, ...(guardian ? {delivery:'melee' as const,offhand:undefined} : {}), ...(formHit ? { ability: formHit.ability, delivery: formHit.delivery, grip: formHit.grip } : {}), ...(sequence?.strike.attackId ? { ability: sequence.strike.attackAbility ?? undefined, delivery: sequence.strike.delivery ?? undefined, grip: sequence.strike.grip ?? undefined } : {}), ...(missile ? { delivery: 'ranged' as const } : {}), critical: outcome === 'critical', smite: smiteEnabled && slot ? { pool: slot.pact ? 'pact' as const : slot.created ? 'created' as const : 'regular' as const, level: slot.level, undeadOrFiend: options.smite?.undeadOrFiend ?? false } : undefined };
  const selection: WeaponRollSelection = { ability: 'weapon-roll', weaponId: weapon.id, presetId: action.preset?.id,
    armorWeapon: armorWeapon ? {handFree: handFree ? true : undefined, extraLightning: extraLightning && combat.classState.ownTurn && !combat.classState.usedThisTurn.includes(LIGHTNING_EXTRA)} : undefined,
    weaponItemKey: frozenMark?.weaponInfusion?.itemKey ?? (physicalKey || (physicalWeapons.length === 1 ? inventoryItemKey(physicalWeapons[0]) : undefined)),
    divineStrikeCreature: divineCreature,
    kind: 'damage', foeSlayer:slayerWhen==='damage'?foeSlayer:undefined, favoredFoe, attackId: pendingWeapon?.id, cleric: { ...cleric, attackId: boundGrave?.attackId ?? attack?.id }, context: formContext, afterAttack, offhandAttackId: offhandState?.attackId ?? undefined, bard: { target: bardTarget.trim(), attackAction: sequence ? sequence.source === 'action' : attackAction, slashingTargets: nearby.split(/[,，]/).map((value) => value.trim()).filter(Boolean), move }, options: effectiveOptions, hit: outcome === 'hit' || outcome === 'critical', hostileTarget: hostile, enabledParts: enabled,
    stunTarget: options.stunning ? stunTarget.trim() || undefined : undefined, stunSave };
  let plan: ReturnType<typeof planWeaponRoll> | undefined;
  try { plan = planWeaponRoll(character, combat, weapon, selection, undefined, missile ? 'deflected-missile' : undefined, markAttackId, guardian?.id); } catch { /* Invalid or removed sources stay editable. */ }
  let slayerAttackPlan:ReturnType<typeof planWeaponRoll>|undefined;
  if(slayerWhen==='attack'&&foeSlayer){try{slayerAttackPlan=planWeaponRoll(character,combat,weapon,{...selection,kind:'attack',attackId:undefined,foeSlayer},undefined,missile?'deflected-missile':undefined,undefined,guardian?.id);}catch{/* Keep invalid pre-roll choices editable. */}}
  const properties = parseCombatJson<string[]>(weapon.properties_json, []);
  const ranged = /ranged/i.test(weapon.subcategory ?? '');
  const sneakAvailable = hasCombatFeature(character, 'rogue', 1, 'sneak-attack') && (ranged || properties.includes('finesse'));
  const smiteAvailable = !missile && hasCombatFeature(character, 'paladin', 2, 'divine-smite') && !ranged && weapon.id !== UNARMED_STRIKE;
  const stunningAvailable = hasCombatFeature(character, 'monk', 5, 'stunning-strike') && !ranged && plan?.delivery === 'melee';
  const flourishAvailable = !guardian && !warPriest && (!sequence || sequence.source === 'action') && !missile && weapon.id !== UNARMED_STRIKE && hasCombatFeature(character, 'bard', 3, BLADE_FLOURISH);
  const psychicAvailable = hasCombatFeature(character, 'bard', 3, PSYCHIC_BLADES);
  const inspiration = parseCombatJson<Record<string, { max: number; used: number }>>(character.feature_resources_json, {})['rule:bard:bardic-inspiration'];
  const bardCost = Number(!!options.psychic) + Number(!!options.flourish && !options.flourish.master);
  const bardInvalid = (options.psychic || options.flourish) && (!bardTarget.trim() || !combat.classState.ownTurn || (inspiration?.max ?? 0) - (inspiration?.used ?? 0) < bardCost
    || (options.psychic && combat.classState.bard.psychicUsed) || (options.flourish && (!(sequence?.source === 'action' || attackAction) || combat.classState.usedThisTurn.includes('blade-flourish'))) || (move && combat.classState.reactionUsed));
  const ki = parseCombatJson<Record<string, { max: number; used: number }>>(character.feature_resources_json, {})['rule:monk:ki'];
  const sneakInvalid = options.sneak && (combat.classState.usedThisTurn.includes('sneak-attack') || plan?.mode === 'disadvantage' || (plan?.mode !== 'advantage' && !options.allyNearby));
  const cannotRoll = (!!armorWeapon && (!actualTarget.target.trim() || (weapon.id === THUNDER_GAUNTLETS && !frozenMark && !handFree))) || busy || (hasFormAttackTraits(shape?.form) && !(formHit?.target.target ?? formTarget.target).trim()) || Boolean(sequence?.source === 'magic' && ((combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus || (combat.classState.attacks.bonusUsed && !sequence.strike.attackId))) || cannotAct(character, combat) || (activeConditions(character, combat).has('charmed') && !context.targetNotCharmer) || !plan || action.unavailable || (character.current_hp ?? 0) <= 0 || Boolean(missile && !missile.weaponId && (!ki || ki.used >= ki.max));
  const balanceAvailable=!warPriest&&!missile&&(!strike||!!sequence)&&!guardian&&ownsSorcererOriginFeature(character,'clockwork-soul',1,RESTORE_BALANCE),balanceRemaining=Math.max(0,combatProficiency(character)-(combat.classState.sorcerer.balance?.used??0));
  const minimum=tranceMinimum(character,combat),tranceDice=tranceRaw.trim()?tranceRaw.trim().split(/[,，\s]+/).map(Number):undefined;
  const tranceRawAvailable=minimum>1&&!guardian&&!warPriest&&!missile&&(!strike||!!sequence)&&!restoreBalance;
  const tranceInvalid=tranceRawAvailable&&tranceDice&&(tranceDice.length!==(plan?.mode==='normal'?1:2)||tranceDice.some(n=>!Number.isInteger(n)||n<1||n>20));
  const balanceInvalid=restoreBalance&&(!balanceAvailable||!balanceRemaining||combat.classState.reactionUsed||plan?.mode==='normal'||(!!balanceRaw.trim()&&(!Number.isInteger(Number(balanceRaw))||Number(balanceRaw)<1||Number(balanceRaw)>20)));
  const cannotAttack = !!tranceInvalid || balanceInvalid || (slayerWhen==='attack'&&!!foeSlayer&&!slayerAttackPlan) || cannotRoll || !!formHit || Boolean(strike?.attackId || strike?.damageId) || Boolean(offhand && (!afterAttack || combat.classState.twoWeapon || combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus));
  const domainGrave = combat.classState.cleric.domains.graves.find((grave) => grave.id === cleric.graveId);
  const domainInvalid = !!cleric.graveId && (!selection.hit || !domainGrave || !['active', 'hit'].includes(domainGrave.status) || (domainGrave.status === 'active' && !cleric.firstHit));
  const cannotDamage = (!!selection.foeSlayer&&!selection.hit) || (!!plan?.parts.some(part => part.id.startsWith('mark:')) && !selection.hit) || domainInvalid || !domainDamageReady(character, combat, cleric, selection.hit ?? false, action.id) || cannotRoll || Boolean(offhand && (!afterAttack || offhandState?.damageId || offhandState?.expired || (combat.classState.twoWeapon && !offhandState) || combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus)) || Boolean(bardInvalid) || Boolean(strike?.damageId) || outcome === 'miss' || Boolean(sneakInvalid) || (smiteEnabled && !slot?.remaining)
    || (options.divineStrike && (!selection.hit || !divineCreature || !divineStrikeReady(combat)))
    || (options.stunning && (!stunTarget.trim() || !ki || ki.used >= ki.max))
    || ((hasFormAttackTraits(shape?.form) || warPriest || strike || offhand || armorWeapon || options.sneak || smiteEnabled || options.stunning || options.psychic || options.flourish) && !selection.hit);
  const manualFields = manualKind === 'attack' ? [{ id: 'attack', name: '命中合计', nameEn: 'Attack total' }] : plan?.parts ?? [];
  const validManual = manualFields.length > 0 && manualFields.every((entry) => values[entry.id]?.trim() && Number.isInteger(Number(values[entry.id])) && Math.abs(Number(values[entry.id])) <= 100000 && (manualKind === 'attack' || Number(values[entry.id]) >= 0));
  const result = combat.history.find((record) => record.id === (offhandState?.damageId || offhandState?.attackId || lastId || strike?.damageId || strike?.attackId));
  const event = combat.classState.events.find((entry) => entry.id === (offhandState?.damageId || offhandState?.attackId || lastId || strike?.damageId || strike?.attackId));
  const formula = plan?.parts.map((part) => partFormula(part, character, effectiveOptions.critical)).join(' + ') ?? '';
  async function roll(kind: 'attack' | 'damage' | 'miss', physical = false) {
    if (lock.current || (kind === 'attack' ? cannotAttack : kind === 'miss' ? cannotRoll || (!strike && !formHit) || strike?.damageId || outcome !== 'miss' : cannotDamage) || (physical && !validManual)) return;
    const manualValues = physical ? manualFields.map((entry) => Number(values[entry.id])) : undefined;
    let choice: ClassCombatSelection;
    if (guardian) choice = {ability:'guardian-strike',pullId:guardian.id,kind,weapon:{...selection,kind:kind==='attack'?'attack':'damage',manual:manualValues}};
    else if (sequence) choice = { ...selection, ability: 'sequence-strike', sequenceId: sequence.sequenceId, source: sequence.source, bonusAvailable: true, index: sequence.index, kind, manual: manualValues,rolls:kind==='attack'&&tranceRawAvailable?tranceDice:undefined,restoreBalance:kind==='attack'&&restoreBalance?{visible:true,roll:balanceRaw.trim()?Number(balanceRaw):undefined}:undefined };
    else if (warPriest) { if (kind === 'miss') return; choice = { ...selection, ability: 'war-priest', afterAttack: true, bonusAvailable: true, kind, manual: manualValues }; }
    else if (missile) choice = { ...selection, ability: 'return-missile', missileId: missile.id, kind, manual: manualValues };
    else if (strike) choice = { ability: 'monk-strike', foeSlayer:kind===slayerWhen?foeSlayer:undefined, favoredFoe, sequenceId: strike.sequenceId, index: strike.index, kind, cleric: selection.cleric, context: formContext, bard: selection.bard, options: effectiveOptions,
      hit: selection.hit, divineStrikeCreature: selection.divineStrikeCreature, hostileTarget: hostile, enabledParts: enabled, manual: manualValues, stunTarget: selection.stunTarget, stunSave };
    else if (kind === 'miss' && formHit) choice = { ability: 'wild-shape-weapon-miss', hitId: formHit.id };
    else { if (kind === 'miss') return; choice = { ...selection, attackId: kind === 'damage' ? selection.attackId : undefined, kind, manual: manualValues,rolls:kind==='attack'&&tranceRawAvailable?tranceDice:undefined,restoreBalance:kind==='attack'&&restoreBalance?{visible:true,roll:balanceRaw.trim()?Number(balanceRaw):undefined}:undefined }; }
    if('kind' in choice&&(kind==='attack'||kind==='damage')&&'weaponId' in choice)choice={...choice,foeSlayer:kind===slayerWhen?foeSlayer:undefined};
    lock.current = true;
    setError(false);
    if (!retry.current || JSON.stringify(retry.current.selection) !== JSON.stringify(choice)) retry.current = {
      type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection: choice,
    };
    try {
      if (!await onAction(retry.current)) { setError(true); return; }
      setLastId(retry.current.requestId);
      if(kind===slayerWhen)setSlayerChoice(undefined);
      if (kind === 'damage' || kind === 'miss') setFavoredFoe(undefined);
      if (kind === 'damage' && frozenMark?.target) setContext({ ...context, attackTarget: { target: frozenMark.target, creature: frozenMark.creature } });
      if (options.divineStrike) setDivineCreatureTurn(null);
      if (kind === 'damage' && cleric.graveId) setCleric({ ...cleric, graveId: undefined, firstHit: false, modifiers: [] });
      if (strike && kind !== 'attack') setExpanded(false);
      if (kind === 'attack') { setRestoreBalance(false);setBalanceRaw('');setAttackId(retry.current.requestId); setOutcome(null); }
      retry.current = null;
      if (sequence && kind !== 'attack') onSequenceResolved?.();
    } catch { setError(true); }
    finally { lock.current = false; }
  }
  return <div className="min-w-0 space-y-2" data-testid="weapon-controls">
    {tranceRawAvailable&&<label className="block space-y-1">{l('秩序恍惚：原始d20（留空自动掷骰；低骰按10计算）','Trance of Order: raw d20 (blank to roll; low dice count as 10)')}<input data-testid="weapon-trance-dice" className={combatInput} value={tranceRaw} onChange={e=>setTranceRaw(e.target.value)}/></label>}
    {balanceAvailable&&<div className="space-y-2 text-sm"><label className="flex min-h-11 gap-2 items-center"><input data-testid="weapon-restore-balance" type="checkbox" checked={restoreBalance} onChange={e=>{setRestoreBalance(e.target.checked);setBalanceRaw('');}}/>{l(`掷命中前使用恢复平衡：我能看见自己；反应与1次（剩余${balanceRemaining}次）`,`Use Restore Balance before attack: I can see myself; reaction and one use (${balanceRemaining} remain)`)}</label>{restoreBalance&&<><p>{l('仅掷1d20，保留武器命中加值；请使用命中按钮，勿提交包含加值的实体骰合计。','Roll one d20, keeping the weapon attack modifier. Use the attack button, not the physical final-total entry.')}</p><label>{l('实体原始d20（留空自动掷骰）','Raw physical d20 (blank to roll)')}<input data-testid="weapon-balance-die" className={combatInput} value={balanceRaw} onChange={e=>setBalanceRaw(e.target.value)}/></label></>}</div>}

    {weapon.id === LIGHTNING_LAUNCHER && glimmerRecords(combat).filter(r => !r.closed && r.actualLightning === null).map(r => <GlimmerDamageReceipt key={r.id} character={character} zh={zh} busy={busy} onAction={onAction} record={r}/>)}
    {armorWeapon && <div data-testid="armor-weapon-options" className="space-y-2 text-sm">
      <label className="block">{l('武器属性', 'Weapon ability')}<select data-testid="armor-weapon-ability" className={combatInput} value={effectiveOptions.ability ?? frozenMark?.armorWeapon?.ability ?? ''} disabled={busy || !!frozenMark || !!guardian} onChange={e => setOptions({...options, ability: e.target.value ? e.target.value as 'str' | 'dex' | 'int' : undefined})}><option value="">{l('自动选择较高值', 'Use higher modifier')}</option><option value="int">{l('智力', 'Intelligence')}</option><option value={weapon.id === THUNDER_GAUNTLETS ? 'str' : 'dex'}>{weapon.id === THUNDER_GAUNTLETS ? l('力量', 'Strength') : l('敏捷', 'Dexterity')}</option></select></label>
      {weapon.id === THUNDER_GAUNTLETS && <label className="flex min-h-11 items-center gap-2"><input data-testid="armor-gauntlet-free" type="checkbox" checked={handFree || !!frozenMark?.armorWeapon} disabled={busy || !!frozenMark} onChange={e => setHandFree(e.target.checked)}/>{l('出拳的手未持任何物品，能进行这次近战攻击。', 'The attacking gauntlet holds nothing and can make this melee attack.')}</label>}
      {weapon.id === LIGHTNING_LAUNCHER && <label className="flex min-h-11 items-center gap-2"><input data-testid="armor-launcher-extra" type="checkbox" checked={!!selection.armorWeapon?.extraLightning} disabled={busy || !combat.classState.ownTurn || combat.classState.usedThisTurn.includes(LIGHTNING_EXTRA)} onChange={e => setExtraLightning(e.target.checked)}/>{combat.classState.usedThisTurn.includes(LIGHTNING_EXTRA) ? l('本回合附加闪电已使用', 'Extra lightning used this turn') : l('命中生物时追加1d6闪电（本人每回合一次）', 'Add 1d6 lightning on a creature hit (once on your turn)')}</label>}
    </div>}
    {physicalWeapons.length > 1 && combat.classState.artificer.infusions.items.some(item => item.equipmentId === weapon.id) && <label className="block text-sm">{l('使用哪一件武器', 'Physical weapon')}<select aria-label={l('使用哪一件武器', 'Physical weapon')} className={combatInput} value={selection.weaponItemKey ?? ''} disabled={busy || !!frozenMark?.weaponInfusion} onChange={event => setPhysicalKey(event.target.value)}><option value="">{l('选择具体物品', 'Choose an item')}</option>{physicalWeapons.map(item => <option key={inventoryItemKey(item)} value={inventoryItemKey(item)}>{inventoryItemLabel(character.inventory, inventoryItemKey(item), zh)}{combat.classState.artificer.infusions.items.some(binding => binding.itemKey === inventoryItemKey(item)) ? l(' · 已注法', ' · Infused') : ''}</option>)}</select></label>}
    {!hasFormAttackTraits(shape?.form) && (armorWeapon || ownsFoeSlayer(character) || ownsFavoredFoe(character) || combat.classState.targetMark || glimmerRecords(combat).some(r => r.active && !r.claim) || frozenMark?.target) && <div className="space-y-2 text-sm" data-testid="weapon-mark-target">
      <label className="block">{l('本击目标', 'Attack target')}<input aria-label={l('本击目标', 'Attack target')} className={combatInput} value={actualTarget.target} maxLength={100} disabled={busy || !!frozenMark || !!guardian} onChange={e => setContext({ ...context, attackTarget: { target: e.target.value, creature: actualTarget.creature } })} /></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={actualTarget.creature} disabled={busy || !!frozenMark || !!guardian} onChange={e => setContext({ ...context, attackTarget: { target: actualTarget.target, creature: e.target.checked } })} />{l('目标是生物', 'Target is a creature')}</label>
      {!frozenMark && combat.classState.targetMark?.state === 'active' && <button className={combatButton} disabled={busy} onClick={() => setContext({ ...context, attackTarget: { target: combat.classState.targetMark!.target, creature: true } })}>{l('选择标记目标', 'Choose marked target')} · {combat.classState.targetMark.target}</button>}
      {plan?.markAttack.mark && <p>{l('命中后自动附加', 'Automatically added on hit')}: {zh ? plan.markAttack.mark.name : plan.markAttack.mark.nameEn} · {actualTarget.target} · {effectiveOptions.critical ? '2d6' : '1d6'}</p>}
    </div>}
    {ownsFoeSlayer(character)&&<fieldset disabled={busy||combat.classState.usedThisTurn.includes(FOE_SLAYER)} className="min-w-0 space-y-2 rounded border border-[#c2d2c9] p-3 text-sm" data-testid="foe-slayer-before"><legend>{l('掷骰前：屠灭众敌','Before rolling: Foe Slayer')}</legend>
      <label className="block">{l('加值用于','Apply modifier to')}<select className={combatInput} aria-label={l('加值用于','Apply modifier to')} value={slayerWhen} onChange={e=>{setSlayerWhen(e.target.value as 'attack'|'damage');setSlayerChoice(undefined);}}><option value="attack">{l('本次命中掷骰','This attack roll')}</option><option value="damage">{l('本次伤害掷骰','This damage roll')}</option></select></label>
      <FoeSlayerChoiceFields value={foeSlayer} onChange={setSlayerChoice} target={actualTarget.target} zh={zh}/><p>{l('命中和伤害共用本回合一次。实体骰填写包含预览加值的分项合计。','Attack and damage share one turn use. Physical subtotals include the previewed modifier.')}</p>
    </fieldset>}
    <FoeSlayerAfterControls character={character} zh={zh} busy={busy} onAction={onAction} weaponId={weapon.id}/>
    <FavoredFoeChoiceControl character={character} value={favoredFoe} onChange={setFavoredFoe} zh={zh} disabled={busy} creature={actualTarget.creature} />
    {shape && hasFormAttackTraits(shape.form) && <><FormAttackConditions form={shape.form} value={formHit?.target ?? formTarget} onChange={setFormTarget} zh={zh} melee={(effectiveOptions.delivery ?? (/ranged/i.test(weapon.subcategory ?? '') ? 'ranged' : 'melee')) === 'melee'} disabled={busy || !!formHit} />
      {formHit && <p>{l('沿用已记录命中的目标与条件，可继续伤害。', 'Continue damage using the recorded target and conditions.')} · {formHit.target.target}</p>}
      {!strike && formHit && outcome === 'miss' && <button className={combatButton} disabled={busy} onClick={() => void roll('miss')}>{l('记录未命中', 'Record miss')}</button>}
      {plan && <p>{l('命中模式', 'Attack mode')}: {plan.mode === 'normal' ? l('普通', 'Normal') : plan.mode === 'advantage' ? l('优势', 'Advantage') : l('劣势', 'Disadvantage')}</p>}
    </>}
    {(!strike || sequence) && !missile && (properties.includes('versatile') || pairs.length > 0 || offhand || styles.dueling) && <div className="space-y-2 rounded-md border border-[#d6d0c7] bg-[#faf7f0] p-3 text-sm" data-testid="weapon-handling">
      {properties.includes('versatile') && <label className="block space-y-1"><span>{l('持握方式', 'Weapon grip')}</span><select aria-label={l('持握方式', 'Weapon grip')} className={combatInput} value={effectiveOptions.grip ?? 'one'} disabled={busy || Boolean(offhandState || sequence?.strike.attackId)} onChange={(e) => { setOptions({ ...options, grip: e.target.value as 'one' | 'two', offhand: undefined }); setOutcome(null); }}><option value="one">{l('单手', 'One hand')}</option><option value="two">{l('双手', 'Two hands')}</option></select></label>}
      {!sequence && !warPriest && (pairs.length > 0 || offhand) && <label className="block space-y-1"><span>{l('本击用途', 'Attack use')}</span><select aria-label={l('本击用途', 'Attack use')} className={combatInput} value={offhand?.otherWeaponId ?? ''} disabled={busy} onChange={(e) => { setOptions({ ...options, grip: e.target.value ? 'one' : options.grip, offhand: e.target.value ? { otherWeaponId: e.target.value } : undefined, flourish: e.target.value ? undefined : options.flourish }); setOutcome(null); setAttackId(''); setLastId(''); setAfterAttackTurn(null); }}><option value="">{l('普通武器攻击', 'Regular weapon attack')}</option>{pairs.map((item) => <option key={item.equipment_id} value={item.equipment_id!}>{l('附赠 · 另一手：', 'Bonus · other: ')}{zh ? item.name_zh || item.name_en : item.name_en}</option>)}{offhand && !pairs.some((item) => item.equipment_id === offhand.otherWeaponId) && <option value={offhand.otherWeaponId}>{l('原武器组合不可用，请重新装备', 'Previous pair unavailable; equip both weapons')}</option>}</select></label>}
      {styles.dueling && <p>{plan?.dueling ? l('对决 +2 已计入伤害。', 'Dueling +2 included in damage.') : l('对决：仅装备一把近战武器并单手使用时，伤害 +2；盾牌不影响。', 'Dueling: +2 damage with a single equipped melee weapon held in one hand; a shield is allowed.')}</p>}
      {offhand && <><p>{styles.twoWeapon ? l('双武器战斗风格：附赠攻击保留属性伤害加值。', 'Two-Weapon Fighting style: includes the damage ability modifier.') : l('附赠攻击不加正数属性伤害加值；负数修正仍计入。', 'Bonus damage omits positive ability modifiers; negative modifiers still apply.')}</p><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={afterAttack} disabled={busy || Boolean(offhandState)} onChange={(e) => setAfterAttackTurn(e.target.checked ? combat.classState.turn : null)} /><span>{l('本回合已用另一手武器执行攻击动作，且附赠动作可用', 'Used the Attack action with the other hand this turn; bonus action available')}</span></label>{combat.classState.twoWeapon && <p role="status">{l('本回合双武器附赠攻击已使用；命中后可结算本击伤害。', 'Two-weapon bonus attack used this turn; resolve this hit’s damage if it hit.')}</p>}</>}
    </div>}
    <AttackConditionControls character={character} zh={zh} context={context} onChange={setContext} mode={options.mode} disabled={busy || Boolean(strike?.damageId)} />
    <DivineStrikeSelection character={character} combat={combat} options={options} setOptions={setOptions} creature={divineCreature} zh={zh} disabled={busy || Boolean(strike?.damageId)} confirmCreature={(value) => { setDivineCreatureTurn(value ? combat.classState.turn : null); if (value && outcome === 'pending') setOutcome('hit'); }} />
    <BardWeaponSelection character={character} zh={zh} options={options} setOptions={setOptions} target={bardTarget} setTarget={setBardTarget} attackAction={sequence ? sequence.source === 'action' : attackAction} setAttackAction={setAttackAction} attackActionLocked={Boolean(sequence)} nearby={nearby} setNearby={setNearby} move={move} setMove={setMove} />
    {strike && <label className="block space-y-1 text-sm"><span>{l('本击命中情况', 'Strike outcome')}</span><select className={combatInput} aria-label={l('本击命中情况', 'Strike outcome')} value={outcome} disabled={Boolean(strike.damageId) || busy || Boolean(sequence && (kept === 1 || kept === 20))} onChange={(e) => setOutcome(e.target.value)}><option value="pending">{l('待确认', 'Confirm hit')}</option><option value="hit">{l('命中', 'Hit')}</option><option value="miss">{l('未命中', 'Miss')}</option><option value="critical">{l('暴击', 'Critical hit')}</option></select></label>}
    {(options.flourish || options.psychic) && <p className="text-sm">{l(`本击消耗 ${bardCost} 次激励${combat.classState.bard.psychicUsed && options.psychic ? ' · 本轮心灵之刃已使用' : ''}`, `This hit costs ${bardCost} inspiration uses${combat.classState.bard.psychicUsed && options.psychic ? ' · Psychic Blades used this round' : ''}`)}</p>}
    {!strike && (armorWeapon || combat.classState.targetMark || pendingWeapon || hasFormAttackTraits(shape?.form) || warPriest || offhand || options.psychic || options.flourish || options.divineStrike) && <label className="block space-y-1 text-sm"><span>{l('命中情况', 'Attack outcome')}</span><select className={combatInput} aria-label={l('命中情况', 'Attack outcome')} value={outcome} onChange={(e) => setOutcome(e.target.value)}><option value="pending">{l('手动确认', 'Confirm manually')}</option><option value="hit">{l('命中', 'Hit')}</option><option value="miss">{l('未命中', 'Miss')}</option><option value="critical">{l('暴击', 'Critical hit')}</option></select></label>}
    {plan?.magicalUnarmed && <p className="text-sm text-[#615c54]">{l('气强化打击：克服非魔法攻击抗性与免疫时视为魔法。', 'Ki-Empowered Strikes: counts as magical against resistance and immunity to nonmagical attacks.')}</p>}
    <div className="flex flex-wrap gap-2">
      <button data-testid="quick-attack" className={combatButton} disabled={cannotAttack} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void roll('attack'); }}>{l('命中', 'Hit')} <span data-testid={!action.preset && !strike ? `weapon-attack-${weapon.id}` : undefined}>{signed(slayerAttackPlan?.attackBonus ?? plan?.attackBonus ?? action.attackBonus ?? 0)}</span></button>
      <button data-testid="quick-damage" className={cn(combatButton, 'border-[#bdcfc6] bg-[#f3f6f3] text-[#355a50]')} disabled={cannotDamage} title={formula} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void roll('damage'); }}><Dices className="size-4" /><span className="max-w-48 truncate" data-testid={!action.preset && !strike ? `weapon-damage-${weapon.id}` : undefined}>{formula || l('伤害', 'Damage')}</span></button>
      {strike && outcome === 'miss' && <button className={combatButton} disabled={cannotRoll || Boolean(strike.damageId)} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void roll('miss'); }}>{l('记录未命中', 'Record miss')}</button>}
      <button data-testid="quick-options" className={combatButton} aria-label={l('武器掷骰设置', 'Weapon roll settings')} aria-expanded={expanded} disabled={Boolean(strike?.damageId)} onClick={() => setExpanded(!expanded)}><SlidersHorizontal className="size-4" />{l('设置', 'Options')}</button>
    </div>
    <GuidedStrikeControl character={character} zh={zh} busy={busy} onAction={onAction} attackId={attack?.id ?? lastWeaponAttack?.id} />
    <DomainDamageOptions actionId={action.id} character={character} zh={zh} disabled={busy} parts={plan?.parts ?? []} value={cleric} onChange={(value) => { setCleric(clericDamageChoiceSchema.parse(value)); const selected = combat.classState.cleric.domains.graves.find((grave) => grave.id === value?.graveId); if (selected?.natural === 20) setOutcome('critical'); else if ((value?.firstHit || selected?.status === 'hit') && outcome === 'pending') setOutcome('hit'); }} />
    {(plan?.rageBonus || plan?.reckless || options.sneak || smiteEnabled) && <p className="text-sm text-[#615c54]">{[plan?.rageBonus ? l(`狂暴附伤 +${plan.rageBonus}`, `Rage damage +${plan.rageBonus}`) : '', plan?.reckless ? l('鲁莽攻击', 'Reckless Attack') : '', options.sneak ? l('偷袭', 'Sneak Attack') : '', smiteEnabled ? l('至圣斩，每次伤害结算扣 1 个所选法术位', 'Divine Smite: each damage resolution spends the selected slot') : ''].filter(Boolean).join(' · ')}</p>}
    {sneakInvalid && <p className="text-sm text-[#615c54]">{combat.classState.usedThisTurn.includes('sneak-attack') ? l('本回合已用偷袭；可取消勾选以结算普通伤害。', 'Sneak Attack used this turn; uncheck it to roll normal damage.') : l('偷袭需要优势，或目标附近有未失能的敌人且本次没有劣势。', 'Sneak Attack needs advantage, or an eligible nearby enemy without disadvantage.')}</p>}
    {options.stunning && <p className="text-sm text-[#615c54]">{l(`本击震慑拳：结算伤害时消耗 1 气；气 ${(ki?.max ?? 0) - (ki?.used ?? 0)}/${ki?.max ?? 0}，体质 DC ${kiSaveDC(character)}`, `Stunning Strike: spends 1 ki with this hit’s damage; Ki ${(ki?.max ?? 0) - (ki?.used ?? 0)}/${ki?.max ?? 0}, CON DC ${kiSaveDC(character)}`)}</p>}
    {expanded && <div className="space-y-2 rounded-md border border-[#d6d0c7] bg-[#f3f1ec] p-3 text-sm" data-testid="quick-settings">
      <div className="grid gap-2 sm:grid-cols-2"><label className="space-y-1"><span>{l('命中方式', 'Attack mode')}</span><select className={combatInput} aria-label={l('命中方式', 'Attack mode')} value={options.mode} onChange={(e) => setOptions({ ...options, mode: e.target.value as typeof options.mode })}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('其他来源优势', 'Other advantage')}</option><option value="disadvantage">{l('其他来源劣势', 'Other disadvantage')}</option></select></label>
      {!combat.classState.targetMark && !pendingWeapon && !hasFormAttackTraits(shape?.form) && !strike && !warPriest && !offhand && !options.psychic && !options.flourish && !options.divineStrike && <label className="space-y-1"><span>{l('命中情况', 'Attack outcome')}</span><select className={combatInput} aria-label={l('命中情况', 'Attack outcome')} value={outcome} onChange={(e) => setOutcome(e.target.value)}><option value="pending">{l('手动确认', 'Confirm manually')}</option><option value="hit">{l('命中', 'Hit')}</option><option value="miss">{l('未命中', 'Miss')}</option><option value="critical">{l('暴击', 'Critical hit')}</option></select></label>}</div>
      {plan?.reckless && <p>{l(`计入鲁莽后：${plan.mode === 'normal' ? '优势与劣势抵消' : '优势命中'}`, `With Reckless Attack: ${plan.mode === 'normal' ? 'advantage and disadvantage cancel' : 'advantage'}`)}</p>}
      {!guardian && !missile && properties.includes('thrown') && !ranged && <label className="block space-y-1"><span>{l('攻击距离类型', 'Attack delivery')}</span><select className={combatInput} aria-label={l('攻击距离类型', 'Attack delivery')} value={effectiveOptions.delivery ?? 'melee'} disabled={Boolean(sequence?.strike.attackId)} onChange={(e) => setOptions({ ...options, delivery: e.target.value as 'melee' | 'ranged' })}><option value="melee">{l('近战', 'Melee')}</option><option value="ranged">{l('投掷', 'Thrown')}</option></select></label>}
      {plan?.canUseDexterity && !armorWeapon && <label className="block space-y-1"><span>{l('武器属性', 'Weapon ability')}</span><select className={combatInput} aria-label={l('武器属性', 'Weapon ability')} value={effectiveOptions.ability ?? ''} disabled={Boolean(sequence?.strike.attackId)} onChange={(e) => setOptions({ ...options, ability: e.target.value ? e.target.value as 'str' | 'dex' : undefined })}><option value="">{l('自动选择较高值', 'Use higher modifier')}</option><option value="str">{l('力量', 'Strength')}</option><option value="dex">{l('敏捷', 'Dexterity')}</option></select></label>}
      {(flourishAvailable || options.flourish) && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={!!options.flourish} onChange={(e) => { setOptions({ ...options, flourish: e.target.checked ? { kind: 'defensive', master: false } : undefined }); setNearby(''); setMove(false); }} /><span>{l('加入剑舞', 'Add Blade Flourish')}</span></label>}
      {(psychicAvailable || options.psychic) && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={options.psychic} onChange={(e) => setOptions({ ...options, psychic: e.target.checked })} /><span>{l('加入心灵之刃', 'Add Psychic Blades')}</span></label>}
      {(stunningAvailable || options.stunning) && <><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={options.stunning} onChange={(e) => setOptions({ ...options, stunning: e.target.checked })} /><span>{l('本击加入震慑拳（1 气）', 'Add Stunning Strike to this hit (1 ki)')}</span></label>{options.stunning && <>
        <label className="block space-y-1"><span>{l('本击震慑目标', 'Stun target for this hit')}</span><input className={combatInput} maxLength={100} value={stunTarget} onChange={(e) => setStunTarget(e.target.value)} /></label>
        <select className={combatInput} aria-label={l('本击目标体质豁免', 'Target CON save for this hit')} value={stunSave} onChange={(e) => setStunSave(e.target.value as typeof stunSave)}><option value="pending">{l('待目标掷骰', 'Awaiting target roll')}</option><option value="passed">{l('豁免成功', 'Save passed')}</option><option value="failed">{l('豁免失败', 'Save failed')}</option></select>
      </>}</>}
      {(sneakAvailable || options.sneak) && <><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={options.sneak} onChange={(e) => setOptions({ ...options, sneak: e.target.checked })} /><span>{l('加入偷袭（每回合一次）', 'Add Sneak Attack (once per turn)')}</span></label>{options.sneak && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={options.allyNearby} onChange={(e) => setOptions({ ...options, allyNearby: e.target.checked })} /><span>{l('目标 5 尺内有其另一个未失能的敌人', 'Another non-incapacitated enemy is within 5 ft of the target')}</span></label>}</>}
      {(smiteAvailable || smiteEnabled) && <><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={smiteEnabled} onChange={(e) => setSmiteEnabled(e.target.checked)} /><span>{l('加入至圣斩', 'Add Divine Smite')}</span></label>{smiteEnabled && <><select className={combatInput} aria-label={l('至圣斩法术位', 'Divine Smite slot')} value={slot?.id ?? ''} onChange={(e) => { const choice = slots.find((entry) => entry.id === e.target.value); if (choice) setOptions({ ...options, smite: { pool: choice.pact ? 'pact' : choice.created ? 'created' : 'regular', level: choice.level, undeadOrFiend: options.smite?.undeadOrFiend ?? false } }); }}><option value="">{l('选择法术位', 'Choose spell slot')}</option>{slots.map((entry) => <option key={entry.id} value={entry.id} disabled={!entry.remaining}>{combatSlotLabel(entry, zh)} {entry.level} · {entry.remaining}/{entry.total}</option>)}</select><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" disabled={!slot} checked={options.smite?.undeadOrFiend ?? false} onChange={(e) => { if (slot) setOptions({ ...options, smite: { pool: slot.pact ? 'pact' : slot.created ? 'created' : 'regular', level: slot.level, undeadOrFiend: e.target.checked } }); }} /><span>{l('目标是不死生物或邪魔', 'Target is undead or a fiend')}</span></label></>}</>}
      {action.parts.filter((entry) => entry.optional && entry.id !== 'hex').map((entry) => <label className="flex min-h-11 items-center gap-2" key={entry.id}><input className="shrink-0" type="checkbox" checked={enabled.includes(entry.id)} onChange={(e) => setEnabled(e.target.checked ? [...enabled, entry.id] : enabled.filter((id) => id !== entry.id))} /><span>{zh ? entry.name : entry.nameEn || entry.name}{entry.condition && <span className="block text-[#615c54]">{zh ? entry.condition : entry.conditionEn || entry.condition}</span>}</span></label>)}
      {hasCombatFeature(character, 'barbarian', 1, 'rage') && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={hostile} onChange={(e) => setHostile(e.target.checked)} /><span>{l('本次攻击敌对目标（可维持狂暴）', 'Attacking a hostile target (sustains Rage)')}</span></label>}
      <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /><span>{l('实体骰录入', 'Physical dice')}</span></label>
      {manual && <div className="space-y-2"><select className={combatInput} aria-label={l('实体骰类型', 'Physical roll kind')} value={manualKind} onChange={(e) => { setManualKind(e.target.value as typeof manualKind); setValues({}); }}><option value="attack">{l('命中', 'Attack')}</option><option value="damage">{l('伤害', 'Damage')}</option></select>{manualFields.map((entry) => <label className="block space-y-1" key={entry.id}><span>{zh ? entry.name : entry.nameEn || entry.name}{'damageType' in entry ? ` · ${damageLabels[entry.damageType][zh ? 0 : 1]}` : ''} · {l('包含加值的合计', 'Total including modifiers')}</span><input className={combatInput} type="number" value={values[entry.id] ?? ''} onChange={(e) => setValues({ ...values, [entry.id]: e.target.value })} /></label>)}<button className={combatPrimary} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} disabled={!validManual || (manualKind === 'attack' ? cannotAttack || restoreBalance || minimum>1 : cannotDamage)} onClick={(e) => { if (e.detail < 2) void roll(manualKind, true); }}>{l('记录并结算', 'Record & resolve')}</button></div>}
      {onConfigure && <button className={combatButton} disabled={busy || !plan || (smiteEnabled && !slot)} onClick={() => onConfigure(enabled, { ...effectiveOptions, critical: false })}>{action.preset ? l('编辑预设', 'Edit preset') : l('保存组合预设', 'Save combination preset')}</button>}
    </div>}
    {result?.d20Minimum&&<p data-testid="weapon-trance-receipt">{l('秩序恍惚：保留原骰，低骰按10处理，命中加值另计。','Trance of Order: raw dice retained, low dice count as 10, plus the attack modifier.')}</p>}
    {result?.restoreBalanceId&&<p data-testid="weapon-balance-receipt">{l('恢复平衡已应用：单颗d20，反应与次数已消耗。','Restore Balance applied: one d20; reaction and use spent.')}</p>}
    {result && <details className="rounded-md border border-[#b9ccc5] bg-[#edf3ef] px-3 text-sm" data-testid="quick-result"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2"><span>{l('本次结果', 'Result')}</span><strong className="text-xl text-[#254d42]">{result.total}</strong></summary><div className="pb-3"><RollResult record={result} zh={zh} /></div></details>}
    {event && <p role="status" className="text-sm text-[#355a50]">{zh ? event.summary : event.summaryEn}</p>}
    {(error || !plan) && <p role="alert" className="text-sm text-[#a81f2b]">{l('请检查武器、附伤条件及剩余资源。结算失败不会扣费；角色已更新时请刷新。', 'Check the weapon, damage conditions and resources. Failed resolutions spend nothing; refresh if the character changed.')}</p>}
  </div>;
}
