import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { SpellRollSession } from '../../../shared/spell-roll-state';
import { damageLabels } from '../../../shared/combat-rolls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

export function SpellObjectDamage({ character, session, index, zh, busy, onAction }: {
  character: CharacterRecord; session: SpellRollSession; index: number; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const [target, setTarget] = useState(''), [eligible, setEligible] = useState(false);
  const [modifiers, setModifiers] = useState<Record<string, { resistant: boolean; vulnerable: boolean; immune: boolean }>>({});
  const resolution = useCombatResolution(character, busy, onAction), damage = session.instances[index].damage;
  const l = (cn: string, en: string) => zh ? cn : en, base = { castId: session.cast.id, index };
  if (!damage?.siegeSource || session.profile.kind === 'attack' || damage.stage?.result || (damage.stage?.chaos && !damage.stage.typeChosen)) return null;
  const types = [...new Set(damage.parts.map(part => part.type))];
  return <fieldset disabled={busy} className="min-w-0 space-y-2 border-t pt-3" data-testid="spell-object-damage">
    <legend className="font-semibold">{l('攻城 · 物件伤害', 'Siege Monster · object damage')}</legend>
    {!damage.applied && <>
      {session.cast.spellId === 'shatter' && <p>{l('粉碎音波：仅影响范围内未被穿戴或携带的非魔法物件。', 'Shatter: only nonmagical objects in the area that are not worn or carried are affected.')}</p>}
      <p>{l('对符合本法术条件的物件／建筑单独翻倍，再按类型减免；生物目标沿用原伤害。', 'Double damage separately for eligible objects or structures, then apply typed reductions. Creature targets use the original roll.')}</p>
      <label className="block">{l('物件目标', 'Object target')}<input className={combatInput} maxLength={100} value={target} onChange={e => { setTarget(e.target.value); setEligible(false); }} /></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={eligible} onChange={e => setEligible(e.target.checked)} />{l('此物件符合本法术目标条件，确实受到本次伤害', 'This object is eligible for this spell and was affected by this damage event')}</label>
      {types.map(type => <div key={type}><p>{damageLabels[type][zh ? 0 : 1]}</p><div className="flex flex-wrap gap-3">{(['resistant', 'vulnerable', 'immune'] as const).map((key, i) => <label key={key} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={modifiers[type]?.[key] ?? false} onChange={e => setModifiers({ ...modifiers, [type]: { ...(modifiers[type] ?? { resistant: false, vulnerable: false, immune: false }), [key]: e.target.checked } })} />{(zh ? ['抗性', '易伤', '免疫'] : ['Resistance', 'Vulnerability', 'Immunity'])[i]}</label>)}</div></div>)}
      <button className={combatPrimary} disabled={!eligible || !target.trim() || (damage.objects?.length ?? 0) >= 40 || damage.objects?.some(object => object.target === target.trim())} onClick={() => void resolution.run({ ability: 'spell-object-damage', ...base, damageId: damage.id, expectedDamageRevision: damage.revision, target, eligibleObject: true, modifiers: types.map(type => ({ type, ...modifiers[type] })) })}>{l('记录物件伤害', 'Record object damage')}</button>
    </>}
    {damage.objects?.map(object => <div className="space-y-2" key={object.id} data-testid="spell-object-result"><p><strong>{object.target} · {object.total}</strong></p>{object.groups.map(group => <p key={group.type}>{damageLabels[group.type][zh ? 0 : 1]} · {group.base} → {group.total}</p>)}
      {object.applied ? <p>{l('物件伤害已落实', 'Object damage applied')}</p> : <button className={combatButton} onClick={() => void resolution.run({ ability: 'spell-object-applied', ...base, objectId: object.id })}>{l('已扣除该物件生命', 'Object HP updated')}</button>}
    </div>)}
    {resolution.error && <p role="alert">{l('未保存，请检查目标与伤害记录。', 'Not saved; check the object and damage record.')}</p>}
  </fieldset>;
}
