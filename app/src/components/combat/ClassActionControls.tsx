import { WarlockBlessingControls } from './WarlockBlessingControls';
import { GlimmerControls } from './GlimmerControls';
import { GuardianControls } from './GuardianControls';
import { InitiativeControls } from './InitiativeControls';
import { WindingPathControls } from './WindingPathControls';
import { DefensiveFieldControls } from './DefensiveFieldControls';
import { ArmorModelControls } from './ArmorModelControls';
import { ArcaneArmorControls } from './ArcaneArmorControls';
import { TinkeringControls } from './TinkeringControls';
import { GeniusControls } from './GeniusControls';
import { InfusionControls } from './InfusionControls';
import { MindSharpenerControls } from './MindSharpenerControls';
import { WizardSpellControls } from './WizardSpellControls';
import { ArcaneRecoveryControls } from './ArcaneRecoveryControls';
import { FoeSlayerStatus } from './FoeSlayerControls';
import { FavoredEnemyControls } from './FavoredEnemyControls';
import { FavoredFoeStatus } from './FavoredFoeControls';
import { attackConditionMode } from '../../../shared/conditions';
import { SaveOptions } from './SavingThrows';
import { newSaveDraft, saveRerollInput, validSaveReroll } from '../../lib/saving-throw-input';
import { DruidControls } from './DruidControls';
import { MagicalGuidanceControls } from './AbilityChecks';
import { isSorcererAbility, type SorcererAbility } from '../../../shared/sorcerer-combat';
import { SorcererControls } from './SorcererControls';
import { combatSlotLabel } from '../../lib/combat-costs';
import { isClericBattleAbility, type ClericBattleAbility } from '../../../shared/cleric-battle';
import { ClericBattleControls } from './ClericBattleControls';
import { DivineStrikeControls } from './DivineStrikeControls';
import { ClericDomainControls } from './ClericDomainControls';
import { isDomainAbility, type DomainAbility } from '../../../shared/cleric-domains';
import { ClericControls } from './ClericControls';
import { isClericAbility, type ClericAbility } from '../../../shared/cleric-combat';
import { CreationControls } from './CreationControls';
import { isCreationAbility, type CreationAbility } from '../../../shared/bard-creation';
import { GlamourControls } from './GlamourControls';
import { isGlamourAbility, type GlamourAbility } from '../../../shared/bard-glamour';
import { BardSocialControls } from './BardSocialControls';
import { isBardSocialAbility, type BardSocialAbility } from '../../../shared/bard-social';
import { BardWeaponControls, BardCollegeControls } from './BardCollegeControls';
import { type BardWeaponAbility, PSYCHIC_BLADES } from '../../../shared/bard-weapons';
import { hasCombatFeature } from '../../../shared/combat-character';
import { isBardCollegeAbility, type BardCollegeAbility } from '../../../shared/bard-colleges';
import { BardControls } from './BardControls';
import { isBardAbility, type BardAbility } from '../../../shared/bard-combat';
import { useRef, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { classCombatProfiles, classLevel, combatSaveBonus, type ClassCombatAbility, type ClassCombatCommand, type ClassCombatSelection } from '../../../shared/class-combat';
import { readCombatState } from '../../../shared/combat';
import { combatButton, combatInput, combatPrimary } from './styles';
import { cn } from '../../lib/utils';
import { combatSlots } from '../../lib/combat-costs';
import { BarbarianControls } from './BarbarianControls';
import { RestorativeControls } from './RestorativeControls';
import { isRestorativeAbility, type RestorativeAbility } from '../../../shared/condition-combat';
import { automaticallyFailsSave, cannotAct, curableSelfEffects } from '../../../shared/conditions';
import { DefenseControls } from './DefenseControls';
import { isDefenseAbility, type DefenseAbility } from '../../../shared/defensive-combat';
import { MonkControls } from './MonkControls';
import { isMonkAbility, type MonkAbility } from '../../../shared/monk-combat';

export function ClassActionControls({ ability, character, zh, busy, onAction }: {
  ability: ClassCombatAbility; character: CharacterRecord; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  if (ability === 'dark-ones-blessing') return <WarlockBlessingControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'mind-sharpener') return <MindSharpenerControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'perfected-infiltrator') return <GlimmerControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'perfected-guardian') return <GuardianControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'initiative') return <InitiativeControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'winding-path') return <WindingPathControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'defensive-field') return <DefensiveFieldControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'armor-model') return <ArmorModelControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'arcane-armor') return <ArcaneArmorControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'magical-tinkering') return <TinkeringControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'infuse-item') return <InfusionControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'flash-of-genius') return <GeniusControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'spell-mastery' || ability === 'signature-spell') return <WizardSpellControls key={`${character.id}:${ability}:${readCombatState(character.combat_state_json).classState.wizardSpells.rests}:${readCombatState(character.combat_state_json).classState.wizardSpells[ability==='spell-mastery'?'mastery':'signature']?.id??''}`} mode={ability==='spell-mastery'?'mastery':'signature'} character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'arcane-recovery') return <ArcaneRecoveryControls character={character} zh={zh} busy={busy} onAction={onAction}/>;
  if (ability === 'foe-slayer') return <FoeSlayerStatus character={character} zh={zh}/>;
  if (ability === 'favored-enemy') return <FavoredEnemyControls character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (ability === 'favored-foe') return <FavoredFoeStatus character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (ability === 'wild-shape') return <DruidControls character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (ability === 'magical-guidance') return <MagicalGuidanceControls character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isSorcererAbility(ability)) return <SorcererControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isClericBattleAbility(ability)) return <ClericBattleControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (ability === 'divine-strike') return <DivineStrikeControls character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isDomainAbility(ability)) return <ClericDomainControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isClericAbility(ability)) return <ClericControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isCreationAbility(ability)) return <CreationControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isGlamourAbility(ability)) return <GlamourControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isBardSocialAbility(ability)) return <BardSocialControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (ability === 'blade-flourish' || ability === 'psychic-blades') return <BardWeaponControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isBardCollegeAbility(ability)) return <BardCollegeControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isBardAbility(ability)) return <BardControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isRestorativeAbility(ability)) return <RestorativeControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isDefenseAbility(ability)) return <DefenseControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (ability === 'rage' || ability === 'reckless-attack') return <BarbarianControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  if (isMonkAbility(ability)) return <MonkControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
  return <OtherClassActionControls ability={ability} character={character} zh={zh} busy={busy} onAction={onAction} />;
}
function OtherClassActionControls({ ability, character, zh, busy, onAction }: {
  ability: Exclude<ClassCombatAbility, 'dark-ones-blessing' | 'perfected-infiltrator' | 'perfected-guardian' | 'initiative' | 'winding-path' | 'defensive-field' | 'armor-model' | 'arcane-armor' | 'magical-tinkering' | 'mind-sharpener' | 'infuse-item' | 'flash-of-genius' | 'spell-mastery' | 'signature-spell' | 'arcane-recovery' | 'foe-slayer' | 'favored-enemy' | 'favored-foe' | 'wild-shape' | 'magical-guidance' | SorcererAbility | ClericBattleAbility | 'divine-strike' | 'rage' | 'reckless-attack' | MonkAbility | DefenseAbility | RestorativeAbility | BardAbility | BardWeaponAbility | BardCollegeAbility | BardSocialAbility | GlamourAbility | CreationAbility | ClericAbility | DomainAbility>; character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const profile = classCombatProfiles[ability];
  const state = readCombatState(character.combat_state_json);
  const resourceId = `rule:${profile.classId}:${ability}`;
  const resources = JSON.parse(character.feature_resources_json || '{}') as Record<string, { max: number; used: number }>;
  const resource = resources[resourceId];
  const [manual, setManual] = useState(false);
  const [roll, setRoll] = useState('');
  const [amount, setAmount] = useState('1');
  const [effectIds, setEffectIds] = useState<string[]>([]);
  const curable = curableSelfEffects(state);
  const selectedEffects = curable.filter((effect) => effectIds.includes(effect.id));
  const [target, setTarget] = useState('');
  const [mode, setMode] = useState<'heal-self' | 'heal-other' | 'cure' | 'cure-self'>('heal-self');
  const [saveDraft, setSaveDraft] = useState(newSaveDraft);
  const [save, setSave] = useState<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'>('str');
  const [maneuver, setManeuver] = useState<'dash' | 'disengage' | 'hide'>('dash');
  const [weaponId, setWeaponId] = useState('');
  const [slotId, setSlotId] = useState('');
  const [critical, setCritical] = useState(false);
  const [attackMode, setAttackMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal');
  const [ally, setAlly] = useState(false);
  const [undeadOrFiend, setUndeadOrFiend] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState(false);
  const [lastId, setLastId] = useState('');
  const inFlight = useRef(false);
  const pending = useRef<ClassCombatCommand | null>(null);
  const event = state.classState.events.find((entry) => entry.id === lastId);
  const sides = ability === 'indomitable' ? 20 : 10;
  const rolled = manual ? Number(roll) : undefined;
  const validRoll = !manual || (roll.trim() !== '' && Number.isInteger(rolled) && rolled! >= 1 && rolled! <= sides);
  const quantity = ability === 'lay-on-hands' && mode === 'cure-self' ? selectedEffects.length * 5 : Number(amount);
  const validQuantity = amount.trim() !== '' && Number.isInteger(quantity) && quantity > 0;
  const weaponDamage = ability === 'sneak-attack' || ability === 'divine-smite';
  const snapshot = character.derived?.snapshot ?? JSON.parse(character.computed_snapshot_json || '{}');
  const weapons: NonNullable<CharacterRecord['derived']>['snapshot']['weaponAttacks'] = snapshot.weaponAttacks ?? [];
  const eligibleWeapons = weapons.filter((weapon) => ability === 'sneak-attack' ? weapon.properties.includes('finesse') || weapon.attackType === 'ranged' : weapon.attackType === 'melee');
  const selectedWeapon = eligibleWeapons.find((weapon) => weapon.equipmentId === (weaponId || eligibleWeapons[0]?.equipmentId));
  const slots = ability === 'divine-smite' ? combatSlots(character, 1) : [];
  const slot = slots.find((entry) => entry.id === (slotId || (slots.length === 1 ? slots[0].id : '')));
  const bonusDice = weaponDamage ? (ability === 'sneak-attack' ? Math.ceil(classLevel(character, 'rogue') / 2) : Math.min(5, (slot?.level ?? 1) + 1) + Number(undeadOrFiend)) * (critical ? 2 : 1) : 0;
  const needConfirm = weaponDamage || ['indomitable', 'lay-on-hands', 'uncanny-dodge'].includes(ability);
  const alreadyUsed = ['action-surge', 'sneak-attack'].includes(ability) && state.classState.usedThisTurn.includes(ability);
  let selection: ClassCombatSelection;
  switch (ability) {
    case 'second-wind': selection = { ability, roll: rolled }; break;
    case 'indomitable': selection = { ability, save, failedSave: true, roll: rolled, ...saveRerollInput(character, save, saveDraft) }; break;
    case 'lay-on-hands': selection = { ability, mode, amount: quantity, target: mode === 'heal-self' || mode === 'cure-self' ? l('自身', 'Self') : target, eligibleTarget: true, effectIds: mode === 'cure-self' ? selectedEffects.map((effect) => effect.id) : undefined }; break;
    case 'uncanny-dodge': selection = { ability, damage: quantity, visibleAttacker: true }; break;
    case 'cunning-action': selection = { ability, maneuver }; break;
    case 'sneak-attack': selection = { ability, weaponId: selectedWeapon?.equipmentId ?? '', critical, mode: attackMode, allyNearby: ally, hit: true,
      target: target || l('当前目标', 'Current target'), damage: manual ? quantity : undefined }; break;
    case 'divine-smite': selection = { ability, weaponId: selectedWeapon?.equipmentId ?? '', critical, meleeAttack: true, hit: true,
      target: target || l('当前目标', 'Current target'), pool: slot?.pact ? 'pact' : slot?.created ? 'created' : 'regular', slotLevel: slot?.level ?? 1, undeadOrFiend, damage: manual ? quantity : undefined }; break;
    default: selection = { ability };
  }
  const effectiveSneakMode = attackConditionMode(character, state, attackMode, false, { attribute: 'dex' }).mode;
  const disabled = busy || (ability === 'indomitable' && !validSaveReroll(character, save, saveDraft)) || (ability !== 'indomitable' && cannotAct(character, state)) || (ability === 'indomitable' && automaticallyFailsSave(character, save, state)) || (character.current_hp ?? character.max_hp ?? 0) <= 0 || !character.revision || alreadyUsed
    || (['second-wind', 'action-surge', 'cunning-action'].includes(ability) && !state.classState.ownTurn)
    || (resource ? resource.used >= resource.max : false)
    || (needConfirm && !confirmed)
    || (['second-wind', 'indomitable'].includes(ability) && !validRoll)
    || (weaponDamage && (!selectedWeapon || (manual && (!amount.trim() || !Number.isInteger(quantity) || quantity < 0 || quantity > 100000))))
    || (ability === 'sneak-attack' && (effectiveSneakMode === 'disadvantage' || (effectiveSneakMode !== 'advantage' && !ally)))
    || (ability === 'divine-smite' && !slot?.remaining)
    || (ability === 'uncanny-dodge' && (state.classState.reactionUsed || !validQuantity || quantity > 100000))
    || (ability === 'lay-on-hands' && (!validQuantity || quantity > (resource ? Math.max(0, resource.max - resource.used) : 0)
      || (mode !== 'heal-self' && mode !== 'cure-self' && !target.trim()) || (mode === 'cure' && quantity % 5 !== 0)));
  async function resolve() {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    setError(false);
    // A retry of an uncertain response reuses the same command, so it cannot
    // consume a second use. Changed inputs create a separate command.
    if (!pending.current || JSON.stringify(pending.current.selection) !== JSON.stringify(selection)) {
      pending.current = { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection };
    }
    try {
      if (!await onAction(pending.current)) { setError(true); return; }
      setLastId(pending.current.requestId);
      pending.current = null;
    } catch { setError(true); }
    finally { inFlight.current = false; }
  }
  if (ability === 'divine-smite' && state.classState.druid.shape && !eligibleWeapons.length) return <p className="text-sm">{l('天然攻击已支持至圣斩：在荒野形态的攻击行选择法术位，随命中伤害一起结算。', 'Natural attacks support Divine Smite: choose a slot in the Wild Shape attack row and resolve it with hit damage.')}</p>;
  return <div data-testid={`class-controls-${ability}`} className="min-w-0 space-y-2 text-sm">
    <div className="flex flex-wrap items-center gap-2 text-[#615c54]">
      {resource && <span className="tabular-nums">{l('剩余', 'Remaining')} {Math.max(0, resource.max - resource.used)}/{resource.max}</span>}
      {ability === 'second-wind' && <span>1d10 + {classLevel(character, 'fighter')} · {l('治疗自身', 'Heal yourself')}</span>}
      {ability === 'action-surge' && <span>{alreadyUsed ? l('本回合已使用', 'Used this turn') : l('本回合增加一个动作', 'One extra action this turn')}</span>}
      {weaponDamage && <span>{bonusDice}d{ability === 'sneak-attack' ? 6 : 8} · {l('仅附加伤害，基础武器伤害另计', 'Extra damage only; roll weapon damage separately')}{alreadyUsed ? l(' · 本回合已使用', ' · Used this turn') : ''}</span>}
    </div>
    {ability === 'indomitable' && <label className="flex flex-wrap items-center gap-2">{l('重掷豁免', 'Reroll save')}<select className={cn(combatInput, 'w-auto')} value={save} aria-label={l('豁免属性', 'Saving throw ability')} onChange={(e) => setSave(e.target.value as typeof save)}>{(['str','dex','con','int','wis','cha'] as const).map((key, i) => <option key={key} value={key}>{(zh ? ['力量','敏捷','体质','智力','感知','魅力'] : ['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'])[i]} {combatSaveBonus(character, key) >= 0 ? '+' : ''}{combatSaveBonus(character, key)}</option>)}</select></label>}
    {ability === 'indomitable' && <SaveOptions character={character} save={save} zh={zh} value={saveDraft} onChange={setSaveDraft} reroll />}
    {['second-wind', 'indomitable'].includes(ability) && <div className="flex flex-wrap items-center gap-2"><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />{l('使用实体骰', 'Use physical dice')}</label>{manual && <label className="flex items-center gap-2">{l(`d${sides} 原始骰点`, `Raw d${sides} result`)}<input className={cn(combatInput, 'w-20')} type="number" min={1} max={sides} value={roll} onChange={(e) => setRoll(e.target.value)} aria-label={l('原始骰点', 'Raw die result')} /></label>}</div>}
    {ability === 'lay-on-hands' && <div className="flex min-w-0 flex-wrap gap-2">
      <select className={cn(combatInput, 'w-auto max-w-full')} aria-label={l('圣疗用途', 'Lay on Hands use')} value={mode} onChange={(e) => { setMode(e.target.value as typeof mode); setConfirmed(false); }}><option value="heal-self">{l('治疗自身', 'Heal self')}</option><option value="heal-other">{l('治疗他人', 'Heal another')}</option><option value="cure-self">{l('净化自身疾病／毒素', 'Cure self disease / poison')}</option><option value="cure">{l('解除疾病／毒素', 'Cure disease / poison')}</option></select>
      {mode !== 'heal-self' && mode !== 'cure-self' && <input className={combatInput} maxLength={100} placeholder={l('目标名称', 'Target name')} aria-label={l('圣疗目标', 'Lay on Hands target')} value={target} onChange={(e) => setTarget(e.target.value)} />}
      {mode !== 'cure-self' && <label className="flex items-center gap-2">{l('消耗点数', 'Pool points')}<input className={cn(combatInput, 'w-24')} aria-label={l('圣疗点数', 'Lay on Hands points')} type="number" min={mode === 'cure' ? 5 : 1} step={mode === 'cure' ? 5 : 1} max={resource ? Math.max(0, resource.max - resource.used) : 0} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>}
      {mode === 'cure-self' && <div className="w-full space-y-1">{curable.map((effect) => <label key={effect.id} className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={effectIds.includes(effect.id)} onChange={(e) => setEffectIds(e.target.checked ? [...effectIds, effect.id] : effectIds.filter((id) => id !== effect.id))} /><span>{zh ? effect.name : effect.nameEn || effect.name} · 5</span></label>)}<p>{l(`选中 ${selectedEffects.length} 项，消耗 ${quantity} 点圣疗。`, `${selectedEffects.length} selected; costs ${quantity} pool points.`)}</p>{!curable.length && <a className="underline" href="#combat-self-effects">{l('没有记录可净化的自身疾病／毒素；记录效果', 'No curable disease/poison recorded on self; record an effect')}</a>}</div>}
      {mode === 'cure' && <p className="w-full text-[#615c54]">{l('每解除一项疾病或毒素消耗 5 点；在目标卡上清除对应效果。', 'Spend 5 points per disease or poison; clear that effect on the target sheet.')}</p>}
    </div>}
    {ability === 'uncanny-dodge' && <label className="flex flex-wrap items-center gap-2">{l('本次攻击伤害（尚未扣血）', 'Attack damage (before applying HP loss)')}<input className={cn(combatInput, 'w-24')} aria-label={l('攻击伤害', 'Attack damage')} type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /><span>{l('减半后', 'After halving')} {validQuantity ? Math.floor(quantity / 2) : '—'}</span></label>}
    {ability === 'cunning-action' && <select className={cn(combatInput, 'w-auto')} aria-label={l('灵巧动作', 'Cunning Action')} value={maneuver} onChange={(e) => setManeuver(e.target.value as typeof maneuver)}><option value="dash">{l('疾走', 'Dash')}</option><option value="disengage">{l('撤离', 'Disengage')}</option><option value="hide">{l('躲藏', 'Hide')}</option></select>}
    {ability === 'sneak-attack' && effectiveSneakMode !== attackMode && <p>{l('已计入当前护甲与状态；最终有劣势时不能偷袭，优势相消后仍须满足盟友条件。', 'Armor and conditions are included; disadvantage prevents Sneak Attack, and cancelled advantage still requires the nearby ally condition.')}</p>}
    {weaponDamage && <div className="min-w-0 space-y-2">
      <select className={combatInput} aria-label={l('本次命中的武器', 'Weapon that hit')} value={selectedWeapon?.equipmentId ?? ''} onChange={(e) => setWeaponId(e.target.value)}>{!eligibleWeapons.length && <option value="">{l('背包中没有适用的武器', 'No eligible weapon in inventory')}</option>}{eligibleWeapons.map((weapon) => <option key={weapon.equipmentId} value={weapon.equipmentId}>{zh ? weapon.name : weapon.nameEn}</option>)}</select>
      <input className={combatInput} aria-label={l('命中目标', 'Hit target')} placeholder={l('目标名称（可选）', 'Target name (optional)')} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} />
      {ability === 'sneak-attack' ? <><select className={combatInput} aria-label={l('偷袭命中方式', 'Sneak Attack mode')} value={attackMode} onChange={(e) => setAttackMode(e.target.value as typeof attackMode)}><option value="normal">{l('普通命中', 'Normal attack')}</option><option value="advantage">{l('优势命中', 'Advantage')}</option><option value="disadvantage">{l('劣势命中（不可偷袭）', 'Disadvantage (ineligible)')}</option></select><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={ally} onChange={(e) => setAlly(e.target.checked)} />{l('目标 5 尺内有其另一个敌人，且该敌人未失能', 'Another enemy is within 5 ft of the target and is not incapacitated')}</label></> : <><select className={combatInput} aria-label={l('至圣斩法术位', 'Divine Smite slot')} value={slot?.id ?? ''} onChange={(e) => setSlotId(e.target.value)}><option value="">{l('选择法术位', 'Choose spell slot')}</option>{slots.map((entry) => <option key={entry.id} value={entry.id} disabled={!entry.remaining}>{combatSlotLabel(entry, zh)} · {l(`${entry.level} 环`, `Level ${entry.level}`)} · {entry.remaining}/{entry.total}</option>)}</select><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={undeadOrFiend} onChange={(e) => setUndeadOrFiend(e.target.checked)} />{l('目标是不死生物或邪魔（额外 1d8）', 'Target is undead or a fiend (+1d8)')}</label></>}
      <div className="flex flex-wrap gap-3"><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />{l('本次暴击', 'Critical hit')}</label><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />{l('使用实体骰', 'Use physical dice')}</label></div>
      {manual && <label className="flex flex-wrap items-center gap-2">{l('附加伤害合计', 'Extra damage total')}<input className={cn(combatInput, 'w-24')} aria-label={l('附加伤害合计', 'Extra damage total')} type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>}
    </div>}
    {needConfirm && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span className="min-w-0">{weaponDamage ? ability === 'divine-smite' ? l('本次近战武器攻击已命中', 'This melee weapon attack hit') : l('本次武器攻击已命中', 'This weapon attack hit') : ability === 'indomitable' ? l('本次豁免已失败；采用新结果', 'This save failed; use the new result') : ability === 'lay-on-hands' ? l('目标不是不死生物或构装生物', 'Target is neither undead nor a construct') : l('看得见攻击者，且当前可使用反应', 'I can see the attacker and have a reaction available')}</span></label>}
    <button data-testid="resolve-class-action" className={combatPrimary} disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolve(); }}>{weaponDamage ? l('结算附加伤害', 'Resolve extra damage') : ability === 'second-wind' ? l('回气并治疗', 'Second Wind & heal') : ability === 'indomitable' ? l('重掷并扣次数', 'Reroll & spend use') : ability === 'lay-on-hands' ? l('使用圣疗', 'Use Lay on Hands') : ability === 'uncanny-dodge' ? l('减半并扣血', 'Halve & apply damage') : ability === 'action-surge' ? l('获得额外动作', 'Gain extra action') : l('执行附赠动作', 'Use bonus action')}</button>
    {state.history.find(r=>r.id===lastId)?.restoreBalanceId && <p data-testid="save-reroll-balance-receipt">{l('本次重掷保留恢复平衡：1d20加原修正；未再次消耗恢复平衡。','This reroll retained Restore Balance: 1d20 plus the original modifiers; no additional use spent.')}</p>}
    {event && <p role="status" className="text-[#355a50]">{zh ? event.summary : event.summaryEn}</p>}
    {error && <p role="alert" className="text-[#a81f2b]">{l('结算未完成，未重复扣除。请重试；若角色已更新，请刷新。', 'Not resolved. Retry; refresh if the character changed.')}</p>}
  </div>;
}

