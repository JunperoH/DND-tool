import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { activeArmorModel } from '../../../shared/armor-model';
import { classLevel } from '../../../shared/combat-character';
import { defensiveFieldBonusUsed, defensiveFieldLimit } from '../../../shared/defensive-field';
import { cannotAct } from '../../../shared/conditions';
import { useCombatResolution } from './useCombatResolution';
import { combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
const statuses = {active: ['仍生效', 'Active'], depleted: ['已吸收伤害或清空', 'Absorbed or cleared'], replaced: ['被其他临时生命替换', 'Replaced by temporary HP'], doffed: ['脱甲结束', 'Ended on doffing'], 'armor-ended': ['原护甲失效', 'Source armor ended'], 'long-rest': ['长休结束', 'Ended on long rest'], 'manual-edit': ['手动修改临时生命', 'Temporary HP edited']} as const;
export function DefensiveFieldControls(props: Props) {
  const combat = readCombatState(props.character.combat_state_json);
  return <FieldForm key={JSON.stringify([props.character.id, props.character.temp_hp, combat.tempHpSource, combat.classState.artificer.arcaneArmor.fieldUsed, combat.classState.turn])} {...props}/>;
}
function FieldForm({character, zh, busy, onAction}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), state = combat.classState.artificer.arcaneArmor;
  const armor = activeArmorModel(character, combat), maximum = defensiveFieldLimit(character), level = classLevel(character, 'artificer');
  const [replace, setReplace] = useState(false), resolution = useCombatResolution(character, busy, onAction);
  const eligible = armor?.model === 'guardian';
  const blocked = busy || !eligible || !combat.classState.ownTurn || cannotAct(character, combat) || defensiveFieldBonusUsed(combat) || state.fieldUsed >= maximum;
  return <section data-testid="defensive-field-controls" className="min-w-0 space-y-2 rounded border border-border p-3 text-sm">
    <strong>{l('防护场', 'Defensive Field')}</strong>
    <p data-testid="defensive-field-uses">{l('剩余次数', 'Uses remaining')} {Math.max(0, maximum - state.fieldUsed)}/{maximum} · {l('长休恢复；短休不恢复', 'Recovers on a long rest, not a short rest')}</p>
    <p>{l(`附赠动作获得 ${level} 临时生命（奇械师等级）。脱下原护甲时失去仍来自该防护场的剩余值；后来替换它的其他临时生命不受影响。`, `Bonus action: gain ${level} temporary HP (artificer level). Doffing the source armor removes remaining field HP; later temporary HP that replaced it is unaffected.`)}</p>
    {!eligible && <p>{l('需要穿着守护者型号的奥术护甲才能再次使用。', 'Wear Guardian Arcane Armor to use this again.')}</p>}
    <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="defensive-field-replace" type="checkbox" checked={replace} disabled={blocked} onChange={e => setReplace(e.target.checked)}/><span>{l(`将当前 ${character.temp_hp} 临时生命替换为 ${level}，即使新值更小也不保留旧值。`, `Replace the current ${character.temp_hp} temporary HP with ${level}, even if this is lower.`)}</span></label>
    <button data-testid="defensive-field-use" className={combatPrimary} disabled={blocked || !replace} onClick={e => {if (e.detail < 2 && armor) void resolution.run({ability: 'defensive-field', armorId: armor.id, replaceTemporaryHp: true});}}>{l('附赠动作 · 启用防护场', 'Bonus action · Activate Defensive Field')}</button>
    {state.fields.slice(0, 3).map(field => <p key={field.id} data-testid="defensive-field-receipt">{l('临时生命', 'Temporary HP')} {field.previousHp} → {field.granted} · {l('剩余', 'Remaining')} {field.remaining} · {statuses[field.status][zh ? 0 : 1]}</p>)}
    {resolution.error && <p role="alert">{l('操作未保存，请核对型号、附赠动作与剩余次数。', 'Action not saved; check the model, bonus action and remaining uses.')}</p>}
  </section>;
}
