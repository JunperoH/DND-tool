import { useState } from 'react';
import { PreviewCard } from '@base-ui/react/preview-card';
import { X } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import { parseCombatJson } from '../../../shared/combat-character';
import type { CombatAction } from '../../lib/combat-presets';
import { combatActionSummary } from '../../lib/combat-action-summary';
import { parseFeatureDescription } from '../../lib/feature-description';
import { localizeSpellCastingTime, localizeSpellComponents } from '../../lib/spell-presentation';

type Props = { action: CombatAction; character: CharacterRecord; zh: boolean; className?: string; disabled?: boolean };
const propertyLabels: Record<string, string> = { finesse: '灵巧', light: '轻型', heavy: '重型', reach: '触及', thrown: '投掷', versatile: '多用', 'two-handed': '双手', ammunition: '弹药', loading: '装填', special: '特殊', silvered: '镀银' };

export function CombatRulesContent({ action, character, zh }: Pick<Props, 'action' | 'character' | 'zh'>) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const spell = action.spell;
  const summary = combatActionSummary(action, character, zh);
  const description = zh ? action.description || action.descriptionEn : action.descriptionEn || action.description;
  const blocks = parseFeatureDescription(description, action.sourceId, zh ? 'zh' : 'en');
  const properties = parseCombatJson<string[]>(action.weapon?.properties_json, []);
  const fields = [
    [l('时机 / 触发', 'Timing / trigger'), spell ? localizeSpellCastingTime(spell.casting_time, zh ? 'zh' : 'en') : summary.timing],
    [l('距离', 'Range'), summary.range], [l('命中 / 豁免', 'Attack / save'), summary.roll],
    [l('基础伤害 / 效果', 'Base damage / effect'), summary.damage],
    [l('持续时间', 'Duration'), summary.duration],
    [l('专注', 'Concentration'), summary.concentration ? l('需要专注', 'Required') : ''],
    [l('资源', 'Resources'), summary.cost],
    [l('成分', 'Components'), spell ? localizeSpellComponents(spell.components, zh ? 'zh' : 'en') : ''],
    [l('材料', 'Material'), spell?.material ?? ''],
    [l('武器属性', 'Weapon properties'), properties.map(property => zh ? propertyLabels[property] || property : property.replaceAll('-', ' ')).join(' · ')],
  ].filter(([, value]) => value);
  return <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
    {summary.availability && <p className="font-semibold text-destructive">{summary.availability}</p>}
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded border border-border bg-recess p-3">
      {fields.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="tabular-nums">{value}</dd></div>)}
    </dl>
    {summary.damage && <p className="text-xs text-muted-foreground">{l('以上为基础效果；升环、目标和可选加值在使用时确认。', 'Base effect; confirm higher levels, targets and optional modifiers when using.')}</p>}
    <div className="space-y-3 leading-6">
      {blocks.map((block, index) => block.kind === 'paragraph' ? <p key={index} className="whitespace-pre-line">{block.text}</p> : <div key={index} className="overflow-x-auto"><table className="w-full border-collapse text-left"><thead><tr>{block.headers.map((header, i) => <th key={i} className="border-b border-border px-2 py-1">{header}</th>)}</tr></thead><tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="border-b border-border px-2 py-1 align-top">{cell}</td>)}</tr>)}</tbody></table></div>)}
      {!blocks.length && <p className="text-muted-foreground">{l('此行动未附带完整说明，可在“使用”中查看具体选项。', 'No full description is attached. See Use for available options.')}</p>}
      {spell && (spell.higher_level_zh || spell.higher_level_en) && <div className="border-t border-border pt-2"><h4 className="font-semibold">{l('升环施法', 'At higher levels')}</h4><p className="whitespace-pre-line">{zh ? spell.higher_level_zh || spell.higher_level_en : spell.higher_level_en || spell.higher_level_zh}</p></div>}
    </div>
  </div>;
}

export function CombatRulesPopover({ action, character, zh, className, disabled = false }: Props) {
  const [open, setOpen] = useState(false);
  const name = zh ? action.name : action.nameEn;
  return <PreviewCard.Root open={open && !disabled} onOpenChange={next => setOpen(next && !disabled)}>
    <PreviewCard.Trigger render={<strong />} delay={120} closeDelay={200} data-testid={action.spell ? `spell-rules-trigger-${action.spell.spell_id}` : `action-rules-trigger-${action.id}`} className={className} onClick={() => setOpen(false)}>{name}</PreviewCard.Trigger>
    <PreviewCard.Portal><PreviewCard.Positioner side="right" align="start" sideOffset={8} collisionPadding={12} className="z-[70]">
      <PreviewCard.Popup data-testid={action.spell ? 'combat-spell-rules' : 'combat-action-rules'} onClick={event => event.stopPropagation()} className="max-h-[min(70dvh,36rem)] w-[min(28rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain material-panel rounded-md border-frame p-4 text-sm text-foreground outline-none">
        <div className="mb-3 flex items-center justify-between gap-3"><h3 className="font-bold">{name}</h3><button type="button" onClick={() => setOpen(false)} aria-label={zh ? '关闭说明' : 'Close rules'} className="flex size-11 shrink-0 items-center justify-center rounded hover:bg-recess focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /></button></div>
        <CombatRulesContent action={action} character={character} zh={zh} />
      </PreviewCard.Popup>
    </PreviewCard.Positioner></PreviewCard.Portal>
  </PreviewCard.Root>;
}
