import { cannotAct } from '../../../shared/conditions';
import { useRef, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel, isRaging, rageDamageBonus, wearsHeavyArmor } from '../../../shared/combat-character';
import type { ClassCombatCommand } from '../../../shared/class-combat';
import { combatButton, combatPrimary } from './styles';

export function BarbarianControls({ ability, character, zh, busy, onAction }: {
  ability: 'rage' | 'reckless-attack'; character: CharacterRecord; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const active = isRaging(character, combat);
  const [confirmed, setConfirmed] = useState(false);
  const [lastId, setLastId] = useState('');
  const [error, setError] = useState(false);
  const lock = useRef(false);
  const retry = useRef<ClassCombatCommand | null>(null);
  const resources = JSON.parse(character.feature_resources_json || '{}') as Record<string, { used: number; max: number }>;
  const rage = classLevel(character, 'barbarian') >= 20 ? undefined : resources['rule:barbarian:rage'];
  const disabled = busy || cannotAct(character, combat) || !character.revision || (character.current_hp ?? 0) <= 0 || !combat.classState.ownTurn
    || (ability === 'rage' ? !active && classLevel(character, 'barbarian') < 20 && (!rage || rage.used >= rage.max)
      : !confirmed || combat.classState.attackedThisTurn || combat.classState.effects.reckless);
  const event = combat.classState.events.find((entry) => entry.id === lastId);
  async function apply() {
    if (disabled || lock.current) return;
    lock.current = true;
    setError(false);
    retry.current ??= { type: 'resolveClassAction', expectedRevision: character.revision!, requestId: crypto.randomUUID(),
      selection: ability === 'rage' ? { ability, end: active } : { ability, firstAttack: true } };
    try {
      if (await onAction(retry.current)) { setLastId(retry.current.requestId); retry.current = null; }
      else setError(true);
    } finally { lock.current = false; }
  }
  return <div className="space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    {ability === 'rage' ? <>
      <p className="text-muted-foreground">{rage ? l(`剩余 ${Math.max(0, rage.max - rage.used)}/${rage.max} 次`, `${Math.max(0, rage.max - rage.used)}/${rage.max} uses remaining`) : l('不限次数', 'Unlimited uses')}{active ? combat.turnMode === 'manual' ? l(' · 狂暴中，按桌上进度结束', ' · Raging; end at the table’s timing') : l(` · 狂暴中，剩余 ${combat.classState.effects.rage!.roundsLeft} 轮`, ` · Raging, ${combat.classState.effects.rage!.roundsLeft} rounds left`) : ''}</p>
      <p className="text-muted-foreground">{l('力量近战附伤、力量检定／豁免优势、钝击／穿刺／挥砍抗性；期间不能施法或专注。', 'STR melee damage, advantage on STR checks/saves, and physical resistance; cannot cast or concentrate.')}</p>
      {wearsHeavyArmor(character) && <p>{l('身穿重甲：狂暴不会提供力量优势、附伤和物理抗性。', 'Heavy armor suppresses Rage’s Strength advantage, bonus damage and physical resistance.')}</p>}
    </> : <><p className="text-muted-foreground">{l('本回合力量近战武器攻击获得优势；直到你的下一回合，攻击你具有优势。', 'STR melee weapon attacks gain advantage this turn; attacks against you have advantage until your next turn.')}</p>
      <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{l('现在决定本回合的第一次攻击是否鲁莽', 'Decide before the first attack of this turn')}</span></label></>}
    {!combat.classState.ownTurn && <p>{l('轮到自己时，先点击“我的回合开始”。', 'Start your own turn before using this ability.')}</p>}
    <button className={active && ability === 'rage' ? combatButton : combatPrimary} data-testid="resolve-class-action" disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void apply(); }}>{ability === 'rage' ? active ? l('结束狂暴', 'End Rage') : l('进入狂暴', 'Enter Rage') : l('鲁莽攻击', 'Attack recklessly')}</button>
    {event && <p role="status" className="text-success">{zh ? event.summary : event.summaryEn}</p>}
    {error && <p role="alert" className="text-primary">{l('结算未完成，请重试；角色已变化时请刷新。', 'Not resolved. Retry, or refresh if the character changed.')}</p>}
  </div>;
}

export function CombatEffectsPanel({ character, zh }: { character: CharacterRecord; zh: boolean }) {
  const combat = readCombatState(character.combat_state_json);
  const l = (cn: string, en: string) => zh ? cn : en;
  const rage = isRaging(character, combat);
  const reckless = combat.classState.effects.reckless;
  if (!rage && !reckless) return null;
  return <section className="space-y-2 rounded-lg border border-success-edge bg-success-surface p-4 text-sm" data-testid="combat-effects">
    <h3 className="font-bold">{l('当前效果', 'Active effects')}</h3>
    {rage && <p>{combat.turnMode === 'manual' ? l(`狂暴：力量近战附伤 +${rageDamageBonus(character, combat)}；持续至桌上裁定结束。`, `Rage: +${rageDamageBonus(character, combat)} STR melee damage; end at the table’s timing.`) : l(`狂暴：力量近战附伤 +${rageDamageBonus(character, combat)}；剩余 ${combat.classState.effects.rage!.roundsLeft} 轮。`, `Rage: +${rageDamageBonus(character, combat)} STR melee damage; ${combat.classState.effects.rage!.roundsLeft} rounds left.`)} {wearsHeavyArmor(character) ? l('重甲抑制增益。', 'Heavy armor suppresses benefits.') : l('力量检定／豁免优势，钝击／穿刺／挥砍抗性。', 'Advantage on STR checks/saves; bludgeoning, piercing and slashing resistance.')}</p>}
    {reckless && <p>{l('鲁莽攻击：敌人攻击你有优势，直到你的下一回合。', 'Reckless Attack: attacks against you have advantage until your next turn.')}</p>}
    {rage && <p>{l('不能施法或专注。', 'Cannot cast or concentrate.')}</p>}
  </section>;
}
