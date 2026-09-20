import {MovementControls} from './MovementControls';
import {SurgeReincarnation} from './SurgeReincarnation';
import type {ReincarnationAction} from '../../../shared/reincarnation-action';
import {SurgeGlow} from './SurgeGlow';
import {SurgePolymorph} from './SurgePolymorph';
import {SurgeVeil} from './SurgeVeil';
import {SurgeFlight} from './SurgeFlight';
import {SurgeAerial} from './SurgeAerial';
import {SurgeAstral} from './SurgeAstral';
import {SurgeCreatures} from './SurgeCreatures';
import {SurgeAreas} from './SurgeAreas';
import {SurgeActions} from './SurgeActions';
import {OrphanSurgeControls} from './WildSurgeControls';
import {SurgePerception} from './SurgePerception';
import {SurgeFireTouch} from './SurgeFireTouch';
import {SurgeAlterationHistory} from './SurgeAlteration';
import {SurgeAppearance} from './SurgeAppearance';
import {SurgeMirror} from './SurgeMirror';
import { OrphanCustomAttacks } from './CustomAttackControls';
import { FAVORED_FOE } from '../../../shared/ranger-feature-choice';
import { ArmorNotice } from './ArmorNotice';
import { SavingThrows } from './SavingThrows';
import { DruidEquipmentRecords } from './DruidEquipmentControls';
import { naturalMelee } from '../../../shared/druid-economy';
import { DruidRiderResults } from './DruidRiderResults';
import { DruidTargetResults } from './DruidTargetResults';
import { DruidSpecialResults } from './DruidSpecialResults';
import { DruidTraitResults } from './DruidTraitResults';
import { DruidControls } from './DruidControls';
import { wildShapeLimits } from '../../../shared/wild-shape-forms';
import { projectDruidCharacter } from '../../../shared/druid-view';
import { naturalActionNames } from '../../../shared/druid-attacks';
import { AbilityChecks } from './AbilityChecks';
import { SpellRollResults } from './SpellRollResults';
import { SpellSaveResults } from './SpellSaveResults';
import { ClericBattleResults } from './ClericBattleControls';
import { GraveResults } from './ClericDomainControls';
import { DOMAIN_FEATURES } from '../../../shared/cleric-domain-effects';
import { ClericEffects } from './ClericResults';
import { AttackActions } from './AttackActions';
import { CreationEffects } from './CreationControls';
import { GlamourEffects } from './GlamourControls';
import { MAJESTY_FOCUS } from '../../../shared/glamour-state';
import { BardSocialEffects } from './BardSocialControls';
import { BardCollegeEffects } from './BardCollegeControls';
import { BardEffectsPanel } from './BardControls';
import { SelfEffectsPanel } from './SelfEffectsPanel';
import { TinkeringObjects } from './TinkeringControls';
import { cannotAct } from '../../../shared/conditions';
import { useMemo, useState, type ReactNode, type ComponentProps } from 'react';
import { Dices, Plus, Search, Swords } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { rollKindLabel, readCombatState, type CombatState, type DicePreset, type RollRecord } from '../../../shared/combat';
import { buildCombatActions, newPreset, resolvePreset, type CombatAction } from '../../lib/combat-presets';
import { ActionRoller, RollResult, type CombatRollSetup } from './ActionRoller';
import { PresetEditor } from './PresetEditor';
import { combatButton, combatInput } from './styles';
import { CombatActionRow } from './CombatActionRow';
import { isRaging } from '../../../shared/combat-character';
import { CombatEffectsPanel } from './BarbarianControls';
import { MonkEffectsPanel } from './MonkControls';
import { ClassTurnControl } from './ClassActionControls';
import { recommendCombatActions } from '../../lib/combat-recommendations';
import { CombatLatestActivity } from './CombatLatestActivity';
import { CombatActionCard } from './CombatActionCard';
import { manualActionCharacter } from '../../../shared/manual-combat';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; health: ReactNode; resources: ReactNode; rest: ReactNode;
  onReincarnation: (action:ReincarnationAction)=>Promise<boolean>; onSave: (state: CombatState) => Promise<boolean>; onAction: (action: CharacterAction) => Promise<boolean> };
