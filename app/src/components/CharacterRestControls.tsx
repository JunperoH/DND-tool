import { defensiveFieldLimit } from '../../shared/defensive-field';
import { ownsWizardTalent } from '../../shared/wizard-spells';
import { ArcaneRecoveryChoiceControls } from './combat/ArcaneRecoveryControls';
import { useArcaneRecoveryDraft } from './combat/useArcaneRecoveryDraft';
import { projectDruidCharacter } from '../../shared/druid-view';
import { combatAbilityModifier } from '../../shared/combat-character';
import { hasSongOfRest, songOfRestDie } from '../../shared/bard-rest';
import { readCombatState } from '../../shared/combat';
import { activeConditions, cannotAct } from '../../shared/conditions';
import { useRef, useState } from 'react';
import { shortRestSorceryRecovery } from '../../shared/sorcerer-combat';
import { useTranslation } from 'react-i18next';
import type { CharacterRecord } from '../../shared/character-document';
import type { CharacterAction } from '../../shared/character-action';
import { characterLifeStatus, type CharacterResourceState, type HitDicePools } from '../../shared/character-runtime';

type Props = { error?: string; character: CharacterRecord; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const inputClass = 'min-h-11 w-20 rounded border border-border bg-background px-2 py-1';
const buttonClass = 'min-h-11 rounded border border-border px-3 py-1 text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40';
const count = (value: string) => value.trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null;
const read = <T,>(value: string | null | undefined, fallback: T): T => { try { return value ? JSON.parse(value) : fallback; } catch { return fallback; } };

export function CharacterRestControls({ character: source, busy, onAction, error }: Props) {
  const character = projectDruidCharacter(source);
  const sourceCombat = readCombatState(source.combat_state_json);
  const shape = sourceCombat.classState.druid.shape;
  const polymorph = sourceCombat.classState.polymorph;
  const { t, i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh') ?? true;
  const label = (cn: string, en: string) => zh ? cn : en;
  const pools = read<HitDicePools>(character.hit_dice_pools_json, {});
  const entries = Object.entries(pools);
  const unallocated = entries.length > 0 && entries.reduce((sum, [, pool]) => sum + pool.used, 0) !== character.hit_dice_used;
  const [rolls, setRolls] = useState<Record<string, string>>({});
  const [allocation, setAllocation] = useState<Record<string, string>>({});
  const [legacyHealing, setLegacyHealing] = useState('0');
  const [song, setSong] = useState(false);
  const [songRoll, setSongRoll] = useState('');
  const songAvailable = hasSongOfRest(character);
  const songEligible = readCombatState(character.combat_state_json).classState.bard.hitDiceHealed && !cannotAct(character) && !activeConditions(character).has('deafened');
  const songSides = songOfRestDie(character);
  const songValid = !songRoll.trim() || (count(songRoll) !== null && Number(songRoll) >= 1 && Number(songRoll) <= songSides);
  const [rest, setRest] = useState<'short' | 'long' | null>(null);
  const [restResult, setRestResult] = useState<'short' | 'long' | 'error' | null>(null);
  const [recovery, setRecovery] = useState<Record<string, string>>({});
  const life = characterLifeStatus(character.current_hp ?? 0, character.death_save_failures, character.life_status);
  const con = combatAbilityModifier(character, 'con');
  // Polymorph expires before an eight-hour rest ends; an underlying Wild Shape may remain.
  const recoverySource = polymorph ? {...source, combat_state_json: JSON.stringify({...sourceCombat, classState: {...sourceCombat.classState, polymorph: undefined}})} : source;
  const recoveryCharacter = shape && shape.remainingSeconds > 28800 ? projectDruidCharacter(recoverySource) : recoverySource;
  const recoveryPools = read<HitDicePools>(recoveryCharacter.hit_dice_pools_json, {});
  const recoveryEntries = Object.entries(recoveryPools);
  const recoveryUnallocated = recoveryEntries.length > 0 && recoveryEntries.reduce((sum, [, pool]) => sum + pool.used, 0) !== recoveryCharacter.hit_dice_used;
  const budget = Math.max(1, Math.floor((shape && shape.remainingSeconds > 28800 ? shape.form.hitDice.count : source.level) / 2));
  // Resource recovery belongs to the saved character; spending Hit Dice still uses the active body.
  const resources = read<Record<string, CharacterResourceState>>(source.feature_resources_json, {});
  const restPending = useRef(false);
  const arcane=useArcaneRecoveryDraft(source);
  const shortRetry=useRef<Extract<CharacterAction,{type:'shortRest'}>|null>(null);
  const diceRetry = useRef<{key: string; requestId: string} | null>(null);
  async function applyDiceAction(action: Extract<CharacterAction, {type: 'spendHitDie' | 'longRest'}>) {
    const key = JSON.stringify([source.id, source.revision, action]);
    if (diceRetry.current?.key !== key) diceRetry.current = {key, requestId: crypto.randomUUID()};
    const success = await onAction({...action, requestId: diceRetry.current.requestId, expectedRevision: source.revision!});
    if (success) diceRetry.current = null;
    return success;
  }
  const sorceryRecovery = shortRestSorceryRecovery(source, resources);
  const createdSlots = readCombatState(character.combat_state_json).classState.sorcerer.createdSlots;
  const poolName = (id: string) => {
    if (id.startsWith('wild-shape:') && shape) return zh ? shape.form.name : shape.form.nameEn;
    if (id.startsWith('polymorph:') && polymorph) return zh ? polymorph.form.name : polymorph.form.nameEn;
    const cls = source.classes.find((row) => row.class_id === id);
    const key = `wizard.class${id.charAt(0).toUpperCase()}${id.slice(1)}`;
    return (zh ? cls?.class_name_zh : cls?.class_name_en) || (i18n.exists(key) ? t(key) : id === 'artificer' ? label('奇械师', 'Artificer') : cls?.class_name_en || id);
  };
  const allocationValues = Object.fromEntries(entries.map(([id]) => [id, count(allocation[id] ?? String(pools[id].used))]));
  const allocationValid = Object.entries(allocationValues).every(([id, value]) => value !== null && value >= pools[id].used && value <= 20)
    && Object.values(allocationValues).reduce<number>((sum, value) => sum + (value ?? 0), 0) === character.hit_dice_used;
  const recoveryValues = Object.fromEntries(recoveryEntries.map(([id]) => [id, count(recovery[id] ?? '0')]));
  const recoveryValid = Object.entries(recoveryValues).every(([id, value]) => value !== null && value <= recoveryPools[id].used)
    && Object.values(recoveryValues).reduce<number>((sum, value) => sum + (value ?? 0), 0) <= budget;
  function defaultRecovery() {
    let remaining = budget;
    return Object.fromEntries(recoveryEntries.map(([id, pool]) => {
      const amount = Math.min(remaining, pool.used); remaining -= amount;
      return [id, amount];
    }));
  }
  async function finishLongRest() {
    if (busy || restPending.current || life !== 'alive' || unallocated || recoveryUnallocated) return;
    restPending.current = true;
    setRestResult(null);
    try {
      const saved = await applyDiceAction({ type: 'longRest', endConcentration: true, recoverHitDice: defaultRecovery() });
      setRestResult(saved ? 'long' : 'error');
      if (saved) setRest(null);
    } catch { setRestResult('error'); }
    finally { restPending.current = false; }
  }
  function preview(kind: 'short' | 'long') {
    setRestResult(null);
    setRecovery(Object.fromEntries(Object.entries(defaultRecovery()).map(([id, amount]) => [id, String(amount)])));
    setSong(false); setSongRoll('');
    setRest(kind);
  }
  return <div id="character-rest" className="space-y-3 text-sm">
    <h3 className="font-medium">{t('charView.hitDice')}</h3>
    {unallocated && <div className="space-y-2 rounded border border-amber-500 p-3" data-testid="hit-dice-allocation">
      <p>{label(`旧记录已消耗 ${character.hit_dice_used} 枚生命骰，请分配到职业（总数必须一致）。保留已有分配，仅补充来源未明的消耗；历史消耗可能超过现有等级。`, `Assign the ${character.hit_dice_used} spent Hit Dice from this legacy record to their classes; keep the same total. Preserve known spending and assign only the remainder. Historical spending may exceed current levels.`)}</p>
      {entries.map(([id, pool]) => <label key={id} className="mr-3 inline-flex items-center gap-2">{poolName(id)} d{pool.die}
        <input className={inputClass} type="number" min={pool.used} max={20} value={allocation[id] ?? String(pool.used)} onChange={(e) => setAllocation({ ...allocation, [id]: e.target.value })} />
      </label>)}
      <button className={buttonClass} disabled={busy || !allocationValid} onClick={() => void onAction({ type: 'allocateHitDice', used: Object.fromEntries(Object.entries(allocationValues).map(([id, value]) => [id, value ?? 0])) })}>{label('保存分配', 'Save allocation')}</button>
    </div>}
    {entries.map(([id, pool]) => {
      const roll = count(rolls[id] ?? '1');
      return <div key={id} className="flex flex-wrap items-center gap-2 rounded border border-border p-2" data-testid={`hit-dice-${id}`}>
        <span>{poolName(id)} · d{pool.die} · {Math.max(0, pool.total - pool.used)}/{pool.total}</span>
        {(pool.inactive || pool.used > pool.total) && <span className="w-full text-muted-foreground" data-testid={`hit-dice-retained-${id}`}>{label(`已用 ${pool.used} 枚；${pool.inactive ? '当前职业不可用' : '容量已降低'}，保留消耗。长休按当前等级恢复，恢复构筑不会返还生命骰。`, `${pool.used} spent; ${pool.inactive ? 'class unavailable' : 'capacity reduced'}. Spending is retained. Long rests recover dice using current levels; restoring the build does not refund dice.`)}</span>}
        <label>{label('骰点', 'Roll')} <input className={inputClass} type="number" min="1" max={pool.die} value={rolls[id] ?? '1'} onChange={(e) => setRolls({ ...rolls, [id]: e.target.value })} /></label>
        <span>CON {con >= 0 ? '+' : ''}{con} → {roll === null ? '—' : Math.max(0, roll + con)} HP</span>
        <button className={buttonClass} disabled={busy || unallocated || life === 'dead' || pool.inactive || pool.used >= pool.total || roll === null || roll < 1 || roll > pool.die}
          onClick={(event) => event.detail <= 1 && roll !== null && void applyDiceAction({ type: 'spendHitDie', classId: id, roll })}>{t('charView.spendHitDie')}</button>
      </div>;
    })}
    {entries.length === 0 && <div className="flex flex-wrap items-center gap-2">
      <span>{Math.max(0, character.level - character.hit_dice_used)}/{character.level}</span>
      <label>{t('charView.healingRoll')} <input className={inputClass} type="number" min="0" value={legacyHealing} onChange={(e) => setLegacyHealing(e.target.value)} /></label>
      <button className={buttonClass} disabled={busy || life === 'dead' || count(legacyHealing) === null || character.hit_dice_used >= character.level} onClick={(event) => event.detail <= 1 && void applyDiceAction({ type: 'spendHitDie', healing: count(legacyHealing) ?? 0 })}>{t('charView.spendHitDie')}</button>
    </div>}
    <div className="flex flex-wrap gap-2">
      <button className={buttonClass} data-testid="short-rest" disabled={busy || life === 'dead'} onClick={() => preview('short')}>{t('charView.shortRest')}</button>
      <button className={buttonClass} data-testid="long-rest" disabled={busy || life !== 'alive' || unallocated || recoveryUnallocated} onKeyDown={event => { if (event.repeat) event.preventDefault(); }} onClick={event => { if (event.detail > 1) return; if (sourceCombat.turnMode === 'manual') void finishLongRest(); else preview('long'); }}>{t('charView.longRest')}</button>
      {sourceCombat.turnMode === 'manual' && <button className={buttonClass} data-testid="long-rest-options" disabled={busy || life !== 'alive' || unallocated || recoveryUnallocated} onClick={() => preview('long')}>{label('调整生命骰恢复', 'Adjust Hit Dice recovery')}</button>}
    </div>
    {sourceCombat.turnMode === 'manual' && <p className="text-xs text-muted-foreground">{label('长休完成后点击即可结束专注并恢复 HP、法术位和能力次数；生命骰按可恢复上限自动分配。', 'Click after completing a long rest to end concentration and restore HP, spell slots and ability uses; Hit Dice recovery is allocated automatically up to the limit.')}</p>}
    {restResult && (restResult === 'error' ? <p role="alert">{error || label('休息恢复未保存，请重试；若角色已更新，请刷新后再试。', 'Rest recovery was not saved. Retry, or refresh if the character has changed.')}</p> : <p role="status" data-testid="rest-success" className="text-[#355a50]">{restResult === 'long' ? label('长休已完成：HP、法术位和能力次数已恢复，生命骰已按上限恢复。', 'Long rest completed: HP, spell slots and ability uses restored; Hit Dice recovered up to the limit.') : label('短休已完成，资源已恢复。', 'Short rest completed; resources restored.')}</p>)}
    {(shape || polymorph) && recoveryUnallocated && <p role="status">{label('本体旧存档的生命骰尚未分配。请先恢复原形并分配生命骰，再结算长休。', 'Your original form has unallocated legacy Hit Dice. Revert and allocate them before resolving a long rest.')}</p>}
    {rest && <div className="space-y-3 rounded border border-primary p-3" role="region" aria-label={label('休息恢复预览', 'Rest recovery preview')} data-testid="rest-preview">
      <h4 className="font-semibold">{label('恢复预览', 'Recovery preview')} · {t(`charView.${rest}Rest`)}</h4>
      <p>{rest === 'long' ? label('结束专注及待处理的专注豁免；恢复全部 HP、普通法术位与契约位，清除临时 HP。', 'End concentration and pending concentration saves; restore all HP, regular and Pact slots, and clear temporary HP.') : label('恢复契约位；普通法术位默认不恢复，可在下方选择奥术回想。先结算生命骰，需要时勾选休憩曲。', 'Restore Pact slots; regular slots stay spent unless Arcane Recovery is selected below. Spend Hit Dice first, then select Song of Rest if applicable.')}</p>
      {rest==='short'&&<ArcaneRecoveryChoiceControls draft={arcane} zh={zh} disabled={busy}/>}
      {readCombatState(source.combat_state_json).classState.artificer.arcaneArmor.fieldUsed > 0 && <p data-testid="defensive-field-rest-preview">{rest === 'long'
        ? label(`防护场：已用次数归零，恢复至 ${defensiveFieldLimit(source)} 次；长休清除临时生命。`, `Defensive Field: clear spent uses, restoring ${defensiveFieldLimit(source)} uses; long rest clears temporary HP.`)
        : label('防护场：短休不恢复次数；仍穿着原护甲时保留其剩余临时生命。', 'Defensive Field: short rest does not recover uses; remaining temporary HP stays while the source armor is worn.')}</p>}
      {ownsWizardTalent(source,'signature')&&readCombatState(source.combat_state_json).classState.wizardSpells.signature&&<p data-testid="wizard-signature-rest-preview">{label('招牌法术：分别恢复两个选定法术的免位施放次数，各自最多一次。','Signature Spells: restore each selected spell’s slot-free cast separately, up to one use each.')}</p>}
      {rest === 'short' && sorceryRecovery > 0 && <p data-testid="sorcery-rest-preview">{label(`术法恢复：恢复 ${sorceryRecovery} 术法点，不超过上限。`, `Sorcerous Restoration: recover ${sorceryRecovery} sorcery points, capped at your maximum.`)}</p>}
      {createdSlots.some((slot) => slot.total) && <p data-testid="created-slots-rest-preview">{rest === 'long'
        ? label(`临时创造法术位全部消失（尚余 ${createdSlots.reduce((sum, slot) => sum + slot.total - slot.used, 0)} 个）。`, `All created slots vanish (${createdSlots.reduce((sum, slot) => sum + slot.total - slot.used, 0)} unspent).`)
        : arcane.available ? label('临时创造法术位保留；仅恢复本次奥术回想明确选择的已消耗临时位。', 'Created slots persist; only expended created slots selected for Arcane Recovery are restored.') : label('临时创造法术位保留，已消耗的临时位不恢复。', 'Created slots persist; spent created slots are not restored.')}</p>}
      {rest === 'short' && songAvailable && <div className="space-y-2" data-testid="song-of-rest-self"><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" disabled={!songEligible} checked={song} onChange={(e) => setSong(e.target.checked)} /><span>{label(`我在本次短休中演奏并能听见休憩曲，额外恢复 1d${songSides}`, `I performed and can hear Song of Rest during this short rest; heal an extra 1d${songSides}`)}</span></label>{!songEligible && <p>{label('需先消耗生命骰并恢复生命，且能表演。', 'First spend Hit Dice to regain HP, and be able to perform.')}</p>}{song && <label className="block">{label('休憩曲实体骰点（留空自动掷骰）', 'Physical Song of Rest die (blank to roll)')}<input className={inputClass} type="number" min={1} max={songSides} value={songRoll} onChange={(e) => setSongRoll(e.target.value)} /></label>}</div>}
      <ul className="list-inside list-disc">{Object.entries(resources).filter(([, resource]) => rest === 'long' || resource.reset === 'short').map(([id, resource]) => <li key={id}>{(!zh && resource.sourceId ? resource.nameEn : resource.name) || id}: +{resource.used} / {resource.max}</li>)}</ul>
      {rest === 'long' && <div className="space-y-2">
        {(shape || polymorph) && <p>{!shape || shape.remainingSeconds <= 28800 ? label('长休内形态到期；恢复本体生命和下列本体生命骰。', 'The form expires during this rest; restore original HP and the original Hit Dice below.') : label('长休结束时仍在形态内；恢复形态生命和形态生命骰，本体保存值不变。', 'The form remains after this rest; restore form HP and form Hit Dice. Original values stay saved.')}</p>}
        <p>{label(`选择恢复的生命骰（最多 ${budget} 枚）：`, `Choose Hit Dice to recover (up to ${budget}):`)}</p>
        {recoveryEntries.map(([id, pool]) => <label key={id} className="mr-3 inline-flex items-center gap-2">{poolName(id)} d{pool.die}
          <input className={inputClass} data-testid={`recover-hit-dice-${id}`} type="number" min="0" max={pool.used} value={recovery[id] ?? '0'} onChange={(e) => setRecovery({ ...recovery, [id]: e.target.value })} />
        </label>)}
        {recoveryEntries.length === 0 && <p>{label('聚合骰池恢复', 'Aggregate dice restored')}: {Math.min(budget, recoveryCharacter.hit_dice_used)}</p>}
      </div>}
      <p className="text-xs text-muted-foreground">{label('请确认游戏内休息已经完成。气需要至少 30 分钟冥想；灵活施法在行动行操作。奥术回想可在本预览选择；自然回复及其他特殊恢复仍需按特性结算。', 'Confirm the in-game rest has finished. Ki requires 30 minutes of meditation. Use the Flexible Casting action rows for conversions. Select Arcane Recovery above; resolve Natural Recovery and other special recovery using their feature rules.')}</p>
      <div className="flex gap-2">
        <button className={buttonClass} data-testid="confirm-rest" disabled={busy || (rest==='short'&&!arcane.valid) || (rest === 'short' && song && (!songEligible || !songValid)) || (rest === 'long' && (!recoveryValid || life !== 'alive')) || life === 'dead'} onClick={async (event) => {
          if (busy || restPending.current || event.detail > 1) return;
          restPending.current = true;
          const action: CharacterAction = rest === 'short' ? { type: 'shortRest',arcaneRecovery:arcane.choice,requestId:crypto.randomUUID(),expectedRevision:source.revision!, ...(song ? { songOfRest: { roll: songRoll.trim() ? Number(songRoll) : undefined } } : {}) } : { type: 'longRest', endConcentration: true, recoverHitDice: Object.fromEntries(Object.entries(recoveryValues).map(([id, value]) => [id, value ?? 0])) };
          if(action.type==='shortRest'){
            const previous=shortRetry.current;
            if(previous&&previous.expectedRevision===source.revision&&JSON.stringify(previous.arcaneRecovery)===JSON.stringify(action.arcaneRecovery)&&JSON.stringify(previous.songOfRest)===JSON.stringify(action.songOfRest)){action.requestId=previous.requestId;}else shortRetry.current=action;
          }
          setRestResult(null);
          try { if (await (action.type === 'longRest' ? applyDiceAction(action) : onAction(action))) {setRestResult(rest);setRest(null);shortRetry.current=null;arcane.setEnabled(false);arcane.setStudied(false);arcane.setValues({});} else setRestResult('error'); } catch { setRestResult('error'); } finally { restPending.current = false; }
        }}>{label('休息已完成，应用恢复', 'Rest completed — apply recovery')}</button>
        <button className={buttonClass} disabled={busy} onClick={() => setRest(null)}>{label('取消', 'Cancel')}</button>
      </div>
    </div>}
  </div>;
}
