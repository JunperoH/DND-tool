import {availableMetamagicPoints,metamagicPointPools} from '../../../shared/metamagic-points';
import { SpellTwinControls } from './SpellTwinControls';
import { ArtificerCastReceipt } from './ArtificerFocusControls';
import { twinChoice, type TwinDraft } from '../../../shared/spell-twin-choice';
import { twinEligibility } from '../../../shared/spell-twin-choice';
import { TRANSMUTABLE_TYPES, type SpellDamageConversion } from '../../../shared/spell-transmutation-state';
import { transmutableDamageTypes } from '../../../shared/spell-transmutation';
import { damageLabels } from '../../../shared/combat-rolls';
import { knowsEmpoweredSpell, knowsSeekingSpell } from '../../../shared/spell-metamagic';
import { SpellTargetControls } from './SpellTargetControls';
import type { SpellTargetsChoice } from '../../../shared/spell-save-state';
import { isSaveMetamagic } from '../../../shared/spell-save-rules';
import type { CharacterRecord } from '../../../shared/character-document';
import { readCombatState } from '../../../shared/combat';
import type { CastMetamagic, ExtendedSpellMode, SpellCastRecord } from '../../../shared/spell-cast-state';
import { castMetamagicProfiles, knownCastMetamagic, metamagicErrors, hasExtendedDurationChoice, prepareCastMetamagic } from '../../../shared/spell-metamagic';
import { spellPoolName } from '../../../shared/spell-slots';
import { localizeSpellCastingTime, localizeSpellComponents, localizeSpellDuration, localizeSpellRange } from '../../lib/spell-presentation';
import { combatInput } from './styles';

