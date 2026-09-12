/** Spending remains attached to its original pool when the build changes. */
export function SpellSlotSpendingNotice({regular, used, pactTotal, pactUsed, zh}: {regular: number[]; used: number[]; pactTotal: number; pactUsed: number; zh: boolean}) {
  const retained = used.flatMap((spent, i) => spent > (regular[i] ?? 0) ? [{level: i + 1, spent, total: regular[i] ?? 0}] : []);
  if (!retained.length && pactUsed <= pactTotal) return null;
  return <div data-testid="spell-slot-spending-retained" className="min-w-0 space-y-1 rounded border border-border p-3 text-sm [overflow-wrap:anywhere]">
    <p className="font-semibold">{zh ? '容量变化前的已用法术位' : 'Spell slots spent before capacity changed'}</p>
    {retained.map(slot => <p key={slot.level}>{zh ? `普通 ${slot.level} 环：已用 ${slot.spent}，当前上限 ${slot.total}` : `Regular level ${slot.level}: ${slot.spent} spent, current capacity ${slot.total}`}</p>)}
    {pactUsed > pactTotal && <p>{zh ? `契约法术位：已用 ${pactUsed}，当前上限 ${pactTotal}` : `Pact slots: ${pactUsed} spent, current capacity ${pactTotal}`}</p>}
    <p>{zh ? '恢复等级或覆盖值不会返还这些消耗。普通位长休恢复，契约位短／长休恢复；奥术回想只列出当前仍有容量的环级。' : 'Restoring levels or overrides does not refund this spending. Regular slots recover on a long rest; pact slots on a short/long rest. Arcane Recovery only lists levels with current capacity.'}</p>
  </div>;
}
