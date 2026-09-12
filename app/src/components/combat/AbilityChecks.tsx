import {RESTORE_BALANCE} from '../../../shared/restore-balance';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {combatProficiency} from '../../../shared/combat-character';
import {ownsDragonAncestor,dragonInteractionBonus} from '../../../shared/dragon-ancestor';
import { resolveToolCheck, toolCheckOptions } from '../../../shared/tool-checks';
import { GeniusAfterControls } from './GeniusAfterControls';
import { currentAbilityCheckResult } from '../../../shared/ability-check-state';
import { FavoredEnemyCheckControls } from './FavoredEnemyControls';
import { favoredEnemyCheck } from '../../../shared/ranger-enemies';
import { enemyChoiceLabel,type EnemyCheckChoice,type EnemyEvidence } from '../../../shared/ranger-enemy-state';
import { hunterTrackingEvidence } from '../../../shared/mark-checks';
import { armorDisadvantage } from '../../../shared/armor-rules';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { CHECK_ABILITIES, CHECK_SKILLS, type AbilityCheck } from '../../../shared/ability-check-state';
import { abilityCheckBonus, abilityCheckMode, cannotMakeCheck, checkLabels, checkSkillInfo, hasMagicalGuidance } from '../../../shared/ability-checks';
import { availableSorceryPoints } from '../../../shared/spell-metamagic';
import { activeConditions } from '../../../shared/conditions';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const diceValues = (text: string) => text.trim() ? text.trim().split(/[，,\s]+/).map(Number) : [];
const validDice = (dice: number[], count: number) => dice.length === count && dice.every(value => Number.isInteger(value) && value >= 1 && value <= 20);

