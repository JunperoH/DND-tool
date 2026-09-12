import { hasSpellRollProfile } from '../../../shared/spell-roll-rules';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ABILITIES, DAMAGE_TYPES, dicePresetSchema, readCombatState, type DicePart, type DicePreset } from '../../../shared/combat';
import { planWeaponRoll } from '../../../shared/weapon-combat';
import { damageLabels, makePart, partFormula, type CombatAction } from '../../lib/combat-presets';
import type { CharacterRecord } from '../../../shared/character-document';
import { CombatDialog } from './CombatDialog';
import { combatButton, combatInput, combatPrimary } from './styles';

export function PresetEditor({ initial, source, character, zh, busy, onSave, onDelete, onClose }: {
  initial: DicePreset; source?: CombatAction; character: CharacterRecord; zh: boolean; busy: boolean;
  onSave: (preset: DicePreset) => Promise<boolean>; onDelete?: () => Promise<boolean>; onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const l = (cn: string, en: string) => zh ? cn : en;
  const trackedSpell = !!source?.spell && hasSpellRollProfile(source.spell);
  const abilityNames = zh ? ['无', '力量', '敏捷', '体质', '智力', '感知', '魅力'] : ['None', 'Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
  const updatePart = (id: string, patch: Partial<DicePart>) => setDraft({ ...draft, parts: draft.parts.map((part) => part.id === id ? { ...part, ...patch } : part) });
  const number = (value: string) => value.trim() ? Number(value) : NaN;
  let sourceParts = source?.parts.filter((part) => !part.optional) ?? [];
  if (source?.weapon) {
    try {
      sourceParts = planWeaponRoll(character, readCombatState(character.combat_state_json), source.weapon, {
        ability: 'weapon-roll', weaponId: source.weapon.id, kind: 'damage', options: draft.weaponOptions ?? {}, enabledParts: draft.enabledParts,
      }).parts;
    } catch { /* Keep removed/changed sources editable without inventing a preview. */ }
  }
  return <CombatDialog title={l('编辑骰子预设', 'Edit dice preset')} closeLabel={l('关闭预设编辑', 'Close preset editor')} onClose={onClose}>
    <form className="space-y-5" onSubmit={(event) => {
      event.preventDefault(); const parsed = dicePresetSchema.safeParse(draft);
      if (!parsed.success || (draft.sourceType === 'custom' && !draft.attack && draft.parts.length === 0)) {
        setError(l('请填写名称和有效骰组：骰数 0–50，面数 2–100，加值须为整数。', 'Enter a name and valid dice groups: 0–50 dice, 2–100 sides, integer modifiers.')); return;
      }
      setError(''); void onSave(parsed.data).then((saved) => { if (saved) onClose(); else setError(l('未保存，请重试；若角色已在其他页面更新，请关闭并重新打开。', 'Not saved. Retry, or reopen if the character changed elsewhere.')); });
    }}>
      <label className="block space-y-2 text-sm font-semibold">{l('预设名称', 'Preset name')}<input autoFocus required maxLength={120} data-testid="preset-name" className={combatInput} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
      {source && <div className="space-y-2 rounded-md bg-[#f0ede7] p-3 text-sm">
        <p className="font-semibold">{l('来源', 'Source')} · {zh ? source.name : source.nameEn}</p>
        <p className="text-[#615c54]">{l('基础命中与伤害随角色属性和来源更新。下方添加额外骰组。', 'Base attack and damage follow the character and source. Add extra groups below.')}</p>
        {trackedSpell && <p>{l('修改只用于之后施放；已施放的记录保留当时公式，额外组在每次伤害时选择。治疗不随攻击暴击翻倍。', 'Changes apply to future casts. Existing casts keep their formulas; choose extra groups for each damage event. Healing is not doubled by an attack critical.')}</p>}
        <div data-testid="preset-source-preview">{sourceParts.map((part) => <p key={part.id}>{zh ? part.name : part.nameEn || part.name} · {partFormula(part, character)} · {damageLabels[part.damageType][zh ? 0 : 1]}</p>)}</div>
        {draft.weaponOptions && <p className="text-[#615c54]">{l('职业附伤沿用行动行的设置；命中条件和剩余资源在每次结算时检查。', 'Class damage uses the row’s settings; hit conditions and resources are checked on each resolution.')}</p>}
        {draft.weaponOptions?.stunning && <p>{l('包含震慑拳：命中后随伤害消耗 1 气；目标与豁免每击单独选择。', 'Includes Stunning Strike: spends 1 ki with damage on a hit; choose the target and save per strike.')}</p>}
        {source.parts.filter((part) => part.optional).map((part) => <label key={part.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.enabledParts.includes(part.id)} onChange={(e) => setDraft({ ...draft, enabledParts: e.target.checked ? [...draft.enabledParts, part.id] : draft.enabledParts.filter((id) => id !== part.id) })} />{l('默认勾选', 'Selected by default')} · {zh ? part.name : part.nameEn || part.name}</label>)}
      </div>}
      {draft.sourceType === 'custom' && <div className="space-y-3">
        <label className="block space-y-2 text-sm">{l('行动类型', 'Action type')}<select className={combatInput} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as DicePreset['category'] })}>{['action','bonus','reaction','other'].map((kind, i) => <option key={kind} value={kind}>{(zh ? ['动作','附赠动作','反应','其他'] : ['Action','Bonus action','Reaction','Other'])[i]}</option>)}</select></label>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.attack} onChange={(e) => setDraft({ ...draft, attack: e.target.checked })} />{l('包含命中检定', 'Include an attack roll')}</label>
        {draft.attack && <div className="grid grid-cols-2 gap-3">
          <label className="space-y-2 text-sm">{l('命中属性', 'Attack ability')}<select className={combatInput} value={draft.attackAbility} onChange={(e) => setDraft({ ...draft, attackAbility: e.target.value as DicePreset['attackAbility'] })}>{ABILITIES.map((a, i) => <option key={a} value={a}>{abilityNames[i]}</option>)}</select></label>
          <label className="space-y-2 text-sm">{l('额外命中加值', 'Extra attack bonus')}<input className={combatInput} required type="number" min={-1000} max={1000} value={Number.isNaN(draft.attackBonus) ? '' : draft.attackBonus} onChange={(e) => setDraft({ ...draft, attackBonus: number(e.target.value) })} /></label>
          <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.attackProficiency} onChange={(e) => setDraft({ ...draft, attackProficiency: e.target.checked })} />{l('加入熟练加值', 'Add proficiency bonus')}</label>
        </div>}
      </div>}
      <div className="flex items-center justify-between"><h3 className="font-semibold">{l('伤害骰组', 'Damage groups')}</h3><button type="button" className={combatButton} disabled={draft.parts.length >= 12} onClick={() => setDraft({ ...draft, parts: [...draft.parts, makePart({ name: l('伤害', 'Damage'), optional: Boolean(source) })] })}><Plus className="size-4" />{l('添加骰组', 'Add group')}</button></div>
      {draft.parts.map((part, index) => <fieldset key={part.id} className="space-y-3 rounded-lg border border-[#d6d0c7] bg-[#f8f6f1] p-4">
        <legend className="px-1 text-sm font-semibold">{l('骰组', 'Group')} {index + 1}</legend>
        <div className="flex items-center gap-2"><input aria-label={l('骰组名称', 'Group name')} required maxLength={120} className={combatInput} value={part.name} onChange={(e) => updatePart(part.id, { name: e.target.value, nameEn: undefined })} /><button type="button" aria-label={l('移除骰组', 'Remove group')} className={combatButton} onClick={() => setDraft({ ...draft, parts: draft.parts.filter((p) => p.id !== part.id) })}><Trash2 className="size-4" /></button></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="space-y-1 text-sm">{l('骰数', 'Dice')}<input required className={combatInput} type="number" min={0} max={50} value={Number.isNaN(part.count) ? '' : part.count} onChange={(e) => updatePart(part.id, { count: number(e.target.value) })} /></label>
          <label className="space-y-1 text-sm">{l('面数', 'Sides')}<select aria-label={l('面数', 'Sides')} className={combatInput} value={part.die} onChange={(e) => updatePart(part.id, { die: Number(e.target.value) })}>{[...new Set([4,6,8,10,12,20,100,part.die])].sort((a,b) => a-b).map((die) => <option value={die} key={die}>d{die}</option>)}</select></label>
          <label className="space-y-1 text-sm">{l('固定加值', 'Bonus')}<input required className={combatInput} type="number" min={-1000} max={1000} value={Number.isNaN(part.bonus) ? '' : part.bonus} onChange={(e) => updatePart(part.id, { bonus: number(e.target.value) })} /></label>
          <label className="space-y-1 text-sm">{l('属性加值', 'Ability')}<select className={combatInput} value={part.ability} onChange={(e) => updatePart(part.id, { ability: e.target.value as DicePart['ability'] })}>{ABILITIES.map((a,i) => <option key={a} value={a}>{abilityNames[i]}</option>)}</select></label>
        </div>
        <label className="block space-y-1 text-sm">{l('伤害类型', 'Damage type')}<select aria-label={l('伤害类型', 'Damage type')} className={combatInput} value={part.damageType} onChange={(e) => updatePart(part.id, { damageType: e.target.value as DicePart['damageType'] })}>{DAMAGE_TYPES.map((type) => <option key={type} value={type}>{damageLabels[type][zh ? 0 : 1]}</option>)}</select></label>
        <div className="flex flex-wrap gap-x-5 text-sm">
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={part.optional} onChange={(e) => updatePart(part.id, { optional: e.target.checked })} />{l('可选附加项', 'Optional effect')}</label>
          {part.optional && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={part.enabled} onChange={(e) => updatePart(part.id, { enabled: e.target.checked })} />{l('默认启用', 'Enabled by default')}</label>}
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!(trackedSpell && part.damageType === 'healing') && part.critical} disabled={trackedSpell && part.damageType === 'healing'} onChange={(e) => updatePart(part.id, { critical: e.target.checked })} />{l('暴击时增加骰子', 'Double dice on a critical')}</label>
        </div>
        <label className="block space-y-1 text-sm">{l('触发条件／次数说明', 'Trigger / frequency')}<input maxLength={300} className={combatInput} value={part.condition} onChange={(e) => updatePart(part.id, { condition: e.target.value, conditionEn: undefined })} placeholder={l('例如：每回合一次，命中后使用', 'e.g. once per turn, after a hit')} /></label>
      </fieldset>)}
      {error && <p role="alert" className="text-sm text-[#a81f2b]">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-[#d6d0c7] pt-4"><button disabled={busy} className={combatPrimary} type="submit" data-testid="save-dice-preset">{busy ? l('正在保存…', 'Saving…') : l('保存预设', 'Save preset')}</button><button type="button" className={combatButton} disabled={busy} onClick={onClose}>{l('取消', 'Cancel')}</button>
        {onDelete && <button type="button" className={`${combatButton} ml-auto text-[#a81f2b]`} disabled={busy} onClick={() => { if (!deleteConfirm) setDeleteConfirm(true); else void onDelete().then((saved) => { if (saved) onClose(); }); }}>{deleteConfirm ? l('确认删除预设', 'Confirm delete') : l('删除预设', 'Delete preset')}</button>}
      </div>
    </form>
  </CombatDialog>;
}
