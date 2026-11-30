import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CombatState } from '../../../shared/combat';
import { damageLabels } from '../../../shared/combat-rolls';
import { faithfulHoundSetupSchema, faithfulHoundSpellId } from '../../../shared/spell-faithful-hound-options';
import { glyphPreparedOptions } from '../../../shared/spell-glyph-options';
import { glyphDamageTypes, glyphInscriptionSchema } from '../../../shared/spell-glyph-state';
import { symbolEffects, symbolInscriptionSchema } from '../../../shared/spell-symbol';
import { combatSlotLabel, combatSlotPool, combatSlots, type CombatSlot } from '../../lib/combat-costs';
import { combatInput } from './styles';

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

export function useFaithfulHoundSetup(spellId: string | undefined, zh: boolean, busy: boolean) {
  const [location,setLocation] = useState(''), [password,setPassword] = useState(''), [eligible,setEligible] = useState(false);
  if (spellId !== faithfulHoundSpellId) return {blocked:false};
  const l = (cn: string, en: string) => zh ? cn : en;
  const choice = faithfulHoundSetupSchema.safeParse({location,password,eligible});
  return {blocked:!choice.success,choice:choice.data,control:<fieldset className="space-y-2" disabled={busy} data-testid="faithful-hound-setup">
    <legend className="font-semibold">{l('召唤摩登肯忠犬','Conjure Faithful Hound')}</legend>
    <label className="block">{l('忠犬出现位置','Hound position')}<input className={combatInput} maxLength={120} value={location} onChange={event => {setLocation(event.target.value); setEligible(false);}} /></label>
    <label className="block">{l('警戒口令','Watchword')}<input className={combatInput} maxLength={100} value={password} onChange={event => setPassword(event.target.value)} /></label>
    <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={eligible} onChange={event => setEligible(event.target.checked)} />{l('位置在射程内、可见且未被占据','Position is visible, unoccupied and within range')}</label>
  </fieldset>};
}

export function useSymbolInscription(spellId: string | undefined, zh: boolean, disabled: boolean) {
  const [effect, setEffect] = useState('');
  const [medium, setMedium] = useState('surface');
  const [location, setLocation] = useState('');
  const [trigger, setTrigger] = useState('');
  if (spellId !== 'symbol') return { blocked: false };
  const l = (cn: string, en: string) => zh ? cn : en;
  const choice = symbolInscriptionSchema.safeParse({effect, medium, location, trigger});
  return { blocked: !choice.success, choice: choice.data, control: <fieldset className="space-y-2" disabled={disabled} data-testid="symbol-inscription">
    <legend className="font-semibold">{l('刻画徽记', 'Inscribe a symbol')}</legend>
    <label className="block">{l('徽记效果', 'Symbol effect')}
      <select className={combatInput} value={effect} onChange={event => setEffect(event.target.value)}>
        <option value="">{l('选择徽记效果', 'Choose an effect')}</option>
        {Object.entries(symbolEffects).map(([id, row]) => <option key={id} value={id}>{row.label[zh ? 0 : 1]}</option>)}
      </select>
    </label>
    <label className="block">{l('刻画介质', 'Inscription medium')}
      <select className={combatInput} value={medium} onChange={event => setMedium(event.target.value)}>
        <option value="surface">{l('表面', 'Surface')}</option><option value="object">{l('可闭合物件', 'Closable object')}</option>
      </select>
    </label>
    <label className="block">{l('刻画位置', 'Inscription location')}
      <input className={combatInput} maxLength={120} value={location} onChange={event => setLocation(event.target.value)} />
    </label>
    <label className="block">{l('触发条件与例外', 'Trigger and exceptions')}
      <textarea className={combatInput} maxLength={240} value={trigger} onChange={event => setTrigger(event.target.value)} />
    </label>
    <p>{medium === 'object' ? l('物件移动超过 10 尺会破坏未触发的徽记。', 'Moving the object more than 10 feet breaks the dormant symbol.')
      : l('刻画范围不超过 10 尺直径。', 'The inscription covers up to 10 feet in diameter.')}</p>
  </fieldset> };
}
