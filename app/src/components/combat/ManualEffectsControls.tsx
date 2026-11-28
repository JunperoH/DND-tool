import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { useCombatResolution } from './useCombatResolution';
import { combatButton } from './styles';

export function ManualEffectsControls({ character, zh, busy, onAction }: {
  character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const combat = readCombatState(character.combat_state_json);
  const { effects, monk } = combat.classState;
  const resolution = useCombatResolution(character, busy, onAction);
  if (combat.turnMode !== 'manual') return null;
  const l = (cn: string, en: string) => zh ? cn : en;
  const end = (effect: 'new-turn' | 'reckless-offense' | 'reckless' | 'dodge' | 'step' | 'empty-body' | 'stun', text: string, effectId?: string) =>
    <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'manual-effect', effect, effectId })}>{text}</button>;
  if (!combat.classState.attackedThisTurn && !effects.reckless && !monk.dodge && !monk.step && !monk.emptyBodyRounds && !monk.stuns.length) return null;
  return <section className="space-y-3 rounded-lg border p-4 text-sm" data-testid="manual-effects-controls">
    <h3 className="font-bold">{l('手动效果管理', 'Manual effect controls')}</h3>
    <p>{l('按桌上进度结束效果；普通操作不会推进持续时间。', 'End effects when the table says so; ordinary actions do not advance durations.')}</p>
    {effects.reckless && <div className="space-y-2"><p>{effects.recklessAttackEnded ? l('鲁莽：自己的攻击优势已结束；敌人攻击你仍有优势。', 'Reckless: your advantage ended; attackers still have advantage.') : l('鲁莽：本回合力量近战攻击有优势；敌人攻击你也有优势。', 'Reckless: advantage on STR melee attacks this turn; attackers also have advantage.')}</p><div className="flex flex-wrap gap-2">
      {!effects.recklessAttackEnded && end('reckless-offense', l('本回合结束：停止攻击优势', 'End this turn’s attack advantage'))}
      {end('reckless', l('按 DM 裁定结束全部鲁莽效果', 'End all Reckless effects by DM ruling'))}
    </div></div>}
    <div className="flex flex-wrap gap-2">
      {monk.dodge && end('dodge', l('结束闪避', 'End Dodge'))}
      {monk.step && end('step', l('结束飞檐走壁效果', 'End Step of the Wind'))}
      {!!monk.emptyBodyRounds && end('empty-body', l('结束空灵体', 'End Empty Body'))}
      {monk.stuns.map(stun => <span key={stun.id}>{end('stun', l(`结束 ${stun.target} 的震慑记录`, `End stun record: ${stun.target}`), stun.id)}</span>)}
    </div>
    {(combat.classState.attackedThisTurn || effects.reckless || monk.dodge || monk.step) && <div className="space-y-1 border-t pt-3">
      {end('new-turn', l('确认新回合：结束鲁莽与闪避，准备首次攻击', 'Confirm new turn: end Reckless/Dodge, ready first attack'))}
      <p className="text-xs">{l('同时结束飞檐走壁；不会恢复资源、推进其他计时或丢弃未完成攻击。', 'Also ends Step of the Wind; resources, other timers and unfinished attacks are preserved.')}</p>
    </div>}
    {resolution.error && <p role="alert">{l('更新未完成，请刷新角色后重试。', 'Update failed; refresh the character and retry.')}</p>}
  </section>;
}