export function CastingClassControl({ sources, value, onChange, zh, busy }: { sources: string[]; value?: string; onChange: (value: string) => void; zh: boolean; busy: boolean }) {
  const names: Record<string, string> = { bard: '吟游诗人', wizard: '法师', cleric: '牧师', druid: '德鲁伊', paladin: '圣武士', ranger: '游侠', sorcerer: '术士', warlock: '邪术师', artificer: '奇械师', fighter: '战士', rogue: '游荡者' };
  const label = zh ? '本次施法职业' : 'Casting class for this spell';
  return <label className="block space-y-1 text-sm"><span>{label}</span><select aria-label={label} className={combatInput} value={value ?? ''} disabled={busy} onChange={(e) => onChange(e.target.value)}><option value="">{zh ? '选择法术所属职业' : 'Choose the spell’s class'}</option>{sources.map((id) => <option key={id} value={id}>{zh ? names[id] ?? id : id}</option>)}</select></label>;
}
function Properties({ value, zh, metamagic }: { value: SpellCastRecord['effective']; zh: boolean; metamagic: CastMetamagic }) {
  const locale = zh ? 'zh' : 'en';
  return <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm [overflow-wrap:anywhere]">
    {(metamagic === 'quickened' || (metamagic === 'distant' && /^1 reaction/i.test(value.castingTime))) && <><dt>{zh ? '施法时间' : 'Casting time'}</dt><dd>{localizeSpellCastingTime(value.castingTime, locale)}</dd></>}
    {metamagic === 'distant' && <><dt>{zh ? '射程' : 'Range'}</dt><dd>{localizeSpellRange(value.range, locale)}</dd></>}
    {metamagic === 'extended' && <><dt>{zh ? '持续时间' : 'Duration'}</dt><dd>{localizeSpellDuration(value.duration, locale)}</dd></>}
    {metamagic === 'subtle' && <><dt>{zh ? '成分' : 'Components'}</dt><dd>{localizeSpellComponents(value.components, locale) || (zh ? '无' : 'None')}</dd></>}
  </dl>;
}
type Props = { castLevel: number; twin: TwinDraft; onTwinChange: (value: TwinDraft) => void; damageConversion: Partial<SpellDamageConversion>; onDamageConversionChange: (value: Partial<SpellDamageConversion>) => void; character: CharacterRecord; spell: CharacterRecord['spells'][number]; zh: boolean; busy: boolean; value?: CastMetamagic; onChange: (value?: CastMetamagic) => void; extendedMode?: ExtendedSpellMode; onExtendedModeChange: (value?: ExtendedSpellMode) => void; targets: SpellTargetsChoice; onTargetsChange: (value: SpellTargetsChoice) => void };
export function MetamagicControls({ castLevel, twin, onTwinChange, character, spell, zh, busy, value, onChange, extendedMode, onExtendedModeChange, targets, onTargetsChange, damageConversion, onDamageConversionChange }: Props) {
  const options = knownCastMetamagic(character).filter(option => !['symbol', 'glyph-of-warding'].includes(spell.spell_id) || !isSaveMetamagic(option)), l = (cn: string, en: string) => zh ? cn : en;
  if (!options.length && !value) return null;
  const preview = prepareCastMetamagic(character, spell, value, { castLevel, twin: value === 'twinned' ? twinChoice(twin) : undefined, extendedMode: value === 'extended' ? extendedMode : undefined, targets: isSaveMetamagic(value) ? targets : undefined, damageConversion: value === 'transmuted' ? damageConversion : undefined }), remaining = availableMetamagicPoints(character);
  const types = transmutableDamageTypes(spell), from = damageConversion.from ?? (types.length === 1 ? types[0] : undefined);
  return <div data-testid="cast-metamagic-controls" className="space-y-2 text-sm">
    <label className="block space-y-1"><span>{l('本次超魔', 'Metamagic for this cast')}</span><select data-testid="cast-metamagic" aria-label={l('本次超魔', 'Metamagic for this cast')} className={combatInput} disabled={busy} value={value ?? ''} onChange={(e) => onChange(e.target.value ? e.target.value as CastMetamagic : undefined)}>
      <option value="">{l('不使用超魔', 'No Metamagic')}</option>
      {value && !options.includes(value) && <option value={value} disabled>{l('所选超魔已不可用', 'Selected Metamagic is no longer available')}</option>}
      {options.map((option) => <option key={option} value={option}>{zh ? castMetamagicProfiles[option].name : castMetamagicProfiles[option].nameEn} · {option === 'twinned' ? Math.max(1, castLevel) : castMetamagicProfiles[option].cost} {l('术法点', 'sorcery points')}</option>)}
    </select></label>
    {value === 'twinned' && !twinEligibility(spell, castLevel, character.level) && <SpellTwinControls spell={spell} character={character} value={twin} onChange={onTwinChange} zh={zh} busy={busy} />}
    {value === 'transmuted' && types.length > 0 && <div className="grid gap-2 sm:grid-cols-2" data-testid="transmuted-types">
      <label className="block space-y-1"><span>{l('被替换的伤害类型', 'Damage type to replace')}</span><select aria-label={l('被替换的伤害类型', 'Damage type to replace')} className={combatInput} value={from ?? ''} disabled={busy} onChange={(e) => { const from = types.find((type) => type === e.target.value); onDamageConversionChange({ from, to: from === damageConversion.to ? undefined : damageConversion.to }); }}><option value="">{l('选择原类型', 'Choose original type')}</option>{types.map((type) => <option key={type} value={type}>{damageLabels[type][zh ? 0 : 1]}</option>)}</select></label>
      <label className="block space-y-1"><span>{l('转换后的伤害类型', 'Replacement damage type')}</span><select aria-label={l('转换后的伤害类型', 'Replacement damage type')} className={combatInput} value={damageConversion.to ?? ''} disabled={busy} onChange={(e) => onDamageConversionChange({ from, to: TRANSMUTABLE_TYPES.find((type) => type === e.target.value) })}><option value="">{l('选择另一种类型', 'Choose a different type')}</option>{TRANSMUTABLE_TYPES.filter((type) => type !== from).map((type) => <option key={type} value={type}>{damageLabels[type][zh ? 0 : 1]}</option>)}</select></label>
      <p className="sm:col-span-2">{l('本次该类型伤害会被替换，其他类型及法术效果依照原规则。', 'This damage type is replaced for the cast. Other damage types and spell effects follow their original rules.')}</p>
    </div>}
    {value && isSaveMetamagic(value) && <SpellTargetControls character={character} spell={spell} metamagic={value} value={targets} onChange={onTargetsChange} busy={busy} zh={zh} />}
    {value === 'extended' && hasExtendedDurationChoice(spell) && <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" data-testid="extended-lasting-effect" className="size-4 shrink-0" checked={extendedMode === 'lasting'} disabled={busy} onChange={(e) => onExtendedModeChange(e.target.checked ? 'lasting' : undefined)} />
      <span>{l('本次选择持续一小时的效果', 'Use a one-hour lasting effect for this cast')}</span>
    </label>}
    {value && <>
      {metamagicPointPools(character).adept>0&&<p data-testid="metamagic-adept-pool">{l(`其中${metamagicPointPools(character).adept}点来自超魔专长，仅可用于超魔；优先使用这些点数。`,`${metamagicPointPools(character).adept} points are from Metamagic Adept, for Metamagic only; these are spent first.`)}</p>}
      <p data-testid="metamagic-cost">{l(`随本次施法消耗 ${preview.cost} 术法点；当前剩余 ${remaining} 点。`, `Spend ${preview.cost} sorcery points with this cast; ${remaining} points remain.`)}</p>
      {preview.error ? <p role="status">{metamagicErrors[preview.error][zh ? 0 : 1]}</p> : <div data-testid="metamagic-preview"><Properties zh={zh} metamagic={value} value={{ castingTime: preview.spell.casting_time ?? '', range: preview.spell.range ?? '', duration: preview.spell.duration ?? '', components: preview.spell.components ?? null, material: preview.spell.material ?? null, concentration: !!preview.spell.concentration }} /></div>}
      {remaining < preview.cost && <p role="status">{l('术法点不足。', 'Not enough sorcery points.')}</p>}
      {value === 'distant' && <p>{l('不改变效果区域或反应触发条件。', 'The area of effect and reaction trigger stay the same.')}</p>}
      {value === 'subtle' && <p>{l('材料、材料价值与消耗要求不变。', 'Material components, their cost and consumption still apply.')}</p>}
      {value === 'quickened' && <p>{l('本回合其他法术只能是施法时间为一个动作的戏法。', 'Other spells on this turn must be cantrips with a casting time of one action.')}</p>}
    </>}
  </div>;
}

