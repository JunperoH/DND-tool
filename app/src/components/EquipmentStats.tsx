import type { WeaponAttackProfile } from '@/engine/types';
import { equipmentStatFields, type EquipmentInfo } from '@/lib/equipment-display';

/** Item numbers stay visible outside the editor. Draft previews and saved records use the same fields. */
export function EquipmentStats({ equipment, bonus, zh, attack, dexModifier, magical = false, compact = false }: {
  equipment: EquipmentInfo; bonus: number; zh: boolean; magical?: boolean; compact?: boolean; dexModifier?: number;
  attack?: Pick<WeaponAttackProfile, 'attackBonus' | 'damageDice' | 'damageBonus' | 'proficient' | 'ability'>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const fields = equipmentStatFields({ equipment, bonus, zh, attack, dexModifier, magical });
  const visibleFields = compact ? fields.summary : fields.full;
  if (compact && !visibleFields.length) return null;
  return <div className="@container space-y-2" data-testid={compact ? 'equipment-summary' : 'equipment-stats'}>
    {!!visibleFields.length && <dl className="grid grid-cols-2 gap-x-5 gap-y-2 rounded border border-border bg-muted/40 p-3 @min-[42rem]:grid-cols-3">
      {visibleFields.map(([name, value]) => <div key={name} className="min-w-0"><dt className="text-xs text-muted-foreground">{name}</dt><dd className={'mt-0.5 break-words font-medium tabular-nums' + (compact ? ' text-base' : '')}>{value}</dd></div>)}
    </dl>}
    {!compact && (equipment.description_zh || equipment.description_en) && <details className="rounded border border-border px-3 py-1"><summary className="min-h-11 cursor-pointer py-3 font-medium">{l('基础装备完整说明', 'Full base equipment description')}</summary><p className="pb-3 whitespace-pre-wrap [overflow-wrap:anywhere]">{zh ? equipment.description_zh || equipment.description_en : equipment.description_en || equipment.description_zh}</p></details>}
  </div>;
}
