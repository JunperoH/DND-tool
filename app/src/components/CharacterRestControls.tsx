import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CharacterRecord } from '../../shared/character-document';
import type { CharacterAction } from '../../shared/character-action';
import { characterLifeStatus, type CharacterResourceState, type HitDicePools } from '../../shared/character-runtime';

type Props = { character: CharacterRecord; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const inputClass = 'w-20 rounded border border-border bg-background px-2 py-1';
const buttonClass = 'rounded border border-border px-3 py-1 text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40';
const count = (value: string) => value.trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null;
const read = <T,>(value: string | null | undefined, fallback: T): T => { try { return value ? JSON.parse(value) : fallback; } catch { return fallback; } };

export function CharacterRestControls({ character, busy, onAction }: Props) {
  const { t, i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh') ?? true;
  const label = (cn: string, en: string) => zh ? cn : en;
  const pools = read<HitDicePools>(character.hit_dice_pools_json, {});
  const entries = Object.entries(pools);
  const unallocated = entries.length > 0 && entries.reduce((sum, [, pool]) => sum + pool.used, 0) !== character.hit_dice_used;
  const [rolls, setRolls] = useState<Record<string, string>>({});
  const [allocation, setAllocation] = useState<Record<string, string>>({});
  const [legacyHealing, setLegacyHealing] = useState('0');
  const [rest, setRest] = useState<'short' | 'long' | null>(null);
  const [recovery, setRecovery] = useState<Record<string, string>>({});
  const life = characterLifeStatus(character.current_hp ?? 0, character.death_save_failures, character.life_status);
  const abilities = read<Record<string, number>>(character.ability_scores_json, {});
  const con = Math.floor(((abilities.con ?? 10) - 10) / 2);
  const budget = Math.max(1, Math.floor(character.level / 2));
  const resources = read<Record<string, CharacterResourceState>>(character.feature_resources_json, {});
  const poolName = (id: string) => {
    const cls = character.classes.find((row) => row.class_id === id);
    return (zh ? cls?.class_name_zh || cls?.class_name_en : cls?.class_name_en) || id;
  };
  const allocationValues = Object.fromEntries(entries.map(([id]) => [id, count(allocation[id] ?? String(pools[id].used))]));
  const allocationValid = Object.entries(allocationValues).every(([id, value]) => value !== null && value <= pools[id].total)
    && Object.values(allocationValues).reduce<number>((sum, value) => sum + (value ?? 0), 0) === character.hit_dice_used;
  const recoveryValues = Object.fromEntries(entries.map(([id]) => [id, count(recovery[id] ?? '0')]));
  const recoveryValid = Object.entries(recoveryValues).every(([id, value]) => value !== null && value <= pools[id].used)
    && Object.values(recoveryValues).reduce<number>((sum, value) => sum + (value ?? 0), 0) <= budget;
  function preview(kind: 'short' | 'long') {
    let remaining = budget;
    setRecovery(Object.fromEntries(entries.map(([id, pool]) => {
      const amount = Math.min(remaining, pool.used); remaining -= amount;
      return [id, String(amount)];
    })));
    setRest(kind);
  }
  return <div className="space-y-3 text-sm">
    <h3 className="font-medium">{t('charView.hitDice')}</h3>
    {unallocated && <div className="space-y-2 rounded border border-amber-500 p-3" data-testid="hit-dice-allocation">
      <p>{label(`旧记录已消耗 ${character.hit_dice_used} 枚生命骰，请分配到职业（总数必须一致）。`, `Assign the ${character.hit_dice_used} spent Hit Dice from this legacy record to their classes; keep the same total.`)}</p>
      {entries.map(([id, pool]) => <label key={id} className="mr-3 inline-flex items-center gap-2">{poolName(id)} d{pool.die}
        <input className={inputClass} type="number" min="0" max={pool.total} value={allocation[id] ?? String(pool.used)} onChange={(e) => setAllocation({ ...allocation, [id]: e.target.value })} />
      </label>)}
      <button className={buttonClass} disabled={busy || !allocationValid} onClick={() => void onAction({ type: 'allocateHitDice', used: Object.fromEntries(Object.entries(allocationValues).map(([id, value]) => [id, value ?? 0])) })}>{label('保存分配', 'Save allocation')}</button>
    </div>}
    {entries.map(([id, pool]) => {
      const roll = count(rolls[id] ?? '1');
      return <div key={id} className="flex flex-wrap items-center gap-2 rounded border border-border p-2" data-testid={`hit-dice-${id}`}>
        <span>{poolName(id)} · d{pool.die} · {pool.total - pool.used}/{pool.total}</span>
        <label>{label('骰点', 'Roll')} <input className={inputClass} type="number" min="1" max={pool.die} value={rolls[id] ?? '1'} onChange={(e) => setRolls({ ...rolls, [id]: e.target.value })} /></label>
        <span>CON {con >= 0 ? '+' : ''}{con} → {roll === null ? '—' : Math.max(0, roll + con)} HP</span>
        <button className={buttonClass} disabled={busy || unallocated || life === 'dead' || pool.used >= pool.total || roll === null || roll < 1 || roll > pool.die}
          onClick={() => roll !== null && void onAction({ type: 'spendHitDie', classId: id, roll })}>{t('charView.spendHitDie')}</button>
      </div>;
    })}
    {entries.length === 0 && <div className="flex flex-wrap items-center gap-2">
      <span>{character.level - character.hit_dice_used}/{character.level}</span>
      <label>{t('charView.healingRoll')} <input className={inputClass} type="number" min="0" value={legacyHealing} onChange={(e) => setLegacyHealing(e.target.value)} /></label>
      <button className={buttonClass} disabled={busy || life === 'dead' || count(legacyHealing) === null || character.hit_dice_used >= character.level} onClick={() => void onAction({ type: 'spendHitDie', healing: count(legacyHealing) ?? 0 })}>{t('charView.spendHitDie')}</button>
    </div>}
    <div className="flex gap-2">
      <button className={buttonClass} data-testid="short-rest" disabled={busy || life === 'dead'} onClick={() => preview('short')}>{t('charView.shortRest')}</button>
      <button className={buttonClass} data-testid="long-rest" disabled={busy || life !== 'alive' || unallocated} onClick={() => preview('long')}>{t('charView.longRest')}</button>
    </div>
    {rest && <div className="space-y-3 rounded border border-primary p-3" role="region" aria-label={label('休息恢复预览', 'Rest recovery preview')} data-testid="rest-preview">
      <h4 className="font-semibold">{label('恢复预览', 'Recovery preview')} · {t(`charView.${rest}Rest`)}</h4>
      <p>{rest === 'long' ? label('恢复全部 HP、普通法术位与契约位；清除临时 HP。', 'Restore all HP, regular and Pact slots; clear temporary HP.') : label('恢复契约位；普通法术位与 HP 保持不变。生命骰请单独结算。', 'Restore Pact slots; keep regular slots and HP. Spend Hit Dice separately.')}</p>
      <ul className="list-inside list-disc">{Object.entries(resources).filter(([, resource]) => rest === 'long' || resource.reset === 'short').map(([id, resource]) => <li key={id}>{(!zh && resource.sourceId ? resource.nameEn : resource.name) || id}: +{resource.used} / {resource.max}</li>)}</ul>
      {rest === 'long' && <div className="space-y-2">
        <p>{label(`选择恢复的生命骰（最多 ${budget} 枚）：`, `Choose Hit Dice to recover (up to ${budget}):`)}</p>
        {entries.map(([id, pool]) => <label key={id} className="mr-3 inline-flex items-center gap-2">{poolName(id)} d{pool.die}
          <input className={inputClass} data-testid={`recover-hit-dice-${id}`} type="number" min="0" max={pool.used} value={recovery[id] ?? '0'} onChange={(e) => setRecovery({ ...recovery, [id]: e.target.value })} />
        </label>)}
        {entries.length === 0 && <p>{label('聚合骰池恢复', 'Aggregate dice restored')}: {Math.min(budget, character.hit_dice_used)}</p>}
      </div>}
      <p className="text-xs text-muted-foreground">{label('请确认游戏内休息已经完成。气需要至少 30 分钟冥想；奥术回想、自然回复、术法转换及其他特殊恢复请阅读特性并手动结算。', 'Confirm the in-game rest has finished. Ki requires 30 minutes of meditation. Resolve Arcane Recovery, Natural Recovery, sorcery conversions and other special recovery manually using the feature rules.')}</p>
      <div className="flex gap-2">
        <button className={buttonClass} data-testid="confirm-rest" disabled={busy || (rest === 'long' && (!recoveryValid || life !== 'alive')) || life === 'dead'} onClick={() => {
          const action: CharacterAction = rest === 'short' ? { type: 'shortRest' } : { type: 'longRest', recoverHitDice: Object.fromEntries(Object.entries(recoveryValues).map(([id, value]) => [id, value ?? 0])) };
          void onAction(action).then((saved) => { if (saved) setRest(null); });
        }}>{label('休息已完成，应用恢复', 'Rest completed — apply recovery')}</button>
        <button className={buttonClass} disabled={busy} onClick={() => setRest(null)}>{label('取消', 'Cancel')}</button>
      </div>
    </div>}
  </div>;
}
