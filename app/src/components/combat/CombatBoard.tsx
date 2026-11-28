import type {ReincarnationAction} from '../../../shared/reincarnation-action';
import { FAVORED_FOE } from '../../../shared/ranger-feature-choice';
import { ArmorNotice } from './ArmorNotice';
import { naturalMelee } from '../../../shared/druid-economy';
import { DruidControls } from './DruidControls';
import { wildShapeLimits } from '../../../shared/wild-shape-forms';
import { projectDruidCharacter } from '../../../shared/druid-view';
import { naturalActionNames } from '../../../shared/druid-attacks';
import { AbilityChecks, type CheckSelection } from './AbilityChecks';
import { AttackActions } from './AttackActions';
import { MAJESTY_FOCUS } from '../../../shared/glamour-state';
import { SelfEffectsPanel } from './SelfEffectsPanel';
import { cannotAct, effectiveSelfEffects } from '../../../shared/conditions';
import { useEffect, useMemo, useRef, useState, type ReactNode, type ComponentProps } from 'react';
import { SorceryPointUses } from './SorceryPointUses';
import { ChevronRight, Focus, Plus, Search, Swords } from 'lucide-react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState, type CombatState, type DicePreset, type RollRecord } from '../../../shared/combat';
import { buildCombatActions, newPreset, resolvePreset, type CombatAction } from '../../lib/combat-presets';
import { ActionRoller, type CombatRollSetup } from './ActionRoller';
import { PresetEditor } from './PresetEditor';
import { combatInput } from './styles';
import { CombatActionRow } from './CombatActionRow';
import { isRaging } from '../../../shared/combat-character';
import { ClassTurnControl } from './ClassActionControls';
import { recommendCombatActions } from '../../lib/combat-recommendations';
import { CombatActionCard } from './CombatActionCard';
import { currentInitiative } from '../../../shared/initiative';
import { manualActionCharacter } from '../../../shared/manual-combat';
import { CombatInspector } from './CombatInspector';
import { combatActionSummary } from '../../lib/combat-action-summary';
import { quickSpellOptions, rememberedSpellSlot, rememberSpellSlot } from '@/lib/quick-spell';
import { CombatTimeline } from './CombatTimeline';
import { SavingThrows } from './SavingThrows';
import { combatSpellCasts, combatSpellMethods } from '../../lib/combat-costs';
import { AdvancedCombatTools } from './AdvancedCombatTools';
import { SpellCastWorkspace, SpellCastRecord } from './SpellCastRecord';
import { FeatureQuickReference } from './FeatureQuickReference';
import { CombatResources } from './CombatResources';
import { ConcentrationControls } from './ConcentrationControls';

type CastVisit = { id: string; compact: boolean };
export type CombatNavigationTarget = { id: string; sequence: number; check?: CheckSelection; actionId?: string };
type Props = { navigationTarget?: CombatNavigationTarget | null; active: boolean; character: CharacterRecord; zh: boolean; busy: boolean; deathSaves: ReactNode; damageSettings: ReactNode; rest: ReactNode; actionError?: string;
  onInitiative: () => void; onReincarnation: (action:ReincarnationAction)=>Promise<boolean>; onSave: (state: CombatState) => Promise<boolean>; onAction: (action: CharacterAction) => Promise<boolean> };
