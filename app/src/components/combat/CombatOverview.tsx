import { Activity, ChevronDown, ChevronRight, Focus, Footprints, HeartPulse, Shield, Swords } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CombatState } from '../../../shared/combat';
import { pendingConcentrationCheck } from '../../../shared/concentration-checks';
import { activeConditions } from '../../../shared/conditions';
import { conditionLabels } from '../../../shared/effect-state';
import { MAJESTY_FOCUS } from '../../../shared/glamour-state';
import { FAVORED_FOE } from '../../../shared/ranger-feature-choice';

export type CombatVitals = { hp: number; maxHp: number | null; tempHp: number; armorClass: number | null; initiative: number | null; speed: number | null; speedDetail?: string; lifeStatus: string };

export function CombatOverview({ character, state, vitals, zh, onNavigate, onInitiative, healthActions, tempHpActions, saves }: {
  character: CharacterRecord; state: CombatState; vitals: CombatVitals; zh: boolean; onNavigate: (target: string) => void; onInitiative: () => void;
  healthActions: ReactNode; tempHpActions: ReactNode; saves: ReactNode;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const [tempExpanded, setTempExpanded] = useState(false);
  const spell = character.spells.find(entry => entry.spell_id === state.concentration);
  const concentration = state.concentration === MAJESTY_FOCUS ? l('统御光环', 'Mantle of Majesty')
    : state.concentration === FAVORED_FOE ? l('宿怨', 'Favored Foe')
    : spell ? (zh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh)
    : state.concentration ? l('已有专注，查看追踪', 'Active; view tracker') : l('未专注', 'None');
  const pending = pendingConcentrationCheck(state);
  const conditions = [...activeConditions(character, state)];
  const healthRatio = vitals.maxHp ? Math.min(1, Math.max(0, vitals.hp / vitals.maxHp)) : 0;
  const conditionText = conditions.map(condition => conditionLabels[condition][zh ? 0 : 1]).join(' · ');
  return <section className="v3-overview" aria-label={l('角色状态摘要', 'Character overview')} data-testid="combat-overview">
    <div className="v3-vitals">
      <div className="v3-health-card">
        <div className="v3-vital v3-vital-hp" data-low={healthRatio <= .25 || undefined}>
          <span><HeartPulse aria-hidden="true" />{l('生命', 'HP')}</span>
          <strong aria-live="polite"><span data-testid="hp-current">{vitals.hp}</span><small> / {vitals.maxHp ?? '—'}</small>{!healthActions && vitals.tempHp > 0 && <small className="v3-temp"> +{vitals.tempHp} {l('临时', 'temp')}</small>}</strong>
          <p data-testid="life-status" aria-live="polite" className="sr-only">{vitals.lifeStatus}</p>
          <meter aria-label={vitals.lifeStatus} min={0} max={1} value={healthRatio} />
        </div>
        {healthActions && <div className="v3-health-controls">
          {healthActions}
          <div className="v3-temp-actions" data-expanded={tempExpanded || undefined} role="group" aria-label={l('临时生命', 'Temporary HP')}>
            <div className="v3-temp-balance">
              <span>{l('临时生命', 'Temp HP')}</span>
              <strong data-testid="hp-temp" aria-live="polite">{vitals.tempHp}</strong>
              <button type="button" className="v3-temp-toggle" aria-expanded={tempExpanded} aria-controls="temporary-hp-controls"
                aria-label={l('调整临时生命', 'Adjust temporary HP')} onClick={() => setTempExpanded(open => !open)}>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
            </div>
            <div className="v3-temp-edit" id="temporary-hp-controls">{tempHpActions}</div>
          </div>
        </div>}
      </div>
      <div className="v3-other-vitals">
        <div className="v3-vital"><span><Shield />{l('护甲', 'AC')}</span><strong data-testid="stat-armorClass">{vitals.armorClass ?? '—'}</strong></div>
        <button type="button" className="v3-vital v3-vital-roll" data-testid="open-initiative" onClick={onInitiative}>
          <span><Swords aria-hidden="true" />{l('先攻', 'Initiative')}<ChevronRight className="v3-vital-arrow" aria-hidden="true" /></span>
          <strong>{vitals.initiative === null ? '—' : `${vitals.initiative >= 0 ? '+' : ''}${vitals.initiative}`}</strong>
        </button>
        <div className="v3-vital"><span><Footprints />{l('速度', 'Speed')}</span><strong>{vitals.speed ?? '—'} <small>ft</small></strong>{vitals.speedDetail && <small>{vitals.speedDetail}</small>}</div>
        <a href="#combat-concentration" className="v3-vital v3-vital-text" onClick={event => { event.preventDefault(); onNavigate('combat-concentration'); }}><span><Focus aria-hidden="true" />{l('专注', 'Concentration')}<ChevronRight className="v3-vital-arrow" aria-hidden="true" /></span><strong>{concentration}</strong></a>
        <a href="#combat-effects" className="v3-vital v3-vital-text" onClick={event => { event.preventDefault(); onNavigate('combat-effects'); }}><span><Activity aria-hidden="true" />{l('状态', 'Conditions')}<ChevronRight className="v3-vital-arrow" aria-hidden="true" /></span><strong>{conditionText || l('无异常', 'None')}</strong></a>
      </div>
      <div className="v3-overview-actions">{saves}</div>
    </div>
    {pending && <button type="button" data-testid="pending-concentration-badge" onClick={() => onNavigate('combat-concentration')}>{l('待处理专注豁免', 'Concentration save pending')} · DC {pending.dc} <ChevronRight size={16} aria-hidden="true" /></button>}
  </section>;
}
