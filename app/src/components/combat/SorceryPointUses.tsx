import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import { knownCastMetamagic, knowsEmpoweredSpell, knowsSeekingSpell } from '../../../shared/spell-metamagic';
import { buildCombatActions } from '../../lib/combat-presets';
import { combatSpellMethods } from '../../lib/combat-costs';
import { combatInput, combatButton } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onChoose: (actionId: string) => void };
const pointAbilities = new Set(['bend-luck', 'hound-of-ill-omen', 'umbral-form', 'draconic-presence', 'bastion-of-law', 'revelation-in-flesh', 'trance-of-order', 'clockwork-cavalcade', 'warping-implosion', 'magical-guidance']);

export function SorceryPointUses({ character, zh, busy, onChoose }: Props) {
  const [choice, setChoice] = useState('');
  const l = (cn: string, en: string) => zh ? cn : en;
  const actions = buildCombatActions(character);
  const metamagic = knownCastMetamagic(character).length > 0 || knowsEmpoweredSpell(character) || knowsSeekingSpell(character);
  const groups = [
    { label: l('法术位转换', 'Slot conversion'), actions: actions.filter(action => ['create-spell-slot', 'convert-spell-slot'].includes(action.classAbility ?? '')) },
    { label: l('施法与超魔', 'Casting & Metamagic'), actions: actions.filter(action => action.spell && (metamagic || combatSpellMethods(character, action.spell.spell_id, action.spell.level ?? 0).some(method => method.psionicSorcery || method.shadowDarkness))) },
    { label: l('职业能力', 'Class abilities'), actions: actions.filter(action => pointAbilities.has(action.classAbility ?? '')) },
  ].filter(group => group.actions.length);
  const selected = groups.flatMap(group => group.actions).find(action => action.id === choice);
  return <div data-testid="sorcery-point-uses" className="w-full min-w-0 space-y-2">
    <label className="block space-y-1"><span className="font-semibold">{l('术法点用途', 'Use sorcery points for')}</span><select className={combatInput} aria-label={l('术法点用途', 'Use sorcery points for')} value={selected ? choice : ''} disabled={busy} onChange={event => setChoice(event.target.value)}>
      <option value="">{l('选择具体用途', 'Choose a use')}</option>
      {groups.map(group => <optgroup key={group.label} label={group.label}>{group.actions.map(action => <option key={action.id} value={action.id} disabled={action.unavailable}>{zh ? action.name : action.nameEn}</option>)}</optgroup>)}
    </select></label>
    <p className="text-xs leading-5 text-muted-foreground">{l('选择用途后打开对应操作，术法点随施法、转换或能力一起结算，无需提前扣点。', 'Open the matching action. Casting, conversions and abilities settle their point costs automatically.')}</p>
    {selected?.spell && <p className="text-xs text-muted-foreground">{l('在施法气泡选择“本次超魔”或术法点施法方式；强效、追踪在掷骰记录中使用。', 'Choose Metamagic or a point-based casting method in the spell popup. Empowered and Seeking are used in roll records.')}</p>}
    <button type="button" className={combatButton} disabled={busy || !selected || selected.unavailable} onClick={() => { if (selected) onChoose(selected.id); }}>{l('打开对应操作', 'Open action')}</button>
    {!groups.length && <p className="text-xs">{l('当前没有可联动的用途，请在角色编辑中检查职业特性与超魔选择。', 'No linked uses are available. Check class features and Metamagic choices in the character editor.')}</p>}
  </div>;
}
