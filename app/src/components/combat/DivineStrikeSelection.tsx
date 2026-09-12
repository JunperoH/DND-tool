import type { CharacterRecord } from '../../../shared/character-document';
import type { CombatState, DicePreset } from '../../../shared/combat';
import { availableDivineStrikes, divineStrikeDice, divineStrikeReady } from '../../../shared/cleric-weapons';
import { damageLabels } from '../../lib/combat-presets';
import { combatInput } from './styles';

export function DivineStrikeSelection({ character, combat, options, setOptions, creature, confirmCreature, disabled, zh }: {
  character: CharacterRecord; combat: CombatState; options: NonNullable<DicePreset['weaponOptions']>;
  setOptions: (options: NonNullable<DicePreset['weaponOptions']>) => void; creature: boolean; confirmCreature: (value: boolean) => void; disabled: boolean; zh: boolean;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const domains = availableDivineStrikes(character);
  const selected = options.divineStrike;
  const domain = domains.find((entry) => entry.featureId === selected?.featureId) ?? domains[0];
  if (!domain && !selected) return null;
  const ready = divineStrikeReady(combat);
  return <div className="space-y-2 rounded-md border border-[#d6d0c7] bg-[#faf7f0] p-3 text-sm" data-testid="divine-strike-selection">
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="shrink-0" checked={!!selected} disabled={disabled || (!selected && (!ready || !domain))} onChange={(e) => {
      setOptions({ ...options, divineStrike: e.target.checked && domain ? { featureId: domain.featureId, damageType: domain.types[0] } : undefined }); confirmCreature(false);
    }} /><span>{l('加入神圣打击', 'Add Divine Strike')} · {divineStrikeDice(character)}d8</span></label>
    <p role="status">{!combat.classState.ownTurn ? l('仅自己的回合可用。', 'Available only on your own turn.') : !ready ? l('本回合已使用；取消勾选可结算普通伤害。', 'Used this turn; uncheck to roll normal damage.') : l('自己每回合一次，随本击伤害结算。', 'Once on your turn, resolved with this hit’s damage.')}</p>
    {selected && <>
      {domain && domain.types.length > 1 ? <label className="block space-y-1"><span>{l('神圣打击伤害类型', 'Divine Strike damage type')}</span><select aria-label={l('神圣打击伤害类型', 'Divine Strike damage type')} className={combatInput} value={selected.damageType} disabled={disabled} onChange={(e) => setOptions({ ...options, divineStrike: { ...selected, damageType: e.target.value as typeof selected.damageType } })}>{domain.types.map((type) => <option key={type} value={type}>{type === 'weapon' ? l('同武器', 'Weapon type') : damageLabels[type][zh ? 0 : 1]}</option>)}</select></label>
        : <p>{selected.damageType === 'weapon' ? l('附伤沿用本次武器的伤害类型。', 'Extra damage uses this weapon’s damage type.') : damageLabels[selected.damageType][zh ? 0 : 1]}</p>}
      <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={creature} disabled={disabled || !ready} onChange={(e) => confirmCreature(e.target.checked)} /><span>{l('确认本击命中生物', 'Confirm this attack hit a creature')}</span></label>
    </>}
  </div>;
}
