import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { ownsFavoredFoe, favoredFoeDie } from '../../../shared/favored-foe';
import type { FavoredFoeChoice } from '../../../shared/favored-foe-state';
import { FAVORED_FOE, FAVORED_FOE_RESOURCE } from '../../../shared/ranger-feature-choice';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput } from './styles';
export function FavoredFoeChoiceControl({ character, value, onChange, zh, disabled, creature = true }: { character: CharacterRecord; value?: FavoredFoeChoice; onChange: (value: FavoredFoeChoice | undefined) => void; zh: boolean; disabled?: boolean; creature?: boolean }) {
  if (!ownsFavoredFoe(character)) return null;
  const combat = readCombatState(character.combat_state_json), foe = combat.classState.favoredFoe;
  const l = (cn: string, en: string) => zh ? cn : en;
  const resource = JSON.parse(character.feature_resources_json || '{}')[FAVORED_FOE_RESOURCE];
  const remaining = resource ? Math.max(0, resource.max - resource.used) : 0;
  const available = combat.classState.ownTurn && !combat.classState.usedThisTurn.includes(FAVORED_FOE) && foe?.firstDamageTurn !== combat.classState.turn;
  return <fieldset disabled={disabled || !creature} className="min-w-0 space-y-2 rounded border border-success-edge p-3 text-sm" data-testid="favored-foe-choice">
    <label className="block">{l('本击宿怨', 'Favored Foe for this hit')}<select className={combatInput} value={value?.mode ?? ''} onChange={e => onChange(e.target.value === 'mark' ? { mode: 'mark', addDamage: available, firstHitThisTurn: false, replaceConcentration: false } : e.target.value === 'damage' && foe ? { mode: 'damage', markId: foe.id, addDamage: true, firstHitThisTurn: false } : undefined)}>
      <option value="">{l('不使用', 'Do not use')}</option><option value="mark" disabled={!remaining}>{l(`标记本击目标 · 剩余 ${remaining}`, `Mark this hit target · ${remaining} remaining`)}</option>
      {foe?.state === 'active' && <option value="damage" disabled={!available}>{l('附加伤害', 'Add damage')} · {foe.target}</option>}
    </select></label>
    <p>{l(`每个自己回合首次命中并造成伤害可加 1d${favoredFoeDie(character)}；标记使用次数长休恢复。`, `The first damaging hit on your turn can add 1d${favoredFoeDie(character)}. Mark uses recover on a long rest.`)}</p>
    {!available && <p>{l('当前没有自己的首次附伤机会；仍可命中后花次数标记。', 'No first-hit damage opportunity now; a hit can still spend a use to mark.')}</p>}
    {value?.mode === 'mark' && <><label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!available} checked={!!value.addDamage} onChange={e => onChange({ ...value, addDamage: e.target.checked, firstHitThisTurn: false })} />{l('本击加入宿怨伤害', 'Add Favored Foe damage to this hit')}</label>
      {combat.concentration && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!value.replaceConcentration} onChange={e => onChange({ ...value, replaceConcentration: e.target.checked })} />{l('结束当前专注，改为专注宿怨', 'End current concentration and concentrate on Favored Foe')}</label>}</>}
    {value?.addDamage && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!value.firstHitThisTurn} onChange={e => onChange({ ...value, firstHitThisTurn: e.target.checked })} />{l('这是自己本回合首次命中该标记者且对其造成伤害', 'This is my first hit this turn that damages the marked creature')}</label>}
  </fieldset>;
}
export function FavoredFoeStatus({ character, zh, busy, onAction }: { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> }) {
  const resolution = useCombatResolution(character, busy, onAction), combat = readCombatState(character.combat_state_json), foe = combat.classState.favoredFoe;
  const resource = JSON.parse(character.feature_resources_json || '{}')[FAVORED_FOE_RESOURCE], l = (cn: string, en: string) => zh ? cn : en;
  return <div className="space-y-2 text-sm" data-testid="favored-foe-status"><p>{l('宿怨替换宿敌；命中后在武器、法术或天然攻击中选择标记，随伤害结算。', 'Favored Foe replaces Favored Enemy. After a weapon, spell or natural attack hits, choose the mark with its damage.')}</p>
    <p>{l('剩余次数', 'Remaining uses')}: {resource ? `${Math.max(0, resource.max - resource.used)}/${resource.max}` : '0'} · 1d{favoredFoeDie(character)} · {l('长休恢复', 'Long rest recovery')}</p>
    {foe && <p>{foe.target} · {foe.state === 'active' ? l(`专注剩余 ${foe.remainingSeconds} 秒`, `${foe.remainingSeconds}s concentration remaining`) : l('已结束', 'Ended')}</p>}
    {foe?.state === 'active' && <button className={combatButton} disabled={busy} onClick={e => { if (e.detail < 2) void resolution.run({ ability: 'end-favored-foe', markId: foe.id }); }}>{l('结束宿怨', 'End Favored Foe')}</button>}
    {resolution.error && <p role="alert">{l('未保存，请检查当前标记后重试。', 'Not saved; check the current mark and retry.')}</p>}
  </div>;
}
