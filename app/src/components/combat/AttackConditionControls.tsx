import type { CharacterRecord } from '../../../shared/character-document';
import { activeConditions, attackConditionMode } from '../../../shared/conditions';
import type { AttackContext } from '../../../shared/effect-state';
import { readCombatState, type RollRecord } from '../../../shared/combat';

export function AttackConditionControls({ character, zh, context, onChange, mode, disabled }: {
  character: CharacterRecord; zh: boolean; context: AttackContext; onChange: (next: AttackContext) => void; mode: RollRecord['mode']; disabled?: boolean;
}) {
  const combat = readCombatState(character.combat_state_json);
  const conditions = activeConditions(character, combat);
  const l = (cn: string, en: string) => zh ? cn : en;
  const applied = attackConditionMode(character, combat, mode, false, context);
  if (!conditions.size) return null;
  return <div className="space-y-1 text-sm" data-testid="attack-conditions">
    {conditions.has('incapacitated') && <p>{l('当前失能，无法进行攻击、动作或反应。', 'Incapacitated: cannot attack, take actions or reactions.')}</p>}
    {conditions.has('charmed') && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={context.targetNotCharmer} disabled={disabled} onChange={(e) => onChange({ ...context, targetNotCharmer: e.target.checked })} /><span>{l('本次目标不是任何魅惑我的生物', 'This target is not any creature charming me')}</span></label>}
    {conditions.has('frightened') && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={context.fearSourceVisible} disabled={disabled} onChange={(e) => onChange({ ...context, fearSourceVisible: e.target.checked })} /><span>{l('恐惧来源在我的视线内（攻击劣势）', 'Fear source is in sight (attack disadvantage)')}</span></label>}
    {conditions.has('invisible') && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={context.ignoreInvisibility} disabled={disabled} onChange={(e) => onChange({ ...context, ignoreInvisibility: e.target.checked })} /><span>{l('本次隐形不提供攻击优势（例如受妖火影响）', 'No invisibility attack advantage for this roll (for example, Faerie Fire)')}</span></label>}
    {(applied.conditionDisadvantage || applied.invisibleAdvantage) && <p className="text-muted-foreground">{l('状态带来的优势／劣势已计入；优势与劣势相互抵消。', 'Condition advantage/disadvantage is included; advantage and disadvantage cancel.')}</p>}
  </div>;
}