export function CombatBoard({ character: originalCharacter, zh, busy, deathSaves, damageSettings, rest, onSave, onAction, onReincarnation, onInitiative, actionError, navigationTarget, active }: Props) {
  const projectedCharacter = useMemo(() => projectDruidCharacter(originalCharacter), [originalCharacter]);
  const character = useMemo(() => manualActionCharacter(projectedCharacter), [projectedCharacter]);
  const l = (cn: string, en: string) => zh ? cn : en;

  const state = useMemo(() => readCombatState(character.combat_state_json), [character.combat_state_json]);
  const actions = useMemo(() => buildCombatActions(character), [character]);
  const presets = state.presets.map((preset) => resolvePreset(preset, actions, character));
  const all = [...presets, ...actions];
  const [filter, setFilter] = useState('recommended');
  const [query, setQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState('all');
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState<'rules' | 'use'>('rules');
  const [visitedControls, setVisitedControls] = useState<string[]>([]);
  const [pinIds, setPinIds] = useState<string[]>([]);
  const [utility, setUtility] = useState<string | null>(null);
  const [managingResources, setManagingResources] = useState(false);
  const [openedEffects, setOpenedEffects] = useState(false);
  const [activeCastId, setActiveCastId] = useState<string | null>(null);
  const [spellSlots, setSpellSlots] = useState<Record<string, string>>({});
  const [visitedCasts, setVisitedCasts] = useState<CastVisit[]>([]);
  const recordTrigger = useRef<(() => HTMLButtonElement | null) | null>(null);
  const activeCast = activeCastId ? combatSpellCasts(state).find(cast => cast.id === activeCastId) : undefined;
  const [navigationSeen, setNavigationSeen] = useState(0);
  const [checkShortcut, setCheckShortcut] = useState<CombatNavigationTarget | null>(null);
  const focusedNavigation = useRef(0);
  useEffect(() => {
    if (active && navigationTarget && focusedNavigation.current !== navigationTarget.sequence) {
      const frame = requestAnimationFrame(() => {
        const target = document.getElementById(navigationTarget.id);
        if (target instanceof HTMLDetailsElement) target.open = true;
        if (navigationTarget.id !== 'combat-effects') target?.scrollIntoView({ block: 'nearest' });
        const initialControl = navigationTarget.check ? target?.querySelector<HTMLElement>('select')
          : target instanceof HTMLDetailsElement ? target.querySelector('summary') : target;
        if (initialControl) {
          focusedNavigation.current = navigationTarget.sequence;
          if (navigationTarget.check) initialControl.scrollIntoView({ block: 'center' });
          initialControl.focus({ preventScroll: true });
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [navigationTarget, active]);
  function inspect(id: string, use = false) {
    setActiveCastId(null);
    setInspectedId(id); setInspectorMode(use ? 'use' : 'rules'); setUtility(null);
    if (use) setVisitedControls(previous => previous.includes(id) ? previous : [...previous, id]);
    requestAnimationFrame(() => document.getElementById('combat-inspector')?.focus({ preventScroll: true }));
  }
  function openRecord(id: string, trigger: HTMLButtonElement) {
    recordTrigger.current = () => trigger;
    showCast({ id, compact: false });
  }
  function showCast(visit: CastVisit) {
    setActiveCastId(visit.id);
    setVisitedCasts(previous => [visit, ...previous.filter(entry => entry.id !== visit.id)].slice(0, 6));
  }
  function showNewCast(actionId: string, spellId: string, id: string, slotId?: string) {
    if (slotId) rememberSpellSlot(character.id, spellId, slotId);
    recordTrigger.current = () => document.querySelector<HTMLButtonElement>(`[data-testid="open-spell-${actionId}"]`);
    if (inspectedId === actionId && inspectorMode === 'use') setInspectedId(null);
    showCast({ id, compact: true });
  }
  function closeCast() {
    const trigger = recordTrigger.current;
    setActiveCastId(null);
    requestAnimationFrame(() => trigger?.()?.focus({ preventScroll: true }));
  }
  function showUtility(id: string) {
    setActiveCastId(null);
    if (id === 'combat-effects') setOpenedEffects(true);
    setUtility(id);
  }
  function openUtility(id: string) {
    showUtility(id);
    requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
  }
  function openChecks() {
    setActiveCastId(null);
    setInspectedId(null); setUtility(null);
    requestAnimationFrame(() => {
      const card = document.getElementById('ability-checks');
      card?.scrollIntoView({ block: 'start' });
      card?.querySelector('select')?.focus({ preventScroll: true });
    });
  }
  function closeInspector() {
    const action = all.find(entry => entry.id === inspectedId);
    const trigger = action ? document.querySelector<HTMLElement>(`[data-testid="${inspectorMode === 'rules' ? 'inspect-action' : action.spell ? 'open-spell' : 'open-action'}-${action.id}"]`) : null;
    setInspectedId(null); setUtility(null);
    trigger?.focus({ preventScroll: true });
  }
  function choosePointUse(actionId: string) {
    setSelection(null); selectActionForUse(actionId);
  }
  const [selection, setSelection] = useState<{ id: string; kind: RollRecord['kind']; setup?: CombatRollSetup } | null>(null);
  const [editing, setEditing] = useState<DicePreset | null>(null);
  const [error, setError] = useState('');
  const selected = selection ? all.find((action) => action.id === selection.id) : undefined;
  const favorites = state.favorites;
  const recommended = [...new Map([...all.filter(action => favorites.includes(action.id)), ...recommendCombatActions(all, character)]
    .map(action => [action.id, action])).values()].slice(0, 8);
  const favorite = (action: CombatAction) => favorites.includes(action.id);
  const searching = !!query.trim();
  const activeFilter = searching ? searchFilter : filter;
  const shown = (activeFilter === 'recommended' ? recommended : all).filter((action) => {
    const form = action.classAbility === 'wild-shape' ? state.classState.druid.shape?.form : undefined;
    const formTerms = form ? [form.name, form.nameEn, ...form.actions.flatMap(a => [a.nameEn, naturalActionNames[a.nameEn]]),
      ...form.traits.flatMap(t => [t.name, ({ 'Pack Tactics': '集群战术', 'Blood Frenzy': '嗜血', Rampage: '狂暴冲杀', Relentless: '坚韧', 'Siege Monster': '攻城' } as Record<string, string>)[t.name] ?? '']), ...(form.id === 'fire-elemental' ? ['火焰形态', '燃烧', '遇水受伤', 'Fire Form', 'Burning'] : form.id === 'water-elemental' ? ['受冷冻结', '冻结'] : [])].join(' ') : '';
    const summary = searching ? combatActionSummary(action, character, zh) : null;
    const terms = `${action.name} ${action.nameEn} ${formTerms} ${action.description} ${action.descriptionEn} ${action.range} ${action.spell?.duration ?? ''} ${summary?.timing ?? ''} ${summary?.roll ?? ''} ${summary?.damage ?? ''} ${action.spell?.concentration ? '专注 concentration' : ''}`;
    const searchMatch = query.trim().toLowerCase().split(/\s+/).every(term => terms.toLowerCase().includes(term));
    // The active-form row also contains natural actions, reversion and passive triggers.
    const formCategory = !!form && (activeFilter === 'bonus' || activeFilter === 'other' || (activeFilter === 'action' && form.actions.length > 0) || (activeFilter === 'reaction' && form.actions.some(naturalMelee)));
    const matches = activeFilter === 'all' || activeFilter === 'recommended' ||
      (activeFilter === 'favorite' ? favorite(action) : activeFilter === 'spell' ? !!action.spell : action.category === activeFilter || formCategory);
    return searchMatch && matches;
  });
  function selectActionForUse(id: string) {
    const action = all.find(entry => entry.id === id);
    if (action?.classAbility === 'initiative') {
      onInitiative();
      return;
    }
    if (action?.spell) {
      if (!shown.some(entry => entry.id === id)) {
        setQuery(zh ? action.name : action.nameEn);
        setSearchFilter('all');
      }
      if (!spellSlots[id]) {
        const saved = rememberedSpellSlot(character.id, action.spell.spell_id);
        const methods = combatSpellMethods(character, action.spell.spell_id, action.spell.level ?? 0);
        const slot = methods.find(entry => entry.id === saved) ?? quickSpellOptions(character, action)?.defaultSlot;
        if (slot) chooseSpellSlot(id, slot.id);
      }
    }
    inspect(id, true);
  }
  if (navigationTarget && navigationTarget.sequence !== navigationSeen) {
    setNavigationSeen(navigationTarget.sequence);
    if (navigationTarget.check) setCheckShortcut(navigationTarget);
    if (navigationTarget.actionId) {
      selectActionForUse(navigationTarget.actionId);
    } else if (['combat-concentration', 'ability-checks', 'combat-rest', 'combat-saves'].includes(navigationTarget.id)) {
      setActiveCastId(null);
      setUtility(null); setInspectedId(null);
    } else showUtility(navigationTarget.id);
  }
  async function save(next: CombatState) {
    setError(''); const saved = await onSave(next);
    if (!saved) setError(l('战斗设置未保存。请重试；若角色已在其他页面更新，请刷新后再试。', 'Combat settings were not saved. Retry, or refresh if the character changed elsewhere.'));
    return saved;
  }
  function switchToTabletop() {
    void save({ ...readCombatState(originalCharacter.combat_state_json), turnMode: 'manual' });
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
    return { action, character, zh, busy, favorite: favorite(action), onAction, onChoosePointUse: choosePointUse, onOpenChecks: openChecks, actionError,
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
  function chooseSpellSlot(actionId: string, slot: string) {
    setSpellSlots(previous => ({ ...previous, [actionId]: slot }));
  }
  function actionCard(action: CombatAction) {
    const open = inspectedId === action.id && !utility && !activeCast;
    const castingOpen = open && inspectorMode === 'use';
    return <CombatActionCard key={action.id} open={open} castingOpen={castingOpen}
      onInspect={() => inspect(action.id)} onUse={() => action.spell && castingOpen ? closeInspector() : selectActionForUse(action.id)}
      slot={spellSlots[action.id] ?? ''} onSlot={slot => chooseSpellSlot(action.id, slot)} {...rowProps(action)} />;
  }
  const groups = activeFilter === 'recommended' ? [{ id: 'recommended', actions: shown }] : [
    ...(['action', 'bonus', 'reaction', 'other'] as const).map(category => ({
      id: category,
      label: ({ action: l('动作', 'Actions'), bonus: l('附赠动作', 'Bonus actions'), reaction: l('反应', 'Reactions'), other: l('其他／特性', 'Other / features') })[category],
      actions: shown.filter(action => !action.spell && action.category === category),
    })),
    ...Array.from(new Set(shown.flatMap(action => action.spell ? [action.spell.level ?? 0] : []))).sort((a, b) => a - b).map(level => ({
      id: `level-${level}`, label: level ? l(`${level}环`, `Level ${level}`) : l('戏法', 'Cantrips'),
      actions: shown.filter(action => action.spell && (action.spell.level ?? 0) === level),
    })),
  ].filter(group => group.actions.length > 0);
  const visibleCards = groups.flatMap(group => [
    'label' in group && <h3 key={`heading-${group.id}`} className="v3-action-group-heading">{group.label}</h3>,
    ...group.actions.map(action => actionCard(action)),
  ]);
  const ongoing = effectiveSelfEffects(character, state);
  return <section id="character-panel-combat" role="tabpanel" aria-labelledby="character-tab-combat" onKeyDown={event => {
    if (event.key !== 'Escape' || selection || editing) return;
    if (activeCast) closeCast();
    else closeInspector();
  }} className="combat-board v3-combat-layout" data-testid="combat-board">
    <div className="v3-combat-main">
      {deathSaves}
      <ArmorNotice character={character} zh={zh} />
      {state.turnMode === 'tracked' && <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-warning-edge bg-warning-surface px-3 py-2 text-sm text-warning">
        <p>{currentInitiative(state)
          ? l('切换后会结束当前场景的回合追踪，保留已掷的结果。', 'Switching closes active turn tracking and keeps the rolls.')
          : l('此角色启用了旧版回合追踪。', 'This character uses legacy turn tracking.')}</p>
        <button type="button" className="v3-small-button" data-testid="use-tabletop-resolution" disabled={busy}
          onClick={switchToTabletop}>
          {l('切换到线下结算', 'Switch to tabletop resolution')}
        </button>
      </div>}
      <section className="v3-actions-panel">
        <div className="v3-action-toolbar">
          <div className="v3-action-heading">
            <h2><Swords size={20} aria-hidden="true" />{l('行动与法术', 'Actions & spells')}</h2>
            <div className="v3-action-tools">

            </div>
          </div>
          <div className="v3-action-search">
            <label className="v3-search"><Search size={16} aria-hidden="true" /><input aria-label={l('搜索行动','Search actions')} placeholder={l('搜索行动、法术或伤害类型…','Search actions, spells, or damage types…')} value={query} onChange={(e) => { if (!searching) setSearchFilter('all'); setQuery(e.target.value); }} /></label>
          </div>
        </div>
        <div className="v3-action-filters v3-chips" role="group" aria-label={l('筛选行动','Filter actions')}>
          {['recommended','spell','favorite','action','bonus','reaction','other','all'].map((key,i) => <button key={key} type="button" aria-pressed={activeFilter === key} onClick={() => searching ? setSearchFilter(key) : setFilter(key)}>{(zh ? ['推荐','法术','我的收藏','动作','附赠','反应','其他／特性','全部'] : ['Suggested','Spells','Favorites','Action','Bonus','Reaction','Other / features','All'])[i]}</button>)}
          {activeFilter === 'favorite' && <button type="button" className="v3-new-preset" disabled={busy || state.presets.length >= 40}
            data-testid="new-dice-preset" onClick={() => { const draft = newPreset(); setEditing({ ...draft, parts: draft.parts.map(part => ({ ...part, name: l('伤害', 'Damage') })) }); }}>
            <Plus size={16} aria-hidden="true" />{l('新建预设', 'New preset')}
          </button>}
        </div>
        <div className="v3-action-grid">{visibleCards}</div>
        {!shown.length && <div className="v3-actions-empty"><p>{searching ? l('没有匹配的行动。','No matching actions.') : activeFilter === 'favorite' ? l('还没有收藏。点击行动旁的星标即可添加。', 'No favorites yet. Star an action to add it here.') : l('此筛选下没有可显示的行动。', 'There are no actions in this filter.')}</p><button type="button" className="v3-small-button" onClick={() => { if (searching) setQuery(''); else setFilter('recommended'); }}>{searching ? l('清除搜索', 'Clear search') : l('返回推荐','Back to suggested')}</button></div>}
      </section>
      {state.classState.druid.shape && !wildShapeLimits(originalCharacter).enabled && <DruidControls character={originalCharacter} zh={zh} busy={busy} onAction={onAction} />}
      {error && <p role="alert" className="rounded-md border border-danger-edge bg-danger-surface p-3 text-sm text-primary">{error}</p>}
    </div>
    <div className="v3-combat-center" data-testid="combat-center">
      <CombatInspector action={all.find(action => action.id === inspectedId)} character={character} zh={zh} mode={inspectorMode} suspended={!!activeCast}
        pins={pinIds.flatMap(id => all.filter(action => action.id === id))}
        onInspect={id => inspect(id)} onUse={selectActionForUse} onPin={id => setPinIds(previous => previous.includes(id) ? previous.filter(entry => entry !== id) : [...previous, id].slice(-2))}
        onClose={closeInspector}
        utilityTitle={utility === 'combat-effects' ? l('状态与持续效果', 'Conditions & effects') : undefined}
        controls={<>{visitedControls.map(id => {
          const action = all.find(entry => entry.id === id);
          const spell = action?.spell;
          return action ? <div key={id} hidden={inspectedId !== id || inspectorMode !== 'use' || !!utility}
            className={spell ? 'v3-spell-workspace-form' : undefined}>
            <CombatActionRow {...rowProps(action)} inlineCast={spell ? {
              slot: spellSlots[id] ?? '',
              setSlot: slot => chooseSpellSlot(id, slot),
              onRecorded: (castId, slotId) => showNewCast(id, spell.spell_id, castId, slotId),
            } : undefined} />
          </div> : null;
        })}</>}
        utilities={<>
        <div id="combat-effects" tabIndex={-1} hidden={utility !== 'combat-effects'} className="space-y-3">
          <SelfEffectsPanel character={character} zh={zh} busy={busy} onAction={onAction} />
          {damageSettings}
          {state.turnMode === 'tracked' && <details className="v3-dock-card v3-advanced" data-testid="legacy-combat-turns">
            <summary className="v3-disclosure">{l('回合追踪', 'Turn tracking')}</summary>
            {openedEffects && <div className="v3-advanced-body space-y-3">
              <ClassTurnControl character={originalCharacter} zh={zh} busy={busy} onAction={onAction} />
              <AttackActions character={character} zh={zh} busy={busy} onAction={onAction} />
            </div>}
          </details>}
          {openedEffects && <AdvancedCombatTools {...{ character, originalCharacter, zh, busy, onAction, onReincarnation }} />}
        </div>
      </>} />
      <SpellCastWorkspace castId={activeCast?.id}
        title={activeCast ? l(`${activeCast.name} · 施法结算`, `${activeCast.nameEn} · Resolve cast`) : l('施法结算', 'Resolve cast')}
        closeLabel={l('关闭施法结算', 'Close cast resolution')} onClose={closeCast}>
        {visitedCasts.map(({ id, compact }) => <div key={id} hidden={id !== activeCast?.id}>
          <SpellCastRecord character={character} castId={id} zh={zh} busy={busy} onAction={onAction} compact={compact} />
        </div>)}
      </SpellCastWorkspace>
    </div>
    <aside className="v3-combat-rail" aria-label={l('状态、资源与战斗记录','Status, resources, and combat activity')}>
      <section id="combat-concentration" tabIndex={-1} className="v3-dock-card v3-sidebar-focus" data-testid="combat-sidebar-focus">
        <header><h2><Focus size={16} aria-hidden="true" />{l('进行中', 'Ongoing')}</h2></header>
        <label className="v3-focus-control">
          <span>{l('专注', 'Concentration')}</span>
          <select className={combatInput} aria-label={l('专注追踪', 'Concentration tracker')} disabled={busy || isRaging(character) || cannotAct(character, state)}
            value={state.concentration} onChange={event => void save({ ...state, concentration: event.target.value })}>
            <option value="">{l('未专注', 'Not concentrating')}</option>
            {character.spells.filter(spell => spell.concentration === 1).map(spell => <option key={spell.spell_id} value={spell.spell_id}>
              {zh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh}</option>)}
            {state.classState.bard.glamour.majestySeconds > 0 && <option value={MAJESTY_FOCUS}>{l('统御光环', 'Mantle of Majesty')}</option>}
            {state.classState.favoredFoe?.state === 'active' && <option value={FAVORED_FOE}>{l('宿怨', 'Favored Foe')}</option>}
            {state.concentration && state.concentration !== FAVORED_FOE && state.concentration !== MAJESTY_FOCUS &&
              !character.spells.some(spell => spell.spell_id === state.concentration && spell.concentration === 1) &&
              <option value={state.concentration}>{l('原专注法术已移除', 'Previous spell removed')}</option>}
          </select>
        </label>
        <ConcentrationControls character={projectedCharacter} zh={zh} busy={busy} onAction={onAction} />
        {!!ongoing.length && <div className="v3-ongoing-effects">
          {ongoing.slice(0, 3).map(effect => <span key={effect.id}>{zh ? effect.name : effect.nameEn || effect.name}</span>)}
          <button type="button" className="v3-sidebar-link" onClick={() => openUtility('combat-effects')}>{l('查看效果', 'View effects')} <ChevronRight size={16} aria-hidden="true" /></button>
        </div>}
      </section>
      <CombatResources character={originalCharacter} zh={zh} busy={busy} managing={managingResources} onToggle={() => setManagingResources(open => !open)}
        onAction={onAction} sorceryUses={<SorceryPointUses character={character} zh={zh} busy={busy} onChoose={choosePointUse} />} />
      <AbilityChecks key={checkShortcut?.sequence}
        initialSelection={checkShortcut?.check} character={character} zh={zh} busy={busy} onAction={onAction} />
      <details id="combat-saves" className="v3-dock-card v3-check-disclosure">
        <summary>{l('更多豁免选项', 'More save options')}</summary>
        <SavingThrows character={character} zh={zh} busy={busy} onAction={onAction} />
      </details>
      <div id="combat-rest" tabIndex={-1}>{rest}</div>
      <CombatTimeline state={state} zh={zh} busy={busy}
        onSave={next => save({ ...readCombatState(originalCharacter.combat_state_json), notes: next.notes })}
        onSpell={openRecord} />
      <FeatureQuickReference features={originalCharacter.features} zh={zh} />
    </aside>
    {selected && selection && <ActionRoller key={selected.id} action={selected} initialKind={selection.kind} initialSetup={selection.setup} character={character} zh={zh} busy={busy} onClose={() => setSelection(null)} onAction={onAction}
      onRecord={(record) => save({ ...state, history: [record,...state.history].slice(0,20) })}
      onSavePreset={(enabled, copy, options) => configurePreset(selected, enabled, copy, options)} />}
    {editing && <PresetEditor initial={editing} source={editSource} character={character} zh={zh} busy={busy} onClose={() => setEditing(null)} onSave={savePreset}
      onDelete={state.presets.some((p) => p.id === editing.id) ? () => save({ ...state, presets: state.presets.filter((p) => p.id !== editing.id), favorites: state.favorites.filter((id) => id !== `preset:${editing.id}`) }) : undefined} />}
  </section>;
}