export function SpellCastReceipt({ character, spellId, castId, zh }: { character: CharacterRecord; spellId: string; castId?: string; zh: boolean }) {
  const { spellCasts, spellSaves } = readCombatState(character.combat_state_json).classState;
  const cast = spellCasts.find(entry => castId ? entry.id === castId : entry.spellId === spellId);
  if (!cast) return null;
  const hasSaves = spellSaves.some(session => session.cast.id === cast.id);
  return <><SpellVisualReceipt {...{ cast, zh }} /><PsionicCastReceipt {...{ cast, zh }} /><ArtificerCastReceipt focus={cast.artificerFocus} zh={zh} />
    <OtherSpellCastReceipt {...{ cast, zh, hasSaves }} exact={!!castId} /></>;
}
function SpellVisualReceipt({cast,zh}:{cast:SpellCastRecord;zh:boolean}){
 if(!cast.visualTargets?.some(t=>t.visual))return null;
 return <div data-testid="spell-visual-targets-receipt" className="space-y-1 rounded border p-3 text-sm"><p>{zh?'施法时的目标视线记录':'Target sight recorded when cast'}</p>{cast.visualTargets.map((t,i)=><p key={i}>{t.name} · {t.visual?`${zh?'已确认云雾区域数：':'Confirmed fog areas: '}${t.visual.fog.length}`:zh?'未保存结构化视线':'No structured sight recorded'}</p>)}</div>;
}
function PsionicCastReceipt({cast,zh}:{cast:SpellCastRecord;zh:boolean}){
 if(!cast.psionicSorcery)return null;
 return <div data-testid="psionic-cast-receipt" className="space-y-2 rounded border border-success-edge p-3 text-sm"><p>{zh?`灵能术法 · ${cast.castLevel}环 · 合计消耗${cast.sorceryPoints}术法点，未扣法术位。`:`Psionic Sorcery · level ${cast.castLevel} · ${cast.sorceryPoints} total SP spent, no spell slot spent.`}</p><p>{zh?'免除言语、姿势及非消耗材料。':'No verbal, somatic or non-consumed material components.'}</p>{!!cast.psionicMaterials?.length&&<p>{zh?'已消耗：':'Consumed: '}{cast.psionicMaterials.map(i=>`${zh?i.name:i.nameEn} × ${i.quantity}`).join(', ')}</p>}</div>;
}
function OtherSpellCastReceipt({ cast, zh, hasSaves, exact }: { cast: SpellCastRecord; zh: boolean; hasSaves: boolean; exact: boolean }) {
  const title = exact ? (zh ? '本次施放' : 'This cast') : (zh ? '最近施放' : 'Last cast');
  if (cast.wizardCasting) return <div data-testid="wizard-cast-receipt" className="rounded border border-success-edge p-3 text-sm">{title} · {cast.wizardCasting.mode==='mastery'?(zh?'法术精通':'Spell Mastery'):(zh?'招牌法术':'Signature Spells')} · {cast.castLevel} {zh?'环，未消耗法术位':'level, no spell slot spent'}{cast.sorceryPoints>0?` · ${cast.sorceryPoints} ${zh?'术法点':'sorcery points'}`:''}</div>;
  if (!cast.metamagic || (isSaveMetamagic(cast.metamagic) && hasSaves)) return null;
  const meta = castMetamagicProfiles[cast.metamagic];
  return <div data-testid={exact ? 'spell-cast-options-receipt' : 'spell-cast-receipt'} className="space-y-2 rounded-md border border-success-edge bg-success-surface p-3 text-sm">
    <p className="font-semibold">{!exact && `${title} · `}{zh ? meta.name : meta.nameEn}</p>
    {!exact && <p>{cast.pool ? `${spellPoolName(cast.pool, zh)} · ${zh ? `${cast.castLevel} 环位` : `level ${cast.castLevel} slot`} · ` : ''}{zh ? `已消耗 ${cast.sorceryPoints} 术法点` : `Spent ${cast.sorceryPoints} sorcery points`}</p>}
    {cast.damageConversion && <p>{damageLabels[cast.damageConversion.from][zh ? 0 : 1]} → {damageLabels[cast.damageConversion.to][zh ? 0 : 1]}</p>}
    {cast.extendedMode === 'lasting' && <p>{zh ? '本次选择了持续效果。' : 'The lasting effect was selected for this cast.'}</p>}
    <Properties value={cast.effective} zh={zh} metamagic={cast.metamagic} />
    {cast.effective.concentration && <p className="text-xs">{zh ? '当前专注请查看专注状态。' : 'Check concentration for its current status.'}</p>}
    {cast.metamagic === 'extended' && <p className="text-xs">{zh ? '持续时间从施放时起算。' : 'Duration is measured from when the spell was cast.'}</p>}
  </div>;
}

