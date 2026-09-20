import { HeartPulse, Shield, Sparkles, ArrowDownRight } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CombatState } from '../../../shared/combat';
import { activeConditions } from '../../../shared/conditions';
import { conditionLabels } from '../../../shared/effect-state';
import type { CharacterResourceState } from '../../../shared/character-runtime';
import { MAJESTY_FOCUS } from '../../../shared/glamour-state';
import { FAVORED_FOE } from '../../../shared/ranger-feature-choice';
import { combatSlots } from '../../lib/combat-costs';
import { parseJson } from '../../engine/types';

export type CombatVitals = { hp: number; maxHp: number | null; tempHp: number; armorClass: number | null; initiative: number | null; speed: number | null; speedDetail?: string; lifeStatus: string; proficiencyBonus: number | null; weight: string };

export function CombatOverview({ character, state, vitals, zh, onNavigate }: {
  character: CharacterRecord; state: CombatState; vitals: CombatVitals; zh: boolean; onNavigate: (target: string) => void;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const spell = character.spells.find(entry => entry.spell_id === state.concentration);
  const concentration = state.concentration === MAJESTY_FOCUS ? l('统御光环', 'Mantle of Majesty')
    : state.concentration === FAVORED_FOE ? l('宿怨', 'Favored Foe')
    : spell ? (zh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh)
    : state.concentration ? l('已有专注，查看追踪', 'Active; view tracker') : l('未专注', 'None');
  const conditions = [...activeConditions(character, state)];
  const slots = combatSlots(character, 1);
  const resources = Object.entries(parseJson<Record<string, CharacterResourceState>>(character.feature_resources_json, {})).filter(([, resource]) => !resource.inactive && resource.max > 0);
  const link = 'min-h-11 rounded px-3 py-2 text-sm transition-colors hover:bg-[#e5dfd3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a81f2b]';
  return <section aria-label={l('角色状态摘要', 'Character overview')} onClick={(event) => {
    const anchor = (event.target as HTMLElement).closest('a');
    const target = anchor?.getAttribute('href');
    if (target?.startsWith('#combat-') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onNavigate(target.slice(1)); }
  }} data-testid="combat-overview" className="overflow-hidden rounded-lg border border-[#c9c2b8] bg-[#fffdfa] lg:col-span-2">
    <div className="grid grid-cols-2 divide-x divide-[#ded9d0] sm:grid-cols-[1.2fr_.7fr_1fr_1.4fr]">
      <a href="#combat-health" className={`${link} border-t-4 border-[#a81f2b] p-4`}>
        <span className="flex items-center gap-2 text-xs font-semibold text-[#615c54]"><HeartPulse className="size-4" />{l('生命', 'Hit points')} · {vitals.lifeStatus}</span>
        <span className="mt-1 block text-3xl font-bold tabular-nums">{vitals.hp}<span className="text-base font-normal text-[#615c54]"> / {vitals.maxHp ?? '—'}</span></span>
        {vitals.tempHp > 0 && <span className="text-xs text-[#355a50]">+{vitals.tempHp} {l('临时生命', 'temporary HP')}</span>}
      </a>
      <div className="border-t-4 border-transparent p-4"><span className="flex items-center gap-2 text-xs font-semibold text-[#615c54]"><Shield className="size-4" />{l('护甲等级', 'Armor class')}</span><strong data-testid="stat-armorClass" className="mt-1 block text-3xl tabular-nums">{vitals.armorClass ?? '—'}</strong></div>
      <div className="border-t border-[#ded9d0] p-4 text-sm sm:border-t-4 sm:border-transparent"><span className="block text-xs text-[#615c54]">{l('先攻 / 速度', 'Initiative / speed')}</span><strong className="mt-2 block tabular-nums">{vitals.initiative === null ? '—' : `${vitals.initiative >= 0 ? '+' : ''}${vitals.initiative}`} <span className="mx-1 font-normal text-[#c9c2b8]">/</span> {vitals.speed ?? '—'} ft</strong>{vitals.speedDetail && <span className="mt-1 block text-xs text-[#615c54]">{vitals.speedDetail}</span>}</div>
      <a href="#combat-concentration" className={`${link} min-w-0 border-t border-[#ded9d0] p-4 sm:border-t-4 sm:border-transparent`}><span className="flex items-center gap-2 text-xs text-[#615c54]"><Sparkles className="size-4" />{l('专注', 'Concentration')}</span><strong className="mt-2 block [overflow-wrap:anywhere]">{concentration}</strong></a>
    </div>
    <div className="flex flex-wrap items-center gap-1 border-t border-[#ded9d0] bg-[#f4f0e8] px-2 py-2" aria-label={l('资源摘要', 'Resource summary')}>
      {slots.map(slot => <a key={slot.id} href="#combat-resources" className={`${link} tabular-nums ${slot.remaining === 0 ? 'text-[#8d1c24]' : ''}`}><span className="text-[#615c54]">{slot.pact ? l('契约', 'Pact') : slot.created ? l('创建', 'Created') : ''}{l(`${slot.level}环`, `L${slot.level}`)}</span> <strong>{slot.remaining}/{slot.total}</strong></a>)}
      {resources.slice(0, 3).map(([id, resource]) => <a key={id} href="#combat-resources" className={`${link} max-w-full [overflow-wrap:anywhere]`}><span className="text-[#615c54]">{(zh ? resource.name : resource.nameEn || resource.name) || id}</span> <strong className="tabular-nums">{Math.max(0, resource.max - resource.used)}/{resource.max}</strong></a>)}
      <span className="px-3 py-2 text-sm text-[#615c54]">{l('熟练', 'Proficiency')} <strong className="tabular-nums text-foreground">{vitals.proficiencyBonus === null ? '—' : `${vitals.proficiencyBonus >= 0 ? '+' : ''}${vitals.proficiencyBonus}`}</strong></span>
      <span className="px-3 py-2 text-sm text-[#615c54]">{l('负重', 'Load')} <strong className="tabular-nums text-foreground">{vitals.weight}</strong></span>
      <a href="#combat-resources" aria-label={l('管理资源', 'Manage resources')} className={`${link} ml-auto inline-flex items-center gap-1 font-semibold`}>{l('资源', 'Resources')}<ArrowDownRight className="size-4" /></a>
    </div>
    {conditions.length > 0 && <a href="#combat-effects" className={`${link} block border-t border-[#ded9d0] text-[#8d1c24]`}>{l('当前状态：', 'Conditions: ')}{conditions.map(condition => conditionLabels[condition][zh ? 0 : 1]).join(' · ')}</a>}
  </section>;
}
