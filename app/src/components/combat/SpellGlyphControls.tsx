import { useState } from 'react';
import type { z } from 'zod';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { CombatState } from '../../../shared/combat';
import { damageLabels } from '../../../shared/combat-rolls';
import { glyphDamageTypes, glyphInscriptionSchema } from '../../../shared/spell-glyph-state';
import type { spellGlyphRecordSchema } from '../../../shared/spell-glyph-record';
import { glyphPreparedOptions } from '../../../shared/spell-glyph-options';
import { spellGlyphPlacementKind, type GlyphFormation } from '../../../shared/spell-glyph-placement';
import type { SpellCastRecord } from '../../../shared/spell-cast-state';
import { combatSlotLabel, combatSlotPool, combatSlots, type CombatSlot } from '../../lib/combat-costs';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';
import { DemonWardFields, emptyDemonWard, wardChoice, wardReady } from './SpellSummonControls';
import { isDemonSpell } from '../../../shared/spell-summon-state';
import { DevilPositionFields, devilPlacement, emptyDevilPosition } from './SpellDevilControls';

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

export function useGlyphInscription(spellId: string | undefined, character: CharacterRecord, combat: CombatState, slot: CombatSlot | undefined, zh: boolean, busy: boolean) {
  const [kind, setKind] = useState('runes');
  const [medium, setMedium] = useState('surface');
  const [location, setLocation] = useState('');
  const [trigger, setTrigger] = useState('');
  const [damageType, setDamageType] = useState('');
  const [id, setId] = useState('');
  const [source, setSource] = useState('');
  const [slotId, setSlotId] = useState('');
  const [targeting, setTargeting] = useState('');
  const [eligible, setEligible] = useState(false);
  const [houndPassword,setHoundPassword] = useState('');
  if (spellId !== 'glyph-of-warding') return { blocked: false };
  const l = (cn: string, en: string) => zh ? cn : en;
  const options = glyphPreparedOptions(character, combat).flatMap(option => {
    const available = combatSlots(character, option.level, combat).filter(candidate => !!slot && candidate.level <= slot.level && candidate.remaining > Number(candidate.id === slot.id));
    return available.length ? [{...option, available}] : [];
  });
  const spell = options.find(option => option.spellId === id);
  const castingClass = spell?.sources.includes(source) ? source : spell?.sources.length === 1 ? spell.sources[0] : '';
  const storedSlot = spell?.available.find(candidate => candidate.id === slotId) ?? (spell?.available.length === 1 ? spell.available[0] : undefined);
  const targetMode = spell?.targeting.find(option => option === targeting) ?? (spell?.targeting.length === 1 ? spell.targeting[0] : '');
  const needsWatchword = spell?.spellId === 'faithful-hound';
  const choice = glyphInscriptionSchema.safeParse({kind, medium, location, trigger, damageType,
    spell: storedSlot && {spellId: id, castingClass, targeting: targetMode, slotLevel: storedSlot.level, pool: combatSlotPool(storedSlot),
      eligibleTargeting: eligible, faithfulHoundPassword: needsWatchword ? houndPassword : undefined}});
  return {blocked: !choice.success, choice: choice.data, control: <fieldset className="space-y-2" disabled={busy} data-testid="glyph-inscription">
    <legend className="font-semibold">{l('刻画守卫刻文', 'Inscribe a warding glyph')}</legend>
    <label className="block">{l('刻纹效果', 'Glyph effect')}
      <select className={combatInput} value={kind} onChange={event => setKind(event.target.value)}>
        <option value="runes">{l('爆炸符文', 'Explosive runes')}</option><option value="stored">{l('储存法术', 'Spell glyph')}</option>
      </select>
    </label>
    <label className="block">{l('刻画介质', 'Inscription medium')}
      <select className={combatInput} value={medium} onChange={event => setMedium(event.target.value)}>
        <option value="surface">{l('表面', 'Surface')}</option><option value="object">{l('可闭合物件', 'Closable object')}</option>
      </select>
    </label>
    <label className="block">{l('刻画位置', 'Inscription location')}<input className={combatInput} maxLength={120} value={location} onChange={event => setLocation(event.target.value)} /></label>
    <label className="block">{l('触发条件与例外', 'Trigger and exceptions')}<textarea className={combatInput} maxLength={240} value={trigger} onChange={event => setTrigger(event.target.value)} /></label>
    {kind === 'runes' ? <label className="block">{l('爆炸伤害类型', 'Rune damage type')}
      <select className={combatInput} value={damageType} onChange={event => setDamageType(event.target.value)}>
        <option value="">{l('选择伤害类型', 'Choose damage type')}</option>
        {glyphDamageTypes.map(type => <option key={type} value={type}>{damageLabels[type][zh ? 0 : 1]}</option>)}
      </select>
    </label> : <>
      <label className="block">{l('储存的已备法术', 'Prepared spell to store')}
        <select className={combatInput} value={spell?.spellId ?? ''} onChange={event => {setId(event.target.value); setSource(''); setSlotId(''); setTargeting(''); setEligible(false);setHoundPassword('');}}>
          <option value="">{l('选择法术', 'Choose a spell')}</option>
          {options.map(row => <option key={row.spellId} value={row.spellId}>{zh ? row.name : row.nameEn} · {row.level}</option>)}
        </select>
      </label>
      {!options.length && <p>{l('当前环位下没有可储存的已备法术或额外法术位。', 'No prepared spell with another available slot fits this glyph level.')}</p>}
      {spell && <>
        {needsWatchword && <label className="block">{l('忠犬警戒口令','Hound watchword')}<input className={combatInput} maxLength={100} value={houndPassword} onChange={event => setHoundPassword(event.target.value)} /></label>}
        <label className="block">{l('储存法术的施法职业', 'Casting class for the stored spell')}
          <select className={combatInput} value={castingClass} onChange={event => setSource(event.target.value)}>
            <option value="">{l('选择职业', 'Choose a class')}</option>{spell.sources.map(source => <option key={source} value={source}>{source}</option>)}
          </select>
        </label>
        <label className="block">{l('储存法术消耗的法术位', 'Additional slot spent to store the spell')}
          <select className={combatInput} value={storedSlot?.id ?? ''} onChange={event => setSlotId(event.target.value)}>
            <option value="">{l('选择额外消耗的法术位', 'Choose the additional slot')}</option>
            {spell.available.map(candidate => <option key={candidate.id} value={candidate.id}>{combatSlotLabel(candidate, zh)} · {candidate.level} · {candidate.remaining - Number(candidate.id === slot?.id)}/{candidate.total}</option>)}
          </select>
        </label>
        <label className="block">{l('触发时的法术目标', 'Target when triggered')}
          <select className={combatInput} value={targetMode} onChange={event => {setTargeting(event.target.value); setEligible(false);}}>
            <option value="">{l('选择目标范围', 'Choose targeting')}</option>
            {spell.targeting.map(target => <option key={target} value={target}>{
              target === 'placement' ? l('最靠近触发者的合法位置', 'Closest legal placement to the triggering creature')
                : target === 'area' ? l('以触发者为中心的区域', 'Area centered on the triggering creature') : l('触发刻纹的单个生物', 'The creature that triggered the glyph')}
            </option>)}
          </select>
        </label>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={eligible} onChange={event => setEligible(event.target.checked)} />{l('确认这个法术符合所选目标方式，并准备好施法材料', 'Confirm the spell supports these targets and its materials are ready')}</label>
      </>}
    </>}
  </fieldset>};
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
