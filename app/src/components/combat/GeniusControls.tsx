import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { CHECK_ABILITIES, CHECK_SKILLS } from '../../../shared/ability-check-state';
import { checkLabels, checkSkillInfo } from '../../../shared/ability-checks';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { geniusIssue, geniusLimit, geniusSelectionSchema } from '../../../shared/artificer-genius';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';
import { RollResult } from './RollResult';

export function GeniusControls({ character, zh, busy, onAction }: { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json);
  const [subject, setSubject] = useState('self'), [kind, setKind] = useState('check');
  const [attribute, setAttribute] = useState('int'), [skill, setSkill] = useState('');
  const [mode, setMode] = useState('normal'), [target, setTarget] = useState(''), [distance, setDistance] = useState('30');
  const [modifier, setModifier] = useState('0'), [dc, setDc] = useState(''), [context, setContext] = useState('');
  const [visible, setVisible] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [manual, setManual] = useState(false), [raw, setRaw] = useState('');
  const [fear, setFear] = useState(false), [sight, setSight] = useState(false), [hearing, setHearing] = useState(false);
  const resolution = useCombatResolution(character, busy, onAction);
  const common = { dc: dc.trim() ? Number(dc) : undefined, context, rolls: manual ? raw.trim().split(/[\s,，]+/).map(Number) : undefined };
  const roll = subject === 'other' ? { ...common, ability: 'external-check-or-save', kind, target, distance: distance.trim() ? Number(distance) : NaN, visible, modifier: modifier.trim() ? Number(modifier) : NaN, mode, canRoll: confirmed }
    : kind === 'check' ? { ...common, ability: 'roll-ability-check', attribute, skill: skill || undefined, mode, fearSourceVisible: fear, sightOnly: sight, hearingOnly: hearing }
      : { ...common, ability: 'roll-saving-throw', save: attribute, saveMode: mode, visibleEffect: visible };
  const selection = geniusSelectionSchema.safeParse({ ability: 'flash-of-genius', whenRolling: confirmed, roll });
  const bonus = combatAbilityModifier(character, 'int'), remaining = Math.max(0, geniusLimit(character) - combat.classState.artificer.geniusUsed);
  const result = combat.history.find(record => record.genius);
  return <section data-testid="genius-controls" className="min-w-0 space-y-2 rounded border border-border p-3 text-sm">
    <p>{l('灵光一闪', 'Flash of Genius')} · {bonus >= 0 ? '+' : ''}{bonus} · {l('剩余', 'Remaining')} {remaining}/{geniusLimit(character)} · {l('长休恢复', 'Long rest recharge')}</p>
    <p>{l('在本次掷骰时使用，消耗反应与一次使用次数。其他生物的修正值及优势／劣势由其控制者提供。', 'Use while making this roll; spend your reaction and one use. For another creature, its controller supplies its modifier and advantage/disadvantage.')}</p>
    <div className="grid min-w-0 grid-cols-2 gap-2">
      <label>{l('目标', 'Subject')}<select data-testid="genius-subject" className={combatInput} value={subject} disabled={busy} onChange={e => { setSubject(e.target.value); setConfirmed(false); setVisible(false); }}><option value="self">{l('自身', 'Self')}</option><option value="other">{l('其他生物', 'Other creature')}</option></select></label>
      <label>{l('检定类型', 'Roll type')}<select data-testid="genius-kind" className={combatInput} value={kind} disabled={busy} onChange={e => { setKind(e.target.value); setConfirmed(false); }}><option value="check">{l('属性检定', 'Ability check')}</option><option value="save">{l('豁免', 'Saving throw')}</option></select></label>
    </div>
    {subject === 'self' ? <>
      <label className="block">{l('属性', 'Ability')}<select data-testid="genius-attribute" className={combatInput} value={attribute} onChange={e => { setAttribute(e.target.value); setSkill(''); }} disabled={busy}>{CHECK_ABILITIES.map(id => <option key={id} value={id}>{checkLabels[id][zh ? 0 : 1]}</option>)}</select></label>
      {kind === 'check' && <><label className="block">{l('技能（可选）', 'Skill (optional)')}<select data-testid="genius-skill" className={combatInput} value={skill} disabled={busy} onChange={e => setSkill(e.target.value)}><option value="">{l('纯属性检定', 'Ability only')}</option>{CHECK_SKILLS.map(id => <option key={id} value={id}>{checkSkillInfo[id][zh ? 1 : 2]}</option>)}</select></label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fear} onChange={e => setFear(e.target.checked)} disabled={busy}/>{l('恐惧来源可见', 'Fear source visible')}</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={sight} onChange={e => setSight(e.target.checked)} disabled={busy}/>{l('只依赖视觉', 'Requires sight only')}</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={hearing} onChange={e => setHearing(e.target.checked)} disabled={busy}/>{l('只依赖听觉', 'Requires hearing only')}</label></>}
      {kind === 'save' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} disabled={busy}/>{l('可见的豁免来源', 'Saving throw effect is visible')}</label>}
    </> : <>
      <label className="block">{l('目标名称', 'Target name')}<input data-testid="genius-target" className={combatInput} value={target} maxLength={100} disabled={busy} onChange={e => setTarget(e.target.value)}/></label>
      <label className="block">{l('距离（尺，最多 30）', 'Distance (feet, maximum 30)')}<input data-testid="genius-distance" type="number" min="0" max="30" className={combatInput} value={distance} disabled={busy} onChange={e => setDistance(e.target.value)}/></label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="genius-visible" type="checkbox" checked={visible} disabled={busy} onChange={e => setVisible(e.target.checked)}/>{l('我能看见该生物', 'I can see this creature')}</label>
      <label className="block">{l('目标原有总修正（不含灵光一闪）', 'Target modifier before Flash of Genius')}<input data-testid="genius-modifier" className={combatInput} type="number" value={modifier} disabled={busy} onChange={e => setModifier(e.target.value)}/></label>
    </>}
    <label className="block">{l('检定说明', 'Roll context')}<input data-testid="genius-context" className={combatInput} value={context} maxLength={200} disabled={busy} onChange={e => setContext(e.target.value)}/></label>
    <label className="block">{l('其他优势／劣势', 'Other advantage/disadvantage')}<select data-testid="genius-mode" className={combatInput} value={mode} disabled={busy} onChange={e => setMode(e.target.value)}>{(['normal', 'advantage', 'disadvantage'] as const).map((id, i) => <option key={id} value={id}>{zh ? ['无', '优势', '劣势'][i] : id}</option>)}</select></label>
    <label className="block">DC {l('（可选）', '(optional)')}<input data-testid="genius-dc" className={combatInput} value={dc} type="number" min="1" max="1000" disabled={busy} onChange={e => setDc(e.target.value)}/></label>
    <label className="flex min-h-11 items-center gap-2"><input data-testid="genius-manual" type="checkbox" checked={manual} disabled={busy} onChange={e => setManual(e.target.checked)}/>{l('录入实体骰', 'Enter physical dice')}</label>
    {manual && <label className="block">{l('原始 d20（优势／劣势输入两颗）', 'Raw d20 (two for advantage/disadvantage)')}<input data-testid="genius-dice" className={combatInput} value={raw} disabled={busy} onChange={e => setRaw(e.target.value)}/></label>}
    <label className="flex min-h-11 items-center gap-2"><input data-testid="genius-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>{l('目标正在进行可掷骰的检定或豁免，本次使用灵光一闪', 'The target is making a rollable check or save; use Flash of Genius now')}</label>
    <button data-testid="genius-roll" className={combatPrimary} disabled={busy || !selection.success || !!geniusIssue(character, combat)} onClick={e => { if (e.detail < 2 && selection.success) void resolution.run(selection.data); }}>{l('使用反应并结算', 'Use reaction and resolve')}</button>
    {!!geniusIssue(character, combat) && <p>{l('当前不可使用：请检查职业资格、意识、反应或剩余次数。', 'Unavailable: check feature eligibility, consciousness, reaction or remaining uses.')}</p>}
    {resolution.error && <p role="alert">{l('未提交。请检查骰数、目标、感官条件和当前资源。', 'Not submitted. Check dice count, target, senses and current resources.')}</p>}
    {result && <div data-testid="genius-result"><p>{result.genius!.target} · {result.genius!.dc ? `DC ${result.genius!.dc} · ` : ''}{zh ? { pending: '待裁定', passed: '成功', failed: '失败' }[result.genius!.outcome] : result.genius!.outcome}</p><RollResult record={result} zh={zh}/></div>}
  </section>;
}
