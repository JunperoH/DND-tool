import { useEffect, useRef, useState } from 'react';
import { api, RuleValidationError, type CharacterRecord } from '@/lib/api';
import type { InfusionRepairPreview, InfusionReview } from '../../shared/infusion-review';
import { combatButton, combatPrimary } from './combat/styles';

export function InfusionReviewControls({character, zh, busy, onBusy, onSaved}: {
  character: CharacterRecord; zh: boolean; busy: boolean;
  onBusy: (busy: boolean) => void; onSaved: (character: CharacterRecord) => void;
}) {
  const [review, setReview] = useState<InfusionReview | null>(null);
  const [keep, setKeep] = useState<string[]>([]);
  const [preview, setPreview] = useState<InfusionRepairPreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const inFlight = useRef(false);
  const l = (cn: string, en: string) => zh ? cn : en;
  useEffect(() => {
    let cancelled = false;
    api.getInfusionReview(character.id).then(data => {
      if (cancelled) return;
      setReview(data); setKeep(data.options.filter(row => row.eligible).map(row => row.key));
      setPreview(null); setConfirmed(false); setError('');
    }).catch(() => { if (!cancelled) setError('load'); });
    return () => { cancelled = true; };
  }, [character.id, character.revision, refresh]);
  if (!review?.required && !error) return null;
  const mainCount = review?.options.filter(row => row.parent === null && keep.includes(row.key)).length ?? 0;
  const invalidParent = review?.options.some(row => keep.includes(row.key) && row.parent !== null && !keep.includes(row.parent));
  async function submit(save: boolean) {
    if (!review || inFlight.current || busy) return;
    inFlight.current = true; onBusy(true); setError('');
    try {
      if (save && preview && confirmed) {
        const updated = await api.repairInfusions(character.id, {expectedRevision: review.revision, keep, endedIds: preview.ended.map(row => row.id), requestId: crypto.randomUUID(), confirmed: true});
        onSaved(updated);
      } else { setPreview(await api.previewInfusionRepair(character.id, review.revision, keep)); setConfirmed(false); }
    } catch (err) { setError(err instanceof RuleValidationError ? err.message : l('角色可能已变化，请刷新页面后重新核对。', 'The character may have changed. Reload the page and review again.')); }
    finally { inFlight.current = false; onBusy(false); }
  }
  return <section className="min-w-0 space-y-3 rounded-lg border border-primary/40 bg-card p-4 text-sm" data-testid="infusion-review" aria-label={l('核对旧注法记录', 'Review legacy infusions')}>
    <h2 className="font-semibold">{l('核对旧注法记录', 'Review legacy infusions')}</h2>
    {error && <p role="alert">{error === 'load' ? l('未能读取注法核对结果。', 'Could not load the infusion review.') : error}</p>}
    {error === 'load' && <button className={combatButton} disabled={busy} onClick={() => setRefresh(value => value + 1)}>{l('重试', 'Retry')}</button>}
    {review?.required && <>
      <ul className="list-disc space-y-1 pl-5">{review.issues.map((issue, i) => <li key={i}>{zh ? issue.zh : issue.en}</li>)}</ul>
      <p>{l(`选择保留的已知注法：${mainCount}/${review.maximum}。可以少选，修复不会替你学习新知识。`, `Choose known infusions to retain: ${mainCount}/${review.maximum}. You may leave slots unfilled; repair does not learn new knowledge.`)}</p>
      <div className="grid gap-2 sm:grid-cols-2">{review.options.map(row => <label key={row.key} className="flex min-h-11 items-start gap-2 rounded border border-border p-3 break-words">
        <input type="checkbox" className="mt-1" data-testid={`retain-${row.key}`} checked={keep.includes(row.key)} disabled={busy || !row.eligible} onChange={event => {
          setKeep(event.target.checked ? [...keep, row.key] : keep.filter(key => key !== row.key && !review.options.some(child => child.key === key && child.parent === row.key)));
          setPreview(null); setConfirmed(false);
        }}/>
        <span className="min-w-0">{zh ? row.name : row.nameEn}{row.parent !== null && ` · ${l('复制物品选项', 'Replicated item option')}`}
          {!row.eligible && <span className="block text-muted-foreground">{l('当前不符合条件，将移除。', 'Currently ineligible; will be removed.')}</span>}
        </span>
      </label>)}</div>
      <button className={combatButton} disabled={busy || mainCount > review.maximum || !!invalidParent} onClick={() => void submit(false)}>{l('预览修复结果', 'Preview repair')}</button>
      {preview && <div className="space-y-2 rounded border border-border p-3" data-testid="infusion-repair-preview">
        <p>{l('将移除的知识：', 'Knowledge to remove: ')}{preview.removed.map(row => zh ? row.name : row.nameEn).join(zh ? '、' : ', ') || l('无', 'None')}</p>
        <p>{l('将结束注法的物品：', 'Items losing their infusion: ')}{preview.ended.map(row => zh ? row.name : row.nameEn).join(zh ? '、' : ', ') || l('无', 'None')}</p>
        <p>{l('原有历史会保留，已有升级替换消耗不会返还。装备数值随修复更新。', 'Existing history is retained and spent replacements are not refunded. Equipment values update with the repair.')}</p>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>{l('确认保留项及上述物品失效', 'Confirm retained knowledge and affected items')}</label>
        <button className={combatPrimary} disabled={busy || !confirmed} onClick={() => void submit(true)}>{l('确认修复注法记录', 'Confirm infusion repair')}</button>
      </div>}
    </>}
  </section>;
}
