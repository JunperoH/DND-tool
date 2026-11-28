import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { CONDITIONS, conditionLabels, type Condition, type SelfEffect } from '../../../shared/effect-state';
import { activeConditions, effectiveSelfEffects, permanentImmunities } from '../../../shared/conditions';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

export function SelfEffectsPanel({ character, zh, busy, onAction }: {
  character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const conditions = activeConditions(character, combat);
  const effective = effectiveSelfEffects(character, combat);
  const immune = permanentImmunities(character);
  const resolution = useCombatResolution(character, busy, onAction);
  const [condition, setCondition] = useState<Condition | ''>('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [kind, setKind] = useState<SelfEffect['kind']>('other');
  const [alcoholIntoxication,setAlcoholIntoxication]=useState(false);
  const alcohol=combat.classState.sorcerer.surge?.alcohol;
  const [fromSpell, setFromSpell] = useState(false);
  const [selected, setSelected] = useState<Condition[]>([]);
  const [boundary, setBoundary] = useState<'manual' | 'start-own-turn' | 'end-own-turn'>('manual');
  const [rounds, setRounds] = useState('1');
  const valid = name.trim() && (kind !== 'other' || selected.length || alcoholIntoxication) && (boundary === 'manual' || (Number.isInteger(Number(rounds)) && Number(rounds) >= 1 && Number(rounds) <= 600));
  const cannotAdd = busy || combat.selfEffects.length >= 40;
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);

  async function recordCondition() {
    if (!condition || cannotAdd) return;
    const [name, nameEn] = conditionLabels[condition];
    const saved = await resolution.run({
      ability: 'apply-self-effect',
      kind: 'other',
      name,
      nameEn,
      conditions: [condition],
    });
    if (saved) setCondition('');
  }

  return <section id="combat-self-effects" className="scroll-mt-36 space-y-3 rounded-lg border border-border bg-card p-4 text-sm" data-testid="self-effects">
    <h3 className="font-bold">{l('自身状态与效果', 'Your conditions & effects')}</h3>
    <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(event) => { event.preventDefault(); void recordCondition(); }}>
      <select className={combatInput} aria-label={l('添加状态', 'Add condition')} value={condition} disabled={cannotAdd} onChange={(event) => setCondition(event.target.value as Condition | '')}>
        <option value="">{l('选择状态', 'Choose a condition')}</option>
        {CONDITIONS.map((value) => <option key={value} value={value}>{conditionLabels[value][zh ? 0 : 1]}</option>)}
      </select>
      <button type="submit" className={combatPrimary} disabled={cannotAdd || !condition}>{l('记录', 'Record')}</button>
    </form>
    {alcohol&&alcohol.seconds>0&&<div data-testid="surge-alcohol"><p>{l(`免于饮酒醉酒 · 5d6=${alcohol.rolls.join('+')}天 · 剩余${alcohol.seconds}秒`,`Immune to intoxication by alcohol · 5d6=${alcohol.rolls.join('+')} days · ${alcohol.seconds}s remaining`)}</p><button data-testid="surge-alcohol-time" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:86400,elapsedInGame:true})}>{l('游戏时间经过1天','Advance game time 1 day')}</button></div>}
    {conditions.size > 0 && <div className="flex flex-wrap gap-1">{[...conditions].map((condition) => <span key={condition} className="rounded bg-raised px-2 py-1">{conditionLabels[condition][zh ? 0 : 1]}</span>)}</div>}
    {(immune.poison || immune.disease) && <p className="text-success">{immune.poison ? l('百病不侵：疾病、毒素与中毒免疫。', 'Purity of Body: immune to disease, poison damage and being poisoned.') : l('神圣康健：疾病免疫。', 'Divine Health: immune to disease.')}</p>}
    {conditions.has('incapacitated') && <p>{l('失能：不能使用动作、附赠动作或反应；专注与闪避已结束。', 'Incapacitated: no actions, bonus actions or reactions; concentration and Dodge ended.')}</p>}
    {conditions.has('charmed') && <p>{l('不能攻击魅惑来源，或以有害能力／魔法影响它。', 'Cannot attack the charmer or target it with harmful abilities or magic.')}</p>}
    {conditions.has('frightened') && <p>{l('恐惧源在视线内时，攻击与属性检定具有劣势；不能主动靠近恐惧源。', 'While the fear source is in sight, attacks and ability checks have disadvantage; cannot willingly move closer to it.')}</p>}
    {conditions.has('poisoned') && <p>{l('中毒：攻击与属性检定具有劣势，不直接影响豁免。', 'Poisoned: disadvantage on attacks and ability checks, not saving throws.')}</p>}
    {(conditions.has('grappled') || conditions.has('restrained')) && <p>{l('速度为 0，不能获得速度加值；闪避失效。', 'Speed is 0, with no speed bonuses; Dodge is lost.')}</p>}
    {conditions.has('petrified') && <p>{l('石化：所有伤害抗性，力量／敏捷豁免自动失败；已有疾病／毒素暂停而非消除。', 'Petrified: resistance to all damage, automatic STR/DEX save failure; existing disease/poison is suspended, not cured.')}</p>}
    {conditions.has('unconscious') && <p>{l('昏迷会倒地并松开持有物品；请在装备中处理掉落。恢复意识后仍需起身。', 'Unconscious creatures fall prone and drop held items; update equipment for drops. Standing up is separate after waking.')}</p>}
    {combat.selfEffects.map((effect) => {
      const applied = effective.find((entry) => entry.id === effect.id);
      const suppressed = !applied || (effect.conditions.length > 0 && !applied.conditions.length);
      return <div key={effect.id} className="space-y-1 border-t border-border pt-2" data-testid="self-effect">
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><strong className="break-words">{zh ? effect.name : effect.nameEn || effect.name}</strong><p className="text-muted-foreground">{suppressed ? l('因免疫／石化暂不生效', 'Suppressed by immunity/petrification') : effect.conditions.map((condition) => conditionLabels[condition][zh ? 0 : 1]).join(' · ') || l('已记录来源效果', 'Source effect recorded')}</p></div><button className={combatButton} disabled={busy} aria-label={l(`结束 ${effect.name}`, `End ${effect.nameEn || effect.name}`)} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'end-self-effect', effectId: effect.id }); }}>{l('结束', 'End')}</button></div>
        <p className="text-muted-foreground">{effect.expiry ? l(`在自己第 ${effect.expiry.remaining} 次回合${effect.expiry.boundary === 'start-own-turn' ? '开始' : '结束'}时到期`, `Expires after ${effect.expiry.remaining} of your turn ${effect.expiry.boundary === 'start-own-turn' ? 'starts' : 'ends'}`) : l('手动结束；休息不会自动清除', 'Ends manually; resting does not automatically remove it')}</p>
      </div>;
    })}
    {!combat.selfEffects.length && <p className="text-muted-foreground">{l('暂无手动记录的自身效果。', 'No manually recorded self effects.')}</p>}
    <button type="button" className={combatButton} aria-expanded={adding} disabled={busy} onClick={() => setAdding(!adding)}>{adding ? l('收起详细记录', 'Close effect details') : l('记录详细效果', 'Record detailed effect')}</button>
    {adding && <div className="space-y-2 border-t border-border pt-3" data-testid="self-effect-editor">
      <label className="block space-y-1"><span>{l('效果／来源名称', 'Effect / source name')}</span><input className={combatInput} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block space-y-1"><span>{l('英文名称（可选）', 'English name (optional)')}</span><input className={combatInput} value={nameEn} maxLength={100} onChange={(e) => setNameEn(e.target.value)} /></label>
      <select className={combatInput} aria-label={l('效果类型', 'Effect type')} value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setFromSpell(false); }}><option value="other">{l('其他效果／状态', 'Other effect / condition')}</option><option value="spell">{l('正在生效的法术', 'Ongoing spell')}</option><option value="disease">{l('一种疾病', 'One disease')}</option><option value="poison">{l('一种毒素', 'One poison')}</option></select>
      {(kind === 'disease' || kind === 'poison') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fromSpell} onChange={(e) => setFromSpell(e.target.checked)} /><span>{l('此效果属于仍在生效的法术', 'This effect is part of an ongoing spell')}</span></label>}
      <label className="flex min-h-11 items-center gap-2"><input data-testid="effect-alcohol" type="checkbox" checked={alcoholIntoxication} onChange={e=>setAlcoholIntoxication(e.target.checked)}/>{l('此条仅记录饮酒醉酒造成的效果','This entry only describes effects of intoxication by alcohol')}</label>
      <fieldset><legend className="mb-1">{l('造成的状态（可多选）', 'Conditions caused (select all that apply)')}</legend><div className="grid grid-cols-2 gap-x-2">{CONDITIONS.map((condition) => <label key={condition} className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={selected.includes(condition)} onChange={(e) => setSelected(e.target.checked ? [...selected, condition] : selected.filter((value) => value !== condition))} /><span>{conditionLabels[condition][zh ? 0 : 1]}</span></label>)}</div></fieldset>
      <select className={combatInput} aria-label={l('效果持续方式', 'Effect duration')} value={boundary} onChange={(e) => setBoundary(e.target.value as typeof boundary)}><option value="manual">{l('手动结束', 'End manually')}</option><option value="start-own-turn">{l('自己回合开始时计数', 'Count my turn starts')}</option><option value="end-own-turn">{l('自己回合结束时计数', 'Count my turn ends')}</option></select>
      {boundary !== 'manual' && <label className="block space-y-1"><span>{l('剩余自身回合次数（1–600）', 'Remaining own turn boundaries (1–600)')}</span><input className={combatInput} type="number" min={1} max={600} value={rounds} onChange={(e) => setRounds(e.target.value)} /></label>}
      <p className="text-muted-foreground">{l('一条记录代表一个可单独结束的来源效果；豁免与持续时间由桌上判定后录入。', 'Record each independently ending source separately, after resolving its save and duration at the table.')}</p>
      <button className={combatPrimary} disabled={cannotAdd || !valid} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'apply-self-effect', name, nameEn, kind, fromSpell, alcoholIntoxication:alcoholIntoxication?true:undefined, conditions: selected, expiry: boundary === 'manual' ? null : { boundary, remaining: Number(rounds) } }).then((saved) => { if (saved) { setAdding(false); setAlcoholIntoxication(false); setName(''); setNameEn(''); setSelected([]); } }); }}>{l('记录到自身', 'Apply to self')}</button>
    </div>}
    {event && <p role="status" className="text-success">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('未更新，请检查效果或刷新后重试。', 'Not updated; check the effect or refresh and retry.')}</p>}
  </section>;
}