export function MetamagicFeatureSummary({ character, featureId, zh }: { character: CharacterRecord; featureId: string; zh: boolean }) {
  if (featureId === 'tcoe2020--sorcerer-metamagic-seeking-spell' && knowsSeekingSpell(character)) return <p data-testid="metamagic-feature-summary" className="text-sm">{zh ? '法术攻击未命中后，在本次施法结果里使用追踪，消耗 2 术法点重掷一颗 d20。' : 'After a spell attack misses, use Seeking in its cast results to reroll one d20 for 2 sorcery points.'}</p>;
  if (featureId === 'metamagic-empowered-spell' && knowsEmpoweredSpell(character)) return <p data-testid="metamagic-feature-summary" className="text-sm">{zh ? '施法并掷伤害后，直接选择原始伤害骰使用强效；一次施法共用重掷额度与 1 术法点费用。' : 'After casting and rolling damage, select the original dice to Empower; the cast shares one reroll allowance and a one-point cost.'}</p>;
  const option = (Object.keys(castMetamagicProfiles) as CastMetamagic[]).find((key) => castMetamagicProfiles[key].feature === featureId);
  return <p data-testid="metamagic-feature-summary" className="text-sm">{option && knownCastMetamagic(character).includes(option)
    ? zh ? '在法术行选择“本次超魔”，施放时一并结算效果、术法点和法术位。' : 'Choose Metamagic in the spell row; casting resolves its effects, points and spell slot together.'
    : /^metamagic-[123]$/.test(featureId)
      ? zh ? '在角色编辑中选择超魔；已支持的选项会出现在法术行。' : 'Choose Metamagic when editing your character; supported choices appear in spell rows.'
      : option
        ? zh ? '请在角色编辑中确认已选择此超魔并满足术士等级要求。' : 'Confirm this Metamagic choice and its sorcerer level requirement when editing your character.'
        : zh ? '此超魔仍需按规则手动处理。' : 'Resolve this Metamagic option manually using its rules.'}</p>;
}
