import type { CharacterRecord } from '../../shared/character-document';
import { automaticSpellDamage } from '../../shared/spell-damage-source';
import { castingSources, isUnpreparedSpell, unavailableArtificerCantrip } from '../../shared/spell-source';
import { isWizardPrepared } from '../../shared/wizard-spells';
import { isArtificerPrepared } from '../../shared/artificer-preparation';
import { spellCastingSaveDC, spellSavingThrow } from '../../shared/spell-save-rules';
import { damageLabels, partFormula, signed, type CombatAction } from './combat-presets';
import { combatResource, combatSpellMethods, combatSlotLabel, combatSlotAvailability } from './combat-costs';
import { localizeSpellDuration, localizeSpellRange } from './spell-presentation';
import { readCombatState } from '../../shared/combat';
import { planWeaponRoll } from '../../shared/weapon-combat';

const abilityNames: Record<string, string> = { str: '力量', dex: '敏捷', con: '体质', int: '智力', wis: '感知', cha: '魅力' };

/** A read-only, base-level preview. Execution controls resolve chosen sources and modifiers. */
export function combatActionSummary(action: CombatAction, character: CharacterRecord, zh: boolean) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const spell = action.spell;
  const sources = spell ? castingSources(character, spell) : [];
  const dcs = [...new Set(sources.map(source => spellCastingSaveDC(character, source)?.dc).filter((dc): dc is number => dc !== undefined))];
  const save = spell ? spellSavingThrow(spell) : null;
  const definition = spell ? automaticSpellDamage(spell, spell.level ?? 0, character.level) : null;
  let weaponPlan: ReturnType<typeof planWeaponRoll> | undefined;
  if (action.weapon) {
    try {
      weaponPlan = planWeaponRoll(character, readCombatState(character.combat_state_json), action.weapon, {
        ability: 'weapon-roll', weaponId: action.weapon.id, presetId: action.preset?.id, kind: 'attack',
        options: action.preset?.weaponOptions ?? {}, enabledParts: action.preset?.enabledParts ?? [],
      });
    } catch { /* Keep source metadata available when a current combat condition blocks planning. */ }
  }
  const attack = weaponPlan?.attackBonus ?? action.attackBonus ?? (definition?.kind === 'attack' && dcs.length === 1 ? dcs[0] - 8 : undefined);
  const saveAbility = action.save?.ability ?? save?.ability;
  const saveDc = action.save?.dc ?? save?.fixedDc ?? (dcs.length === 1 ? dcs[0] : undefined);
  const roll = attack !== undefined ? l(`命中 ${signed(attack)}`, `Attack ${signed(attack)}`)
    : saveAbility && saveDc !== undefined ? `${zh ? abilityNames[saveAbility] : saveAbility.toUpperCase()} DC ${saveDc}`
    : dcs.length > 1 && (definition?.kind === 'attack' || save) ? l('按施法来源计算', 'Depends on casting source') : '';
  const tier = character.level >= 17 ? 4 : character.level >= 11 ? 3 : character.level >= 5 ? 2 : 1;
  const baseParts = (weaponPlan?.parts ?? action.parts).filter(part => !part.optional && part.enabled);
  const beams = action.beams > 1 ? action.beams : definition?.scale === 'beams' ? tier : spell?.spell_id === 'scorching-ray' ? 3 : 1;
  const damage = baseParts.length ? baseParts.map(part => `${partFormula(part, character)} ${damageLabels[part.damageType]?.[zh ? 0 : 1] || part.damageType}`).join(' + ')
    : definition ? [{ ...definition, count: definition.count * (definition.scale === 'cantrip' ? tier : 1) }, ...(definition.extraParts ?? [])]
      .map(part => `${part.count}d${part.sides}${'bonus' in part && typeof part.bonus === 'number' && part.bonus ? ` ${signed(part.bonus)}` : ''} ${damageLabels[part.type]?.[zh ? 0 : 1] || part.type}`).join(' + ') : '';
  const resource = combatResource(character, action);
  const methods = spell ? combatSpellMethods(character, spell.spell_id, spell.level ?? 0) : [];
  const regular = methods.filter(method => !method.pact && !method.created && !method.wizardCasting && !method.psionicSorcery && !method.shadowDarkness);
  const costs = [
    ...(regular.length ? [l('普通位', 'Slots') + ` ${regular.reduce((sum, method) => sum + method.remaining, 0)}/${regular.reduce((sum, method) => sum + method.total, 0)}`] : []),
    ...methods.filter(method => !regular.includes(method)).map(method => `${combatSlotLabel(method, zh)}${method.pact || method.created ? l(`（${method.level}环）`, ` (L${method.level})`) : ''} ${combatSlotAvailability(method, zh)}`),
  ];
  const unprepared = !!spell?.level && sources.length > 0 && sources.every(source => source === 'wizard' ? !isWizardPrepared(character, spell.spell_id, source)
    : source === 'artificer' ? !isArtificerPrepared(character, spell.spell_id) : isUnpreparedSpell(spell, source));
  const availability = action.unavailable || (spell && unavailableArtificerCantrip(character, spell)) ? l('来源已失效', 'Source unavailable')
    : unprepared ? l('未准备', 'Not prepared') : '';
  const cost = !spell ? resource ? l(`剩余 ${resource.remaining}/${resource.max} 次`, `${resource.remaining}/${resource.max} uses`) : ''
    : !spell.level ? l('戏法 · 无法术位消耗', 'Cantrip · no slot')
    : spell.casting_origin === 'feature' && !spell.spellcasting_source ? l('特性施法 · 查看来源消耗', 'Feature spell · check source cost')
    : costs.length ? costs.join(' · ') : l('无可用法术位', 'No eligible slots');
  return {
    timing: ({ action: l('动作', 'Action'), bonus: l('附赠动作', 'Bonus action'), reaction: l('反应', 'Reaction'), other: l('其他／特性', 'Other / feature') })[action.category],
    range: localizeSpellRange(action.range, zh ? 'zh' : 'en'), roll,
    damage: damage ? `${beams > 1 ? `${beams} × ` : ''}${damage}` : '',
    duration: spell ? localizeSpellDuration(spell.duration, zh ? 'zh' : 'en') : '',
    concentration: !!spell?.concentration, cost, availability,
  };
}