export function AbilityChecks(props: Props) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, props.onAction);
  const [restoreBalance,setRestoreBalance]=useState(false);
  const [toolKey, setToolKey] = useState(''), [toolUsable, setToolUsable] = useState(false);
  const tools = toolCheckOptions(character, combat);
  const [skill, setSkill] = useState<typeof CHECK_SKILLS[number] | ''>('perception'), [attribute, setAttribute] = useState<AbilityCheck['attribute']>('wis');
  const [mode, setMode] = useState<AbilityCheck['mode']>('normal'), [context, setContext] = useState(''), [dc, setDc] = useState('');
  const [manual, setManual] = useState(false), [raw, setRaw] = useState(''), [fear, setFear] = useState(false);
  const [extra, setExtra] = useState('0'), [reason, setReason] = useState(''), [visual, setVisual] = useState(false), [sight, setSight] = useState(false), [hearing, setHearing] = useState(false);
  const [dragon,setDragon]=useState(false),[dragonTarget,setDragonTarget]=useState('');
  const [favoredEnemy,setFavoredEnemy]=useState<EnemyCheckChoice>();
  const [tracking, setTracking] = useState<{ castId: string; target: string } | null>(null);
  const mark = combat.classState.targetMark;
  const hunter = mark?.cast.spellId === 'hunters-mark' && mark.state !== 'ended' && combat.concentrationCastId === mark.cast.id ? mark : null;
  const markSearch = tracking ? { ...tracking, findingTarget: true as const } : undefined;
  let trackingEvidence: AbilityCheck['markEvidence'], trackingInvalid = false;
  try { trackingEvidence = hunterTrackingEvidence(character, combat, attribute, skill || undefined, markSearch); } catch { trackingInvalid = true; }
  let enemyEvidence:EnemyEvidence|undefined,enemyInvalid=false;
  try{enemyEvidence=favoredEnemyCheck(character,combat,attribute,skill||undefined,favoredEnemy);}catch{enemyInvalid=true;}
  let toolBase: ReturnType<typeof resolveToolCheck> | undefined, toolInvalid = false;
  if (toolKey) {try {toolBase = resolveToolCheck(character, combat, attribute, {itemKey: toolKey, usable: true});} catch {toolInvalid = true;}}
  const base = toolBase ?? abilityCheckBonus(character, attribute, skill || undefined), originalMode = abilityCheckMode(character, combat, attribute, mode, fear, skill || undefined, !!trackingEvidence || !!enemyEvidence, sight || visual);
  const balanceAvailable=ownsSorcererOriginFeature(character,'clockwork-soul',1,RESTORE_BALANCE),balanceRemaining=Math.max(0,combatProficiency(character)-(combat.classState.sorcerer.balance?.used??0)),effective=restoreBalance?'normal':originalMode;
  const dragonInteraction=dragon?{target:dragonTarget,dragon:true as const}:undefined;
  let dragonEvidence:ReturnType<typeof dragonInteractionBonus>,dragonInvalid=false;
  try{dragonEvidence=dragonInteractionBonus(character,attribute,skill||undefined,dragonInteraction,toolBase?.tool);}catch{dragonInvalid=true;}
  const dice = diceValues(raw), count = effective === 'normal' ? 1 : 2, points = availableSorceryPoints(character);
  const conditions = activeConditions(character, combat), automaticFailure = (sight && conditions.has('blinded')) || (hearing && conditions.has('deafened'));
  const validExtra = extra.trim() !== '' && Number.isInteger(Number(extra)) && Math.abs(Number(extra)) <= 1000 && (!Number(extra) || !!reason.trim());
  const validDc = !dc.trim() || (Number.isInteger(Number(dc)) && Number(dc) >= 1 && Number(dc) <= 1000);
  const ready = (!restoreBalance||(balanceAvailable&&balanceRemaining>0&&!combat.classState.reactionUsed&&originalMode!=='normal')) && !dragonInvalid && !toolInvalid && (!toolKey || toolUsable) && !enemyInvalid && !trackingInvalid && !busy && !cannotMakeCheck(character, combat) && !automaticFailure && validExtra && validDc && (!manual || validDice(dice, count)) && combat.classState.abilityChecks.length < 40;
  return <section id="ability-checks" className="scroll-mt-36 space-y-3 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4" data-testid="ability-checks">
    <h3 className="font-semibold">{l('属性、技能与工具检定', 'Ability, skill & tool checks')}</h3>
    {hasMagicalGuidance(character) && <p className="text-sm">{l(`失败后可使用魔法指引 · 1 术法点；剩余 ${points} 点。`, `Use Magical Guidance after a failed check · 1 sorcery point; ${points} remaining.`)}</p>}
    {armorDisadvantage(character, attribute, skill || undefined) && <p>{l('当前装备使本次检定具有劣势；与其他优势相消。', 'Current armor gives this check disadvantage; other advantage cancels it.')}</p>}
    <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm" data-testid="ability-check-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0">{l('检定项目', 'Check to make')}<select className={combatInput} aria-label={l('检定项目', 'Check to make')} value={toolKey ? `tool:${toolKey}` : skill || attribute} onChange={e => {
          const key = e.target.value; setToolUsable(false);
          if (key.startsWith('tool:')) {setTracking(null); setFavoredEnemy(undefined); setToolKey(key.slice(5)); setSkill(''); return;}
          setToolKey('');
          if (CHECK_ABILITIES.includes(key as AbilityCheck['attribute'])) { setSkill(''); setAttribute(key as AbilityCheck['attribute']); }
          else { const next = key as typeof CHECK_SKILLS[number]; setSkill(next); setAttribute(checkSkillInfo[next][0]); }
        }}><optgroup label={l('属性检定', 'Ability checks')}>{CHECK_ABILITIES.map(key => <option key={key} value={key}>{checkLabels[key][zh ? 0 : 1]}</option>)}</optgroup><optgroup label={l('技能检定', 'Skill checks')}>{CHECK_SKILLS.map(key => <option key={key} value={key}>{checkSkillInfo[key][zh ? 1 : 2]}</option>)}</optgroup><optgroup label={l('背包中的工具', 'Tools in inventory')}>{tools.map(tool => <option key={tool.itemKey} value={`tool:${tool.itemKey}`}>{zh ? tool.name : tool.nameEn}</option>)}</optgroup></select></label>
        <label>{l('检定方式', 'Check mode')}<select className={combatInput} aria-label={l('检定方式', 'Check mode')} value={mode} onChange={e => setMode(e.target.value as AbilityCheck['mode'])}>{(['normal', 'advantage', 'disadvantage'] as const).map((value, i) => <option key={value} value={value}>{(zh ? ['普通', '优势', '劣势'] : ['Normal', 'Advantage', 'Disadvantage'])[i]}</option>)}</select></label>
      </div>
      {toolKey && <div data-testid="tool-check-controls" className="space-y-2">
        <label className="block">{l('工具检定属性', 'Tool check ability')}<select data-testid="tool-check-ability" className={combatInput} value={attribute} onChange={e => {setAttribute(e.target.value as AbilityCheck['attribute']); setToolUsable(false);}}>{CHECK_ABILITIES.map(key => <option key={key} value={key}>{checkLabels[key][zh ? 0 : 1]}</option>)}</select></label>
        <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="tool-check-usable" type="checkbox" checked={toolUsable} onChange={e => setToolUsable(e.target.checked)}/><span>{l('已按场景确认属性与工具用途，能够操作这套工具；需要的工具熟练已记录。', 'The ability and tool use fit this task, I can operate this tool, and any required proficiency is recorded.')}</span></label>
        {toolBase && <p data-testid="tool-check-preview">{toolBase.tool.proficient ? toolBase.tool.expertiseSources.length ? l('工具专精：熟练加值只翻倍一次', 'Tool expertise: double proficiency once') : l('使用工具熟练', 'Tool proficiency applies') : l('未记录此工具熟练；仅使用属性与适用的半熟练', 'No recorded proficiency with this tool; use the ability and applicable half proficiency')} · {l('熟练贡献', 'Proficiency contribution')} +{toolBase.tool.contribution}</p>}
        {toolInvalid && <p role="alert">{l('这套工具已不可用，请重新选择。', 'This tool is unavailable; choose again.')}</p>}
      </div>}
      {(hunter || tracking) && <div className="space-y-1" data-testid="hunter-tracking-choice">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!tracking} onChange={e => setTracking(e.target.checked && hunter ? { castId: hunter.cast.id, target: hunter.target } : null)} />{l('本次正在寻找标记目标', 'This check is to find the marked target')} · {tracking?.target ?? hunter?.target}</label>
        {trackingInvalid && <p role="alert">{l('选择感知（察觉／求生），并重新确认当前标记目标。', 'Choose Wisdom (Perception/Survival) and reconfirm the current marked target.')}</p>}
        {trackingEvidence && <p>{l('猎人印记的优势已纳入本次检定；与劣势相消。', 'Hunter’s Mark advantage is included; disadvantage cancels it.')}</p>}
      </div>}
      <label className="block">{l('检定用途', 'Check context')}<input className={combatInput} maxLength={200} value={context} onChange={e => setContext(e.target.value)} /></label>
      <label className="block">{l('已知 DC（可留空）', 'Known DC (optional)')}<input className={combatInput} inputMode="numeric" value={dc} onChange={e => setDc(e.target.value)} /></label>
      {conditions.has('frightened') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fear} onChange={e => setFear(e.target.checked)} />{l('恐慌来源在视线内', 'Fear source is visible')}</label>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={manual} onChange={e => setManual(e.target.checked)} />{l('录入本次实体骰', 'Enter physical check dice')}</label>
      {manual && <label className="block">{l(`原始 d20 点数（${count} 颗）`, `Raw d20 results (${count} dice)`)}<input className={combatInput} value={raw} onChange={e => setRaw(e.target.value)} /></label>}
        {attribute==='wis'&&skill==='perception'&&(combat.classState.sorcerer.surge?.eye?.seconds??0)>0&&<label className="flex min-h-11 items-center gap-2"><input data-testid="check-surge-visual" type="checkbox" checked={visual} onChange={e=>setVisual(e.target.checked)}/>{l('本次感知依赖视觉：浪涌眼睛提供优势','This Perception check relies on sight: surge eye grants advantage')}</label>}
      <details><summary className="min-h-11 cursor-pointer py-3">{l('场景修正与其他属性', 'Situational modifiers & alternate ability')}</summary><div className="space-y-3">
        <label className="block">{l('本次使用属性', 'Ability for this check')}<select className={combatInput} aria-label={l('本次使用属性', 'Ability for this check')} value={attribute} onChange={e => setAttribute(e.target.value as AbilityCheck['attribute'])}>{CHECK_ABILITIES.map(key => <option key={key} value={key}>{checkLabels[key][zh ? 0 : 1]}</option>)}</select></label>
        <label className="block">{l('额外检定加值', 'Extra check modifier')}<input className={combatInput} inputMode="numeric" value={extra} onChange={e => setExtra(e.target.value)} /></label>
        <label className="block">{l('额外加值来源', 'Extra modifier source')}<input className={combatInput} value={reason} maxLength={200} onChange={e => setReason(e.target.value)} /></label>
        <p>{l('技能／工具熟练、专精及已计算加值已包含。法术或场景的其他修正由玩家确认；已掷出的额外骰保留合计，不随 d20 重掷。', 'Skill/tool proficiency, expertise and derived modifiers are included. Confirm other spell or situational modifiers; keep already-rolled bonus dice as a fixed total when rerolling the d20.')}</p>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={sight} onChange={e => setSight(e.target.checked)} />{l('检定完全依赖视觉', 'Check relies entirely on sight')}</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={hearing} onChange={e => setHearing(e.target.checked)} />{l('检定完全依赖听觉', 'Check relies entirely on hearing')}</label>
      </div></details>
      {ownsDragonAncestor(character)&&<div data-testid="dragon-interaction"><label className="flex min-h-11 items-center gap-2"><input data-testid="dragon-interaction-confirm" type="checkbox" checked={dragon} onChange={e=>setDragon(e.target.checked)}/>{l('本次魅力检定正在与龙互动','This Charisma check is an interaction with a dragon')}</label>{dragon&&<label className="block">{l('互动的龙','Dragon you are interacting with')}<input data-testid="dragon-interaction-target" className={combatInput} value={dragonTarget} onChange={e=>setDragonTarget(e.target.value)}/></label>}{dragonEvidence&&<p>{l('龙族先祖追加熟练贡献','Dragon Ancestor additional proficiency')} +{dragonEvidence.bonus}{dragonEvidence.alreadyDoubled&&l('（已有专精，不重复翻倍）',' (already doubled; does not stack)')}</p>}{dragonInvalid&&<p role="alert">{l('请选择魅力检定并填写龙的名称。','Choose a Charisma check and name the dragon.')}</p>}</div>}
      <FavoredEnemyCheckControls character={character} zh={zh} value={favoredEnemy} onChange={setFavoredEnemy}/>
      {enemyInvalid&&<p>{l('宿敌资格不匹配：检查用途、技能、目标类型与种族。','Favored enemy does not match: check purpose, skill, target type and race.')}</p>}
      {balanceAvailable&&<label className="flex min-h-11 items-center gap-2"><input data-testid="check-restore-balance" type="checkbox" checked={restoreBalance} onChange={e=>{setRestoreBalance(e.target.checked);setRaw('');}}/>{l(`本次掷骰前使用恢复平衡：我能看见自己；消耗反应与1次（剩余${balanceRemaining}次）`,`Use Restore Balance before this roll: I can see myself; costs a reaction and one use (${balanceRemaining} remain)`)}</label>}
      {restoreBalance&&originalMode==='normal'&&<p role="alert">{l('当前没有实际优势或劣势，不能使用恢复平衡。','This check has no effective advantage or disadvantage; Restore Balance is unavailable.')}</p>}
      <p data-testid="ability-check-preview">{count}d20{effective === 'advantage' ? 'kh1' : effective === 'disadvantage' ? 'kl1' : ''} {base.bonus + (dragonEvidence?.bonus??0) + Number(extra) >= 0 ? '+' : ''}{validExtra ? base.bonus + (dragonEvidence?.bonus??0) + Number(extra) : '—'}{base.floor > 1 && l(` · d20 最低视为 ${base.floor}`, ` · d20 treated as at least ${base.floor}`)}</p>
      {automaticFailure && <p role="alert">{l('所需感官不可用，本次检定自动失败，不能用重掷避免。', 'The required sense is unavailable: this check fails automatically and cannot be rescued by a reroll.')}</p>}
      {combat.classState.abilityChecks.length >= 40 && <p role="alert">{l('先关闭部分旧检定记录。', 'Close some older check records first.')}</p>}
      <button className={combatPrimary} data-testid="roll-ability-check" disabled={!ready} onClick={e => { if (e.detail < 2) void resolution.run({ ability: 'roll-ability-check', restoreBalance:restoreBalance?{visible:true}:undefined, dragonInteraction, tool: toolKey ? {itemKey: toolKey, usable: true} : undefined, markSearch, favoredEnemy, attribute, ...(skill ? { skill } : {}), context,
        mode, fearSourceVisible: fear, sightOnly: sight, sightBased: visual, hearingOnly: hearing, extraBonus: Number(extra), extraReason: reason, ...(dc.trim() ? { dc: Number(dc) } : {}), ...(manual ? { rolls: dice } : {}) }).then(ok=>{if(ok){setRestoreBalance(false);setRaw('');}}); }}>{manual ? l('记录本次检定', 'Record this check') : l('掷检定骰', 'Roll check')}</button>
      {resolution.error && <p role="alert">{l('检定未保存，请检查当前状态并刷新后重试。', 'Check not saved; verify your current state and refresh to retry.')}</p>}
    </fieldset>
    <AbilityCheckResults {...props} />
  </section>;
}

