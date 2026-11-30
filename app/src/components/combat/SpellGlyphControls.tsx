import { useState } from 'react';
import type { z } from 'zod';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { damageLabels } from '../../../shared/combat-rolls';
import type { spellGlyphRecordSchema } from '../../../shared/spell-glyph-record';
import { spellGlyphPlacementKind, type GlyphFormation } from '../../../shared/spell-glyph-placement';
import type { SpellCastRecord } from '../../../shared/spell-cast-state';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';
import { DemonWardFields } from './SpellSummonControls';
import { isDemonSpell } from '../../../shared/spell-summon-state';
import { DevilPositionFields } from './SpellDevilControls';
import { devilPlacement, emptyDevilPosition, emptyDemonWard, wardChoice, wardReady } from './summon-placement';

const placedNames = {
  summon: ['召唤生物', 'Summoned creatures'],
  trap: ['陷阱', 'Trap'],
  guardian: ['守卫', 'Guardian'],
  weapon: ['法术武器', 'Spell weapon'],
  hazard: ['危险造物', 'Hazard'],
};
const challengeLabel = (value: number) => value < 1 ? `1/${1 / value}` : String(value);

function summonFormationText(formation: GlyphFormation, zh: boolean) {
  return `${formation.die ? `1d6 = ${formation.die} · ` : ''}${zh ? `召唤 ${formation.count} 个` : `Summon ${formation.count}`} · CR ≤ ${challengeLabel(formation.challenge)}`;
}

export function GlyphReleasePlacement({release, zh}: {release: NonNullable<SpellCastRecord['glyphRelease']>; zh: boolean}) {
  const place = release.placement;
  if (!place) return null;
  return <p data-testid="glyph-placement-receipt">
    {placedNames[place.kind][zh ? 0 : 1]} · {place.location}
    {place.summoned && ` · ${place.summoned} · ${zh ? '攻击目标' : 'Attack target'} ${release.target}`}
    {place.formation && ` · ${summonFormationText(place.formation, zh)}`}
  </p>;
}