export function ClassTurnControl({ character, busy, zh, onAction }: { character: CharacterRecord; busy: boolean; zh: boolean; onAction: (action: CharacterAction) => Promise<boolean> }) {
  const state = readCombatState(character.combat_state_json);
  const [sustained, setSustained] = useState(false);
  const [sameRound, setSameRound] = useState(false);
  const lock = useRef(false);
  async function advance(ability: 'next-turn' | 'start-own-turn') {
    if (lock.current || !character.revision) return;
    lock.current = true;
    try { if (await onAction({ type: 'resolveClassAction', expectedRevision: character.revision, requestId: crypto.randomUUID(), selection: ability === 'next-turn' ? { ability, sustainedRage: sustained } : { ability, sameRound } })) { setSustained(false); setSameRound(false); } }
    finally { lock.current = false; }
  }
  return <div className="space-y-2 text-sm text-[#615c54]"><div className="flex flex-wrap items-center gap-2"><span>{zh ? `回合记录 ${state.classState.turn} · ${state.classState.ownTurn ? '我的回合' : '其他生物'}` : `Turn ${state.classState.turn} · ${state.classState.ownTurn ? 'Your turn' : 'Other creature'}`}</span><button className={combatButton} disabled={busy || !character.revision} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void advance('next-turn'); }}>{zh ? '下一回合' : 'Next turn'}</button>
    <button className={combatButton} disabled={busy || !character.revision || state.classState.ownTurn} onClick={(e) => { if (e.detail < 2) void advance('start-own-turn'); }}>{zh ? '我的回合开始' : 'Start my turn'}</button></div>
    {state.classState.ownTurn && state.classState.effects.rage && !state.classState.effects.rage.sustained && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={sustained} onChange={(e) => setSustained(e.target.checked)} /><span>{zh ? '已在面板外攻击敌人或受到伤害（维持狂暴）' : 'Attacked a hostile creature or took damage outside this sheet (sustain Rage)'}</span></label>}
    {!state.classState.ownTurn && hasCombatFeature(character, 'bard', 3, PSYCHIC_BLADES) && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={sameRound} onChange={(e) => setSameRound(e.target.checked)} /><span>{zh ? '即将开始的是同轮额外回合（不重置心灵之刃）' : 'The upcoming turn is an extra turn in this round (keep Psychic Blades spent)'}</span></label>}
    <p>{zh ? '“下一回合”切换到其他生物；轮到自己时点击“我的回合开始”。' : 'Next turn advances to another creature; use Start my turn when your turn begins.'}</p></div>;
}