function CheckResult({ check, ...props }: Props & { check: AbilityCheck }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const [selected, setSelected] = useState(0), [manual, setManual] = useState(false), [raw, setRaw] = useState(''), [confirmed, setConfirmed] = useState(false);
  const resolution = useCombatResolution(character, busy, props.onAction), result = currentAbilityCheckResult(check), points = availableSorceryPoints(character);
  const available = check.subject !== 'target' && hasMagicalGuidance(character) && check.opportunity && check.outcome === 'failed' && !check.guidance;
  const ready = !busy && !cannotMakeCheck(character) && points > 0 && confirmed && (!manual || validDice(diceValues(raw), 1));
  return <section className="min-w-0 space-y-2 rounded-md border border-[#b9ccc5] bg-[#edf3ef] p-3 text-sm [overflow-wrap:anywhere]" data-testid="ability-check-result">
    <h4 className="font-semibold">{zh ? check.name : check.nameEn}{check.context && ` · ${check.context}`}</h4>
    {check.dragonInteraction&&<p data-testid="check-dragon-evidence">{l('龙族先祖','Dragon Ancestor')} · {check.dragonInteraction.target} · +{check.dragonInteraction.bonus}</p>}
    {check.favoredEnemy&&<p data-testid="check-favored-enemy-evidence">{l('宿敌优势来源','Favored Enemy advantage source')}: {enemyChoiceLabel(check.favoredEnemy.choice,zh)} · {check.favoredEnemy.target.target}</p>}
    {check.markEvidence && <p data-testid="check-mark-evidence">{zh ? check.markEvidence.name : check.markEvidence.nameEn} · {check.markEvidence.target} · {check.markEvidence.effect === 'none' ? l('此属性不受影响', 'This ability is unaffected') : check.markEvidence.effect === 'advantage' ? l('优势来源', 'Advantage source') : l('劣势来源', 'Disadvantage source')} · {l('最终方式', 'Final mode')}: {check.mode === 'normal' ? l('普通', 'Normal') : check.mode === 'advantage' ? l('优势', 'Advantage') : l('劣势', 'Disadvantage')}</p>}
    {check.subject === 'target' && <p>{l('这是目标的检定，使用目标加值；不消耗你的魔法指引。', 'This is the target’s check using its modifier; your Magical Guidance does not apply.')}</p>}
    {check.surgeEyeId&&<p data-testid="check-surge-eye-receipt">{l('浪涌眼睛：视觉感知优势已计入（与劣势相消）','Surge eye: visual Perception advantage included (cancels disadvantage)')}</p>}
    {check.restoreBalanceId&&<p data-testid="check-balance-receipt">{l('恢复平衡已应用：此检定不受优势或劣势影响，反应与次数已消耗。','Restore Balance applied: this check ignores advantage and disadvantage; reaction and use spent.')}</p>}
    <p data-testid="ability-check-modifier">{l('本次已记录加值', 'Recorded check modifier')}: {check.bonus >= 0 ? '+' : ''}{check.bonus}{check.floor > 1 && l(` · d20 最低视为 ${check.floor}`, ` · d20 treated as at least ${check.floor}`)}</p>
    {check.tool && <p data-testid="tool-check-evidence">{l('当时使用工具', 'Tool used')}: {zh ? check.tool.name : check.tool.nameEn} · {l('熟练加值', 'Proficiency bonus')} {check.tool.proficiency} · {l('贡献', 'Contribution')} +{check.tool.contribution}{check.tool.expertiseSources.length > 0 && l('（专精，只翻倍一次）', ' (expertise, doubled once)')}</p>}
    {check.extraReason && <p>{l('额外加值来源', 'Extra modifier source')}: {check.extraReason}</p>}
    <p>{l('原结果', 'Original')}: {check.original.dice.join(', ')} · {check.original.total}</p>
    <p className="font-semibold" data-testid="ability-check-total">{l('当前合计', 'Current total')}: {result.total}{check.dc !== null && ` / DC ${check.dc}`} · {check.outcome === 'pending' ? l('待裁定', 'Awaiting ruling') : check.outcome === 'passed' ? l('成功', 'Passed') : l('失败', 'Failed')}</p>
    {check.genius && <p data-testid="check-genius-evidence">{l('灵光一闪已消耗反应与 1 次', 'Flash of Genius spent a reaction and 1 use')} · {check.genius.bonus >= 0 ? '+' : ''}{check.genius.bonus}</p>}
    <GeniusAfterControls key={result.id} character={character} kind="check" id={check.id} zh={zh} busy={busy} onAction={props.onAction}/>
    {check.guidance && <p data-testid="guidance-result">{l('魔法指引已消耗 1 点；必须使用新结果', 'Magical Guidance spent 1 point; use the new result')}: {check.guidance.dice.join(', ')} → {check.guidance.total}</p>}
    {check.outcome === 'pending' && <div className="flex flex-wrap gap-2">{(['passed', 'failed'] as const).map(outcome => <button key={outcome} className={combatButton} disabled={busy} data-testid={`check-${outcome}`} onClick={() => void resolution.run({ ability: 'ability-check-outcome', checkId: check.id, resultId: result.id, outcome, adjudicated: true })}>{outcome === 'passed' ? l('判为成功', 'Mark passed') : l('判为失败', 'Mark failed')}</button>)}</div>}
    {available && <fieldset disabled={busy} className="min-w-0 space-y-2" data-testid="guidance-controls">
      <legend className="font-semibold">{l(`魔法指引 · 1 术法点（剩余 ${points}）`, `Magical Guidance · 1 sorcery point (${points} left)`)}</legend>
      {result.dice.length > 1 && <label className="block">{l('选择重掷的 d20', 'Choose d20 to reroll')}<select className={combatInput} aria-label={l('选择重掷的 d20', 'Choose d20 to reroll')} value={selected} onChange={e => setSelected(Number(e.target.value))}>{result.dice.map((value, i) => <option key={i} value={i}>{i + 1} · {value}</option>)}</select></label>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={manual} onChange={e => setManual(e.target.checked)} />{l('录入魔法指引实体骰', 'Enter physical guidance die')}</label>
      {manual && <label className="block">{l('魔法指引的新 d20', 'New guidance d20')}<input className={combatInput} inputMode="numeric" value={raw} onChange={e => setRaw(e.target.value)} /></label>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{l('仍在结算这次失败检定，并采用新结果', 'Still resolving this failed check; use the new result')}</label>
      <button className={combatPrimary} data-testid="use-magical-guidance" disabled={!ready} onClick={e => { if (e.detail < 2) void resolution.run({ ability: 'magical-guidance', checkId: check.id, resultId: result.id, dieIndex: selected, stillResolving: true, ...(manual ? { roll: Number(raw.trim()) } : {}) }); }}>{l('消耗 1 点 · 重掷', 'Spend 1 point · reroll')}</button>
    </fieldset>}
    {check.subject !== 'target' && !check.opportunity && !check.guidance && <p>{l('此检定的即时重掷时机已结束。', 'The immediate reroll opportunity for this check has ended.')}</p>}
    <button className={combatButton} disabled={busy} data-testid="close-ability-check" onClick={() => void resolution.run({ ability: 'close-ability-check', checkId: check.id, resolvedOrCancelled: true })}>{l('关闭检定记录', 'Close check record')}</button>
    {resolution.error && <p role="alert">{l('未保存；请检查检定状态和术法点，刷新后重试。', 'Not saved; check the result and sorcery points, then refresh to retry.')}</p>}
  </section>;
}
export function AbilityCheckResults({ latestOnly, markCastId, ...props }: Props & { latestOnly?: boolean; markCastId?: string }) {
  const checks = [...readCombatState(props.character.combat_state_json).classState.abilityChecks].filter(check => !markCastId || check.markEvidence?.castId === markCastId).reverse();
  return <div className="min-w-0 space-y-3">{(latestOnly ? checks.slice(0, 1) : checks.slice(0, 3)).map(check => <CheckResult key={check.id} check={check} {...props} />)}
    {!latestOnly && checks.length > 3 && <details><summary className="min-h-11 cursor-pointer py-3">{props.zh ? '更多检定记录' : 'More check records'} · {checks.length - 3}</summary><div className="space-y-3">{checks.slice(3).map(check => <CheckResult key={check.id} check={check} {...props} />)}</div></details>}
  </div>;
}
export function MagicalGuidanceControls(props: Props) {
  return <div className="space-y-2 text-sm" data-testid="magical-guidance-action"><p>{props.zh ? '失败的属性检定可花费 1 术法点重掷一颗 d20；不额外消耗动作或反应。' : 'Spend 1 sorcery point to reroll one d20 of a failed ability check; no additional action or reaction.'}</p>
    <a className={combatButton} href="#ability-checks">{props.zh ? '进行属性或技能检定' : 'Make an ability or skill check'}</a><AbilityCheckResults {...props} latestOnly />
  </div>;
}
