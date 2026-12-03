import { hasSongOfRest, songOfRestDie } from '../shared/bard-rest.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { characterLifeStatus, type CharacterResourceState, type HitDicePools } from '../shared/character-runtime.js';
import { readCombatState } from '../shared/combat.js';
import { classLevel, combatAbilityModifier, parseCombatJson } from '../shared/combat-character.js';
import { activeConditions, cannotAct } from '../shared/conditions.js';
import { defensiveFieldLimit } from '../shared/defensive-field.js';
import { projectDruidCharacter } from '../shared/druid-view.js';
import { shortRestSorceryRecovery } from '../shared/sorcerer-combat.js';
import { ownsArcaneRecovery } from '../shared/wizard-recovery.js';
import { ownsWizardTalent } from '../shared/wizard-spells.js';
import { combatSlotLabel, combatSlots } from '../src/lib/combat-costs.js';

export function desktopRest(source: CharacterRecord) {
  const combat = readCombatState(source.combat_state_json);
  const {shape} = combat.classState.druid;
  const {polymorph, wizard, wizardSpells} = combat.classState;
  const body = projectDruidCharacter(source);
  // Polymorph ends before a long rest finishes. A sufficiently long Wild Shape can remain.
  const staysShaped = !!shape && shape.remainingSeconds > 28800;
  const base = polymorph ? {
    ...source, combat_state_json: JSON.stringify({...combat, classState: {...combat.classState, polymorph: undefined}}),
  } : source;
  const recoveryBody = staysShaped ? projectDruidCharacter(base) : base;
  const classes = new Map(source.classes.map(row => [row.class_id, row]));
  const poolNames = (id: string) => {
    const form = id.startsWith('wild-shape:') ? shape?.form : id.startsWith('polymorph:') ? polymorph?.form : undefined;
    if (form) return {name: form.name, nameEn: form.nameEn};
    const cls = classes.get(id);
    return {name: cls?.class_name_zh ?? cls?.class_name_en ?? id, nameEn: cls?.class_name_en ?? cls?.class_name_zh ?? id};
  };
  const dice = (character: CharacterRecord) => {
    const pools = Object.entries(parseCombatJson<HitDicePools>(character.hit_dice_pools_json, {}))
      .map(([id, pool]) => ({id, ...poolNames(id), ...pool}));
    const used = character.hit_dice_used;
    const accounted = pools.reduce((total, pool) => total + pool.used, 0);
    return {pools, used, unallocated: pools.length > 0 && accounted !== used,
      remaining: pools.length ? pools.reduce((total, pool) => total + Math.max(0, pool.total - pool.used), 0)
        : Math.max(0, character.level - used),
      total: pools.length ? pools.reduce((total, pool) => total + pool.total, 0) : character.level};
  };
  const resources = parseCombatJson<Record<string, CharacterResourceState>>(source.feature_resources_json, {});
  return {
    revision: source.revision,
    life: characterLifeStatus(body.current_hp ?? 0, body.death_save_failures, body.life_status),
    current: dice(body), recovery: dice(recoveryBody),
    budget: Math.max(1, Math.floor((staysShaped ? shape.form.hitDice.count : source.level) / 2)),
    form: staysShaped && polymorph ? 'underlying' : staysShaped ? 'remains' : shape || polymorph ? 'expires' : undefined,
    con: combatAbilityModifier(body, 'con'),
    legacyDie: (classes.get(source.class_id ?? '') ?? source.classes[0])?.hit_die,
    hp: body.current_hp, maxHp: body.max_hp, tempHp: body.temp_hp,
    focus: combat.concentration,
    effects: combat.selfEffects.map(effect => effect.id),
    resources: Object.entries(resources).filter(([, resource]) => !resource.inactive)
      .map(([id, resource]) => ({id, ...resource})),
    slots: combatSlots(source, 1).map(slot => ({...slot, label:combatSlotLabel(slot, true), labelEn:combatSlotLabel(slot, false)})),
    song: hasSongOfRest(body) ? {
      die:songOfRestDie(body),
      eligible: combat.classState.bard.hitDiceHealed && !cannotAct(body, combat) && !activeConditions(body, combat).has('deafened'),
    } : undefined,
    arcane: ownsArcaneRecovery(source) ? {
      day:wizard.day,
      budget:Math.ceil(classLevel(source, 'wizard') / 2),
      available: !cannotAct(source, combat) && wizard.arcaneUsedDay !== wizard.day,
    } : undefined,
    sorceryRecovery: shortRestSorceryRecovery(source, resources),
    defensiveField: combat.classState.artificer.arcaneArmor.fieldUsed > 0 ? defensiveFieldLimit(source) : undefined,
    signature: ownsWizardTalent(source, 'signature') && !!wizardSpells.signature,
    latestSong: combat.classState.events.find(event => event.nameEn === 'Song of Rest'),
  };
}
