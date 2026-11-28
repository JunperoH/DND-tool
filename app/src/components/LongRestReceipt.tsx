import { CircleCheck } from 'lucide-react';
import { readCombatState } from '../../shared/combat';
import type { CharacterRecord } from '../../shared/character-document';
import type { CharacterResourceState, HitDicePools } from '../../shared/character-runtime';
import { projectDruidCharacter } from '../../shared/druid-view';
import { combatSlots } from '../lib/combat-costs';
import { parseJson } from '../engine/types';

export function LongRestReceipt({ before, after, zh, onPrepare }: {
  before: CharacterRecord; after: CharacterRecord; zh: boolean; onPrepare?: () => void;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const oldCombat = readCombatState(before.combat_state_json);
  const newCombat = readCombatState(after.combat_state_json);
  const oldBody = projectDruidCharacter(before);
  const newBody = projectDruidCharacter(after);
  const hp = (body: CharacterRecord) => `${body.current_hp ?? '—'}/${body.max_hp ?? '—'}`;
  const hitDice = (body: CharacterRecord) => {
    const pools = Object.values(parseJson<HitDicePools>(body.hit_dice_pools_json, {}));
    return pools.length ? pools.reduce((total, pool) => total + Math.max(0, pool.total - pool.used), 0)
      : Math.max(0, body.level - body.hit_dice_used);
  };
  const newSlots = new Map(combatSlots(after, 1).map(slot => [slot.id, slot]));
  const oldResources = parseJson<Record<string, CharacterResourceState>>(before.feature_resources_json, {});
  const newResources = parseJson<Record<string, CharacterResourceState>>(after.feature_resources_json, {});
  const resourceValue = (resource: CharacterResourceState) => `${Math.max(0, resource.max - resource.used)}/${resource.max}`;
  const rows = [
    { id: 'hp', label: l('生命', 'HP'), from: hp(oldBody), to: hp(newBody) },
    { id: 'temp', label: l('临时生命', 'Temporary HP'), from: before.temp_hp, to: after.temp_hp },
    { id: 'dice', label: l('剩余生命骰', 'Hit Dice remaining'), from: hitDice(oldBody), to: hitDice(newBody) },
    ...combatSlots(before, 1).map(slot => ({
      id: slot.id,
      label: slot.pact ? l(`契约 ${slot.level} 环`, `Pact L${slot.level}`) : slot.created ? l(`临时 ${slot.level} 环`, `Created L${slot.level}`) : l(`${slot.level} 环法术位`, `Level ${slot.level} slots`),
      from: `${slot.remaining}/${slot.total}`,
      to: newSlots.has(slot.id) ? `${newSlots.get(slot.id)!.remaining}/${newSlots.get(slot.id)!.total}` : l('已结束', 'Ended'),
    })),
    ...Object.entries(oldResources).flatMap(([id, resource]) => newResources[id] && !resource.inactive ? [{
      id, label: (zh ? resource.name : resource.nameEn || resource.name) || id,
      from: resourceValue(resource), to: resourceValue(newResources[id]),
    }] : []),
  ].filter(row => row.from !== row.to);
  const ended = oldCombat.selfEffects.filter(effect => !newCombat.selfEffects.some(current => current.id === effect.id));
  const endedConcentration = oldCombat.concentration && oldCombat.concentration !== newCombat.concentration;
  return <section className="v3-rest-receipt">
    <div role="status" data-testid="rest-success">
      <h3><CircleCheck size={17} />{l('长休已完成', 'Long rest completed')}</h3>
      {rows.length > 0 && <dl>{rows.map(row => <div key={row.id}><dt>{row.label}</dt><dd>{row.from} → {row.to}</dd></div>)}</dl>}
      {endedConcentration && <p>{l('专注已结束', 'Concentration ended')}</p>}
      {ended.length > 0 && <p>{l(`结束了 ${ended.length} 项持续效果`, `${ended.length} ongoing effects ended`)}</p>}
      {!rows.length && !endedConcentration && !ended.length && <p>{l('生命与资源已是当前可恢复状态。', 'HP and resources were already at their recoverable values.')}</p>}
    </div>
    {onPrepare && <button type="button" className="v3-small-button" onClick={onPrepare}>{l('准备法术', 'Prepare spells')}</button>}
  </section>;
}