export function SpellGlyphResult({record, character, zh, busy, onAction}: {record: z.infer<typeof spellGlyphRecordSchema>; character: CharacterRecord;
  zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>}) {
  const [confirm, setConfirm] = useState(false);
  const [target, setTarget] = useState('');
  const [inside, setInside] = useState(true);
  const [others, setOthers] = useState<string[]>([]);
  const [place, setPlace] = useState('');
  const [nearest, setNearest] = useState(false);
  const [summoned, setSummoned] = useState('');
  const [ward, setWard] = useState(emptyDemonWard);
  const [devilDraft, setDevilDraft] = useState(emptyDevilPosition);
  const resolution = useCombatResolution(character, busy, onAction);
  const l = (cn: string, en: string) => zh ? cn : en;
  const {cast, inscription, savedSpell, state} = record;
  const placementKind = spellGlyphPlacementKind(savedSpell?.spellId);
  const devil = savedSpell?.spellId === 'infernal-calling';
  const devilLimit = state.phase === 'awaiting-placement' ? state.formation?.challenge ?? 0 : 0;
  const devilChoice = devil ? devilPlacement(devilDraft, devilLimit) : undefined;
  const area = !placementKind && (inscription.kind === 'runes' || savedSpell?.targeting === 'area');
  const affected = placementKind ? [] : [target && (!area || inside) ? target.trim() : '', ...others.map(name => name.trim())].filter(Boolean);
  const distinct = affected.length === new Set(affected.map(name => name.toLowerCase())).size;
  const end = (reason: 'moved' | 'dispelled') => void resolution.run({ability: 'spell-glyph-end', castId: cast.id, reason, confirmed: true});
  return <section className="space-y-2 rounded border border-border p-2" data-testid="glyph-result">
    <h4 className="font-semibold">{inscription.kind === 'runes' ? `${l('爆炸符文', 'Explosive runes')} · ${damageLabels[inscription.damageType][zh ? 0 : 1]}`
      : `${l('储存法术', 'Stored spell')} · ${zh ? savedSpell?.name : savedSpell?.nameEn} · ${savedSpell?.slotLevel}`}</h4>
    <p>{inscription.medium === 'object' ? l('可闭合物件', 'Closable object') : l('表面', 'Surface')} · {inscription.location}</p>
    {savedSpell && <p>{l(`储存时另消耗 ${savedSpell.slotLevel} 环法术位`, `Storage spent an additional level ${savedSpell.slotLevel} slot`)}</p>}
    <p>{l('触发条件', 'Trigger')} · {inscription.trigger}</p>
    {state.phase === 'inscribed' ? <>
      <label className="block">{l('触发生物', 'Triggering creature')}<input className={combatInput} maxLength={100} value={target} onChange={event => setTarget(event.target.value)} /></label>
      {placementKind && <p>{l('触发后登记效果最靠近触发者的合法位置。', 'After triggering, place the effect at the nearest legal position to the triggering creature.')}</p>}
      {area && <>
        <p>{inscription.kind === 'runes' ? l('登记刻纹周围 20 尺半径内的受影响生物。', 'List creatures affected within 20 feet of the glyph.')
          : l('区域以触发生物为中心。登记实际受到储存法术影响的生物。', 'Center the area on the triggering creature. List the creatures affected by the stored spell.')}</p>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={inside} onChange={event => setInside(event.target.checked)} />{l('触发生物也受到影响', 'The triggering creature is affected')}</label>
        {others.map((name, index) => <label className="block" key={index}>{l(`其他目标 ${index + 1}`, `Other target ${index + 1}`)}
          <input className={combatInput} maxLength={100} value={name} onChange={event => setOthers(current => current.map((name, i) => i === index ? event.target.value : name))} />
        </label>)}
        <button className={combatButton} disabled={busy || others.length >= 39} onClick={() => setOthers(current => [...current, ''])}>{l('添加受影响生物', 'Add affected creature')}</button>
      </>}
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} />{l('确认刻画时设定的条件已实际发生', 'Confirm the inscribed trigger occurred')}</label>
      <div className="flex flex-wrap gap-2">
        <button className={combatPrimary} disabled={busy || !confirm || !target.trim() || !distinct} onClick={() => void resolution.run({ability: 'spell-glyph-trigger', castId: cast.id, target: target.trim(), affected, triggerOccurred: true})}>{l('触发刻纹', 'Trigger glyph')}</button>
        {inscription.medium === 'object' && <button className={combatButton} disabled={busy} onClick={() => end('moved')}>{l('物件已移动超过 10 尺', 'Object moved over 10 feet')}</button>}
        <button className={combatButton} disabled={busy} onClick={() => end('dispelled')}>{l('刻纹已被解除', 'Glyph was dispelled')}</button>
      </div>
    </> : state.phase === 'awaiting-placement' ? <fieldset className="space-y-2" disabled={busy} data-testid="glyph-placement">
      <legend className="font-semibold">{l('放置刻纹效果', 'Place the glyph effect')}</legend>
      <p>{l('触发生物', 'Triggering creature')} · {state.target}</p>
      {state.formation && <p data-testid="glyph-formation">{summonFormationText(state.formation, zh)}</p>}
      {state.kind === 'summon' && <label className="block">{l('主持人确认的生物或群组', 'GM-confirmed creature or group')}
        <input className={combatInput} maxLength={100} value={summoned} onChange={event => setSummoned(event.target.value)} />
      </label>}
      <label className="block">{l('放置位置', 'Placement position')}
        <input className={combatInput} maxLength={120} value={place} onChange={event => {setPlace(event.target.value); setNearest(false);}} />
      </label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={nearest} onChange={event => setNearest(event.target.checked)} />
        {l('确认这是最靠近触发者的合法位置', 'Confirm this is the closest legal position to the triggering creature')}
      </label>
      {savedSpell && isDemonSpell(savedSpell.spellId) && <DemonWardFields zh={zh} value={ward} onChange={setWard} />}
      {devil && <DevilPositionFields limit={devilLimit} zh={zh} value={devilDraft} onChange={setDevilDraft} />}
      <button className={combatPrimary} disabled={!place.trim() || !nearest || !wardReady(ward) || devil && !devilChoice || state.kind === 'summon' && !summoned.trim()}
        onClick={() => void resolution.run({ability: 'spell-glyph-place', castId: cast.id,
          placement: {location: place.trim(), nearestConfirmed: true, ward: wardChoice(ward), devil: devilChoice, ...(state.kind === 'summon' ? {summoned: summoned.trim()} : {})}})}>
        {l('确认放置', 'Confirm placement')}
      </button>
    </fieldset> : <>
      <p>{state.phase === 'ended' ? l('刻纹已结束', 'Glyph ended') : `${l('已触发', 'Triggered')} · ${state.target}`}</p>
      {state.phase === 'triggered' && state.remainingSeconds !== undefined && <p>{state.remainingSeconds ? l(`储存法术还剩 ${state.remainingSeconds} 秒`, `Stored spell: ${state.remainingSeconds} seconds remaining`) : l('储存法术持续时间已结束', 'Stored spell duration ended')}</p>}
      {state.phase === 'triggered' && !!state.remainingSeconds && <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability: 'spell-glyph-time', castId: cast.id, seconds: state.remainingSeconds!, elapsedConfirmed: true})}>{l('剩余时间已过', 'Remaining time elapsed')}</button>}
      <button className={combatButton} disabled={busy || state.phase === 'triggered' && !!state.remainingSeconds} onClick={() => void resolution.run({ability: 'spell-glyph-close', castId: cast.id, resolvedOrCancelled: true})}>{l('关闭刻纹记录', 'Close glyph record')}</button>
    </>}
    {resolution.error && <p role="alert">{l('刻纹未更新，请核对记录后重试。', 'Glyph was not updated. Check the record and retry.')}</p>}
  </section>;
}