export function CombatBoard({ character: originalCharacter, zh, busy, health, resources, rest, onSave, onAction, onReincarnation }: Props) {
  const character = useMemo(() => manualActionCharacter(projectDruidCharacter(originalCharacter)), [originalCharacter]);
  const l = (cn: string, en: string) => zh ? cn : en;
  const state = useMemo(() => readCombatState(character.combat_state_json), [character.combat_state_json]);
  const actions = useMemo(() => buildCombatActions(character), [character]);
  const presets = state.presets.map((preset) => resolvePreset(preset, actions, character));
  const all = [...presets, ...actions];
  const [filter, setFilter] = useState(() => state.favoritesConfigured || state.favorites.length ? 'favorite' : 'recommended');
  const [query, setQuery] = useState('');
  const [actionPopover, setActionPopover] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ id: string; kind: RollRecord['kind']; setup?: CombatRollSetup } | null>(null);
  const [editing, setEditing] = useState<DicePreset | null>(null);
  const [error, setError] = useState('');
  const selected = selection ? all.find((action) => action.id === selection.id) : undefined;
  const favorites = state.favorites;
  const recommended = recommendCombatActions(all, character);
  const favorite = (action: CombatAction) => favorites.includes(action.id);
  const shown = (filter === 'recommended' ? recommended : all).filter((action) => {
    const form = action.classAbility === 'wild-shape' ? state.classState.druid.shape?.form : undefined;
    const formTerms = form ? [form.name, form.nameEn, ...form.actions.flatMap(a => [a.nameEn, naturalActionNames[a.nameEn]]),
      ...form.traits.flatMap(t => [t.name, ({ 'Pack Tactics': '集群战术', 'Blood Frenzy': '嗜血', Rampage: '狂暴冲杀', Relentless: '坚韧', 'Siege Monster': '攻城' } as Record<string, string>)[t.name] ?? '']), ...(form.id === 'fire-elemental' ? ['火焰形态', '燃烧', '遇水受伤', 'Fire Form', 'Burning'] : form.id === 'water-elemental' ? ['受冷冻结', '冻结'] : [])].join(' ') : '';
    const searchMatch = `${action.name} ${action.nameEn} ${formTerms}`.toLowerCase().includes(query.toLowerCase().trim());
    // The active-form row also contains natural actions, reversion and passive triggers.
    const formCategory = !!form && (filter === 'bonus' || filter === 'other' || (filter === 'action' && form.actions.length > 0) || (filter === 'reaction' && form.actions.some(naturalMelee)));
    const matches = filter === 'all' || filter === 'recommended' || (filter === 'favorite' ? favorite(action) : action.category === filter || formCategory);
    return searchMatch && matches;
  });
  async function save(next: CombatState) {
    setError(''); const saved = await onSave(next);
    if (!saved) setError(l('战斗设置未保存。请重试；若角色已在其他页面更新，请刷新后再试。', 'Combat settings were not saved. Retry, or refresh if the character changed elsewhere.'));
    return saved;
  }
  async function savePreset(preset: DicePreset) {
    const existing = state.presets.some((p) => p.id === preset.id);
    if (!existing && state.presets.length >= 40) { setError(l('最多保存 40 个预设，请先整理已有预设。','You can save up to 40 presets. Remove one first.')); return false; }
    const updated = existing ? state.presets.map((p) => p.id === preset.id ? preset : p) : [...state.presets,preset];
    const saved = await save({ ...state, presets: updated, favoritesConfigured: true, favorites: [...new Set([`preset:${preset.id}`, ...favorites])].slice(0, 160) });
    if (saved) setFilter('favorite');
    return saved;
  }
  function configurePreset(action: CombatAction, enabled: string[], copy = false, weaponOptions?: DicePreset['weaponOptions']) {
    const draft = action.preset ? { ...action.preset, ...(copy ? { id: crypto.randomUUID(), name: `${action.preset.name} ${l('副本','copy')}`.slice(0,120) } : {}), parts: action.preset.parts.map((part) => ({ ...part, enabled: enabled.includes(part.id) })) } : { ...newPreset(action), name: zh ? action.name : action.nameEn };
    setEditing({ ...draft, enabledParts: enabled, ...(weaponOptions ? { weaponOptions, category: weaponOptions.offhand ? 'bonus' : action.category } : {}) }); setSelection(null);
  }
  function open(action: CombatAction, kind: RollRecord['kind'], setup?: CombatRollSetup) { setSelection({ id: action.id, kind, setup }); }
  function rowProps(action: CombatAction): ComponentProps<typeof CombatActionRow> {
    return { action, character, zh, busy, favorite: favorite(action), onAction,
      onFavorite: () => {
        if (!favorite(action) && favorites.length >= 160) { setError(l('最多收藏 160 项，请先取消一项收藏。', 'You can save up to 160 favorites. Remove one first.')); return; }
        void save({ ...state, favoritesConfigured: true, favorites: favorite(action) ? favorites.filter(id => id !== action.id) : [...favorites, action.id] });
      },
      onDetails: (kind, setup) => open(action, kind, setup),
      onConfigure: (enabled, options) => configurePreset(action, enabled, false, options),
      onRecord: record => save({ ...state, history: [record, ...state.history].slice(0, 20) }),
    };
  }
  const editSource = editing?.sourceType !== 'custom' ? actions.find((a) => a.sourceType === editing?.sourceType && a.sourceId === editing?.sourceId) : undefined;
  return <section id="character-panel-combat" role="tabpanel" aria-labelledby="character-tab-combat" className="combat-board grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]" data-testid="combat-board">
    <CombatLatestActivity state={state} zh={zh} />
    <div className="min-w-0 space-y-4">
      <ArmorNotice character={character} zh={zh} />
      <section className="overflow-hidden rounded-lg border border-[#c9c2b8] bg-[#fffdfa]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div><h2 className="flex items-center gap-2 text-lg font-bold"><Swords className="size-5 text-[#a81f2b]" />{l('行动与骰子', 'Actions & dice')}</h2><p className="mt-1 text-sm text-[#615c54]">{l('点击行动卡片，在气泡中掷骰、使用能力与记录。', 'Open an action card to roll, use abilities and record results.')}</p></div>
          <button className={combatButton} disabled={busy || state.presets.length >= 40} data-testid="new-dice-preset" onClick={() => { const draft = newPreset(); setEditing({ ...draft, parts: draft.parts.map((part) => ({ ...part, name: l('伤害', 'Damage') })) }); }}><Plus className="size-4" />{l('新建预设','New preset')}</button>
        </div>
        <div className="px-4 pb-3 sm:px-5">
          <details data-testid="combat-mode-settings" className="text-sm text-[#615c54]">
            <summary className="w-fit cursor-pointer py-2">{state.turnMode === 'manual' ? l('手动记录 · DM 裁定', 'Manual record · DM adjudication') : l('回合追踪已开启', 'Turn tracking enabled')}</summary>
            <div className="space-y-3 border-l-2 border-[#d6d0c7] py-2 pl-3">
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={state.turnMode === 'tracked'} disabled={busy} onChange={(event) => void save({ ...readCombatState(originalCharacter.combat_state_json), turnMode: event.target.checked ? 'tracked' : 'manual' })} />{l('启用回合与行动次数限制', 'Track turns and limit action usage')}</label>
              {state.turnMode === 'tracked' ? <ClassTurnControl character={originalCharacter} busy={busy} zh={zh} onAction={onAction} /> : <p>{l('按 DM 裁定直接操作；记录掷骰、生命与资源消耗。持续效果由你手动结束。', 'Act when the DM allows; record rolls, HP and resource costs. End ongoing effects manually.')}</p>}
            </div>
          </details>
        </div>
        <div className="px-4 pb-4 sm:px-5">{state.turnMode === 'tracked' ? <AttackActions character={character} zh={zh} busy={busy} onAction={onAction} /> : <details><summary className="w-fit cursor-pointer py-2 text-sm text-[#615c54]">{l('多次攻击与特殊攻击', 'Multiple attacks & special attacks')}</summary><AttackActions character={character} zh={zh} busy={busy} onAction={onAction} /></details>}</div>
        <div className="px-4 pb-4 sm:px-5"><label className="relative block"><Search className="pointer-events-none absolute left-3 top-3 size-5 text-[#756f65]" /><input aria-label={l('搜索行动','Search actions')} className={`${combatInput} pl-10`} placeholder={l('搜索武器、法术或特性…','Search weapons, spells or features…')} value={query} onChange={(e) => { setQuery(e.target.value); setActionPopover(null); }} /></label></div>
        <div className="flex flex-wrap gap-1 border-y border-[#d6d0c7] bg-[#f3f1ec] px-3 py-2" aria-label={l('筛选行动','Filter actions')}>
          {['recommended','favorite','action','bonus','reaction','other','all'].map((key,i) => <button key={key} aria-pressed={filter === key} className={`min-h-11 rounded-md px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a81f2b] ${filter === key ? 'bg-[#34332f] text-[#fffdfa] shadow-sm' : 'text-[#615c54] hover:bg-[#e5dfd3]'}`} onClick={() => { setFilter(key); setActionPopover(null); }}>{(zh ? ['推荐','我的收藏','动作','附赠','反应','其他／特性','全部'] : ['Suggested','Favorites','Action','Bonus','Reaction','Other / features','All'])[i]}</button>)}
        </div>
        {(['action', 'bonus', 'reaction', 'other'] as const).map(category => {
          const entries = shown.filter(action => !action.spell && action.category === category);
          if (!entries.length) return null;
          return <section key={category} className="px-4 py-3 sm:px-5" data-testid={`combat-card-group-${category}`}>
            <h3 className="mb-2 text-sm font-semibold text-[#615c54]">{({ action: l('动作', 'Actions'), bonus: l('附赠动作', 'Bonus actions'), reaction: l('反应', 'Reactions'), other: l('其他／特性', 'Other / features') })[category]}</h3>
            <div className="grid items-start gap-2 md:grid-cols-2">{entries.map(action => <CombatActionCard key={`${action.id}:${JSON.stringify(action.preset)}`} open={actionPopover === action.id} onOpenChange={next => setActionPopover(next ? action.id : null)} {...rowProps(action)} />)}</div>
          </section>;
        })}
        {Array.from(new Set(shown.filter(action => action.spell).map(action => action.spell!.level ?? 0))).sort((a, b) => a - b).map(level => <section key={level} className="px-4 py-3 sm:px-5" aria-label={level ? l(`${level}环法术`, `Level ${level} spells`) : l('戏法', 'Cantrips')}>
          <h3 className="mb-2 text-sm font-semibold text-[#615c54]">{level ? l(`${level}环`, `Level ${level}`) : l('戏法', 'Cantrips')}</h3>
          <div className="grid items-start gap-2 md:grid-cols-2">{shown.filter(action => action.spell && (action.spell.level ?? 0) === level).map(action => <CombatActionCard key={`${action.id}:${JSON.stringify(action.preset)}`} open={actionPopover === action.id} onOpenChange={next => setActionPopover(next ? action.id : null)} {...rowProps(action)} />)}</div>
        </section>)}
        {!shown.length && <div className="space-y-3 px-5 py-8 text-center"><Dices className="mx-auto size-7 text-[#8b8172]" /><p className="text-sm text-[#615c54]">{query ? l('没有匹配的行动，试试其他关键词。','No matching actions. Try another search.') : l('这里还没有行动。可从“全部”收藏，或新建骰子预设。','No actions here. Favorite an action from All, or create a dice preset.')}</p><button className={combatButton} onClick={() => { setFilter('all'); setQuery(''); }}>{l('查看全部行动','Show all actions')}</button></div>}
        <p className="border-t border-[#ded9d0] px-5 py-3 text-sm text-[#615c54]">{filter === 'recommended' ? l('最多推荐 8 项行动；点星号加入我的收藏，其他能力可在“全部”查看。', 'Up to 8 suggested actions. Star any action to save it; find the rest in All.') : l(`${shown.length} 项行动 · 点卡片打开操作与记录`, `${shown.length} actions · Open a card for controls and records`)}</p>
      </section>
      {state.classState.druid.shape && !wildShapeLimits(originalCharacter).enabled && <DruidControls character={originalCharacter} zh={zh} busy={busy} onAction={onAction} />}
      <AbilityChecks character={character} zh={zh} busy={busy} onAction={onAction} />
      <SavingThrows character={character} zh={zh} busy={busy} onAction={onAction} />
      <details id="combat-history" className="scroll-mt-36 rounded-lg border border-[#c9c2b8] bg-[#fffdfa]" data-testid="combat-history"><summary className="min-h-14 cursor-pointer px-5 py-4 text-sm font-semibold">{l('最近掷骰','Recent rolls')} <span className="ml-2 text-[#615c54]">{state.history.length}/20</span></summary><div className="space-y-3 border-t border-[#d6d0c7] p-4">{!state.history.length && <p className="text-sm text-[#615c54]">{l('完成一次掷骰后，结果与当时的加值会保存在这里。','Your next roll and the modifiers used will be saved here.')}</p>}{state.history.map((record) => <details key={record.id}><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm"><span>{zh ? record.name : record.nameEn || record.name} · {rollKindLabel(record, zh)}<small className="ml-2 text-[#615c54]">{new Date(record.at).toLocaleTimeString(zh ? 'zh-CN' : 'en-US',{hour:'2-digit',minute:'2-digit'})}</small></span><strong className="text-lg tabular-nums">{record.total}</strong></summary><RollResult record={record} zh={zh} /></details>)}</div></details>
      {state.classState.events.length > 0 && <section className="rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4" data-testid="class-action-log"><h3 className="mb-2 font-semibold">{l('能力结算记录', 'Ability log')}</h3><ol className="space-y-2 text-sm">{state.classState.events.slice(0, 5).map((event) => <li key={event.id}><strong>{zh ? event.name : event.nameEn}</strong><p className="text-[#615c54]">{zh ? event.summary : event.summaryEn}</p></li>)}</ol></section>}
      {error && <p role="alert" className="rounded-md border border-[#d8a5a5] bg-[#fff1ef] p-3 text-sm text-[#a81f2b]">{error}</p>}
    </div>
    <aside className="min-w-0 space-y-4" aria-label={l('生命与资源','Health and resources')}>
      <div id="combat-health" tabIndex={-1} className="scroll-mt-36">{health}</div>
      <div id="combat-resources" tabIndex={-1} className="scroll-mt-36 space-y-4">{resources}</div>
      <section id="combat-concentration" tabIndex={-1} className="scroll-mt-36 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4"><label className="block space-y-2 text-sm font-semibold">{l('专注追踪','Concentration tracker')}<select className={combatInput} aria-label={l('专注追踪', 'Concentration tracker')} disabled={busy || isRaging(character) || cannotAct(character, state)} value={state.concentration} onChange={(e) => void save({ ...state, concentration: e.target.value })}><option value="">{l('未专注','Not concentrating')}</option>{character.spells.filter((s) => s.concentration === 1).map((s) => <option key={s.spell_id} value={s.spell_id}>{zh ? s.name_zh || s.name_en : s.name_en || s.name_zh}</option>)}{state.classState.bard.glamour.majestySeconds > 0 && <option value={MAJESTY_FOCUS}>{l('统御光环', 'Mantle of Majesty')}</option>}{state.classState.favoredFoe?.state === 'active' && <option value={FAVORED_FOE}>{l('宿怨', 'Favored Foe')}</option>}{state.concentration && state.concentration !== FAVORED_FOE && state.concentration !== MAJESTY_FOCUS && !character.spells.some((s) => s.spell_id === state.concentration && s.concentration === 1) && <option value={state.concentration}>{l('原专注法术已移除，可清除记录', 'Previous spell removed; clear this tracker')}</option>}</select></label><p className="mt-2 text-sm text-[#615c54]">{l('受伤后在生命面板处理专注豁免；失败确认后自动清除。','Resolve damage-triggered concentration saves in the health panel; confirmed failure clears concentration.')}</p></section>
      <DruidEquipmentRecords character={originalCharacter} zh={zh} busy={busy} onAction={onAction} />
      <DruidRiderResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <DruidTargetResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <DruidSpecialResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <DruidTraitResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <OrphanCustomAttacks character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SpellRollResults character={character} orphanOnly zh={zh} busy={busy} onAction={onAction} />
      <SpellSaveResults character={character} orphanOnly zh={zh} busy={busy} onAction={onAction} />
      <SurgeAlterationHistory character={character} zh={zh}/>
      <SurgeActions character={character} zh={zh} busy={busy} onAction={onAction}/>
      <OrphanSurgeControls character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgePerception character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeFireTouch character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAppearance character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeGlow character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeReincarnation character={originalCharacter} zh={zh} busy={busy} onAction={onAction} onReincarnation={onReincarnation}/>
      <SurgePolymorph character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeVeil character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeFlight character={character} zh={zh} busy={busy} onAction={onAction}/>
      <MovementControls character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAerial character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAstral character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeCreatures character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAreas character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeMirror character={character} zh={zh} busy={busy} onAction={onAction}/>
      <CombatEffectsPanel character={character} zh={zh} />
      {!character.features.some((feature) => !feature.is_custom && feature.feature_id === DOMAIN_FEATURES['path-to-grave']) && <GraveResults character={character} zh={zh} busy={busy} onAction={onAction} />}
      <ClericEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <CreationEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <GlamourEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <BardSocialEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <BardCollegeEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <BardEffectsPanel character={character} zh={zh} busy={busy} onAction={onAction} />
      <MonkEffectsPanel character={character} zh={zh} busy={busy} onAction={onAction} />
      <div id="combat-effects" tabIndex={-1} className="scroll-mt-36"><SelfEffectsPanel character={character} zh={zh} busy={busy} onAction={onAction} /></div>
      <TinkeringObjects character={character} zh={zh} busy={busy} onAction={onAction} />
      <ClericBattleResults character={character} zh={zh} busy={busy} onAction={onAction} />
      {rest}
    </aside>
    {selected && selection && <ActionRoller key={selected.id} action={selected} initialKind={selection.kind} initialSetup={selection.setup} character={character} zh={zh} busy={busy} onClose={() => setSelection(null)} onAction={onAction}
      onRecord={(record) => save({ ...state, history: [record,...state.history].slice(0,20) })}
      onSavePreset={(enabled, copy, options) => configurePreset(selected, enabled, copy, options)} />}
    {editing && <PresetEditor initial={editing} source={editSource} character={character} zh={zh} busy={busy} onClose={() => setEditing(null)} onSave={savePreset}
      onDelete={state.presets.some((p) => p.id === editing.id) ? () => save({ ...state, presets: state.presets.filter((p) => p.id !== editing.id), favorites: state.favorites.filter((id) => id !== `preset:${editing.id}`) }) : undefined} />}
  </section>;
}
