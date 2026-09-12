import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { weaponOptionsSchema } from '../../../shared/combat';
import { availableDivineStrikes } from '../../../shared/cleric-weapons';
import { buildCombatActions } from '../../lib/combat-presets';
import { WeaponActionControls } from './WeaponActionControls';
import { combatInput } from './styles';

export function DivineStrikeControls(props: { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> }) {
  const { character, zh } = props;
  const domain = availableDivineStrikes(character)[0];
  const weapons = buildCombatActions(character).filter((action) => action.weapon);
  const [weaponId, setWeaponId] = useState('');
  const weapon = weapons.find((entry) => entry.id === weaponId) ?? weapons[0];
  if (!domain) return null;
  return <div className="space-y-2 text-sm" data-testid="class-controls-divine-strike">
    <p>{zh ? '选择本次命中的武器，神圣打击与基础伤害一起结算。也可在武器行直接勾选。' : 'Choose the weapon that hit to resolve Divine Strike with its damage. You can also enable it in any weapon row.'}</p>
    <label className="block space-y-1"><span>{zh ? '神圣打击武器' : 'Divine Strike weapon'}</span><select aria-label={zh ? '神圣打击武器' : 'Divine Strike weapon'} className={combatInput} value={weapon?.id ?? ''} onChange={(e) => setWeaponId(e.target.value)}>{!weapons.length && <option value="">{zh ? '没有可用武器' : 'No available weapon'}</option>}{weapons.map((entry) => <option key={entry.id} value={entry.id}>{zh ? entry.name : entry.nameEn}</option>)}</select></label>
    {weapon && <WeaponActionControls key={weapon.id} action={weapon} {...props} initialOptions={weaponOptionsSchema.parse({ divineStrike: { featureId: domain.featureId, damageType: domain.types[0] } })} />}
  </div>;
}
