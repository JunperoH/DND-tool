import type { CharacterRecord } from '../shared/character-document.js';
import type { CombatState } from '../shared/combat.js';
import { classLevel } from '../shared/combat-character.js';
import {
  infusionBaseCapacity, infusionCapacity, infusionFeatureId, infusionMinimumLevel,
  infusionNames, infusionReplacementIds, infusionTargets, knownInfusions, planInfusion,
} from '../shared/artificer-infusions.js';
import { armorInfusionItem } from '../shared/armor-infusions.js';
import { cannotAct } from '../shared/conditions.js';
import {
  attunementCapacity, HELM_AWARENESS, presentInfusion, requiresInfusionAttunement, trackedAttunementCount, WINDING_BOOTS,
} from '../shared/infusion-attunement.js';
import { infusionKinds } from '../shared/infusion-state.js';
import { inventoryItemKey } from '../shared/inventory-identity.js';
import { mindSharpenerIssue, wornMindSharpeners } from '../shared/mind-sharpener.js';
import { CharacterRuntimeError } from '../shared/character-runtime.js';

type ConcentrationCheck = CombatState['classState']['concentrationChecks'][number];

export function desktopInfusions(character: CharacterRecord, combat: CombatState) {
  const level = classLevel(character, 'artificer');
  if (level < 2) return undefined;
  const learned = knownInfusions(character);
  const state = combat.classState.artificer.infusions;
  const originalForm = !combat.classState.druid.shape && !combat.classState.polymorph;
  const canAct = !cannotAct(character, combat);
  const canInfuse = !!state.restId && canAct && originalForm;
  const currentItems = new Set(character.inventory.flatMap((item, index) =>
    item.quantity > 0 ? [inventoryItemKey(item, index)] : []));
  const bonds = new Set(state.attunement.bonds.map(row => row.infusionId));
  const rest = state.attunement.rest;
  return {
    state, names: infusionNames, canInfuse, originalForm, canAct,
    capacity: infusionCapacity(character), baseCapacity: infusionBaseCapacity(character),
    attunementCapacity: attunementCapacity(character), trackedAttunements: trackedAttunementCount(combat),
    bindings: state.items.map(binding => {
      const present = presentInfusion(character, combat, binding.id);
      return {
        ...binding, carried: currentItems.has(binding.itemKey), accessible: !!present,
        armorSlot: armorInfusionItem(character, combat, binding), equipped: !!present?.item.is_equipped,
        canAttune: requiresInfusionAttunement(binding.kind), attuned: bonds.has(binding.id),
        restId: canAct && present && rest?.eligible.includes(binding.id) ? rest.id : undefined,
      };
    }),
    known: infusionKinds.filter(kind => learned.has(infusionFeatureId(kind)) && level >= infusionMinimumLevel(kind)).map(kind => ({
      id: kind, name: infusionNames[kind][0], requiresAttunement: requiresInfusionAttunement(kind),
      items: infusionTargets(character, combat, kind).map(({item, ...target}) => {
        const endedIds = infusionReplacementIds(character, combat, kind, target);
        const tinkered = combat.classState.artificer.tinkering.objects.some(row => row.itemKey === target.itemKey);
        let allowed = canInfuse && !tinkered;
        if (allowed) {
          try {
            planInfusion(character, combat, {
              ability: 'infuse-item', kind, itemKey: target.itemKey, component: target.component,
              restId: state.restId!, nonmagical: true, touched: true, endedIds,
              ...(kind === HELM_AWARENESS ? {helmetConfirmed:true} : kind === WINDING_BOOTS ? {bootsConfirmed:true} : {}),
            });
          } catch (error) {
            if (!(error instanceof CharacterRuntimeError)) throw error;
            allowed = false;
          }
        }
        return {...target, quantity: item.quantity, endedIds, allowed, tinkered,
          trackedAttunements: trackedAttunementCount(combat, endedIds)};
      }),
    })),
  };
}

export function desktopMindSharpener(character: CharacterRecord, combat: CombatState, check?: ConcentrationCheck) {
  const state = combat.classState.artificer.infusions;
  const known = knownInfusions(character).has(infusionFeatureId('mind-sharpener'));
  const bindings = state.items.filter(item => item.kind === 'mind-sharpener' && item.expiresIn !== 0);
  if (!known && !bindings.length && !check?.result?.mindSharpener) return undefined;
  const worn = new Set(wornMindSharpeners(character, combat).map(item => item.id));
  const decision = check?.status === 'decision' && check.result;
  const dawnEvent = combat.classState.events.find(event => event.nameEn === 'Infusion dawn recovery');
  const dawnRoll = dawnEvent && combat.history.find(roll => roll.id === dawnEvent.id);
  return {
    known,
    items: bindings.map(item => ({
      id: item.id, name: item.name, charges: item.charges ?? 0, worn: worn.has(item.id),
      issue: check && check.result?.mindSharpener?.infusionId !== item.id
        ? mindSharpenerIssue(character, combat, check, item.id) : 'failed-save',
    })),
    check: decision ? {id: check.id, resultId: decision.id, total: decision.total, dc: check.dc} : undefined,
    receipt: check?.result?.mindSharpener,
    dawn: state.dawn,
    lastDawn: dawnEvent && { id: dawnEvent.id, summary: dawnEvent.summary, rows: dawnRoll?.rows ?? [] },
  };
}
