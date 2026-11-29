import {attackNatural} from './attack-d20.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import type { CharacterRuntimeState } from './character-runtime.js';
import { CharacterRuntimeError } from './character-runtime.js';
import type { EquipmentData } from '../src/engine/types.js';
import { pendingGuardian } from './perfected-guardian.js';
import { armorWeaponById } from './armor-model.js';
import { UNARMED_STRIKE, unarmedStrike } from './martial-arts.js';
import { resolveWeaponRoll, weaponRollSelectionSchema } from './weapon-combat.js';

export const guardianStrikeSchema = z.object({ability:z.literal('guardian-strike'),pullId:z.string().uuid(),kind:z.enum(['attack','damage','miss']),weapon:weaponRollSelectionSchema});
export function resolveGuardianStrike(c: CharacterRecord, combat: CombatState, runtime: CharacterRuntimeState, input: z.input<typeof guardianStrikeSchema>, id: string, die: (sides:number)=>number, equipment?: (id:string)=>EquipmentData|null) {
  const choice = guardianStrikeSchema.parse(input), r = pendingGuardian(c,combat,choice.pullId);
  if (r.status !== 'attack' || !r.movement || r.movement.remaining > 5 || r.movement.distance <= 0) throw new CharacterRuntimeError('Pull the target into a space within 5 ft before this attack');
  if (r.damageId || (choice.kind === 'attack' ? r.attackId : !r.attackId)) throw new CharacterRuntimeError('Resolve only the single attack granted by this reaction');
  if (r.weaponId && r.weaponId !== choice.weapon.weaponId) throw new CharacterRuntimeError('Keep the weapon used for this reaction attack');
  const source = choice.weapon.weaponId === UNARMED_STRIKE ? unarmedStrike : armorWeaponById(choice.weapon.weaponId) ?? equipment?.(choice.weapon.weaponId);
  if (!source) throw new CharacterRuntimeError('Choose an available melee weapon');
  if (choice.weapon.options.offhand || choice.weapon.options.flourish || choice.weapon.bard?.attackAction || choice.weapon.options.delivery === 'ranged') throw new CharacterRuntimeError('This is one melee weapon attack, not an Attack action or bonus attack');
  const weapon = {...choice.weapon,kind:choice.kind === 'attack' ? 'attack' as const : 'damage' as const, options:{...choice.weapon.options,delivery:'melee' as const},
    attackId:undefined,context:{...choice.weapon.context,attackTarget:{target:r.target,creature:true}}};
  if (choice.weapon.context.attackTarget && (choice.weapon.context.attackTarget.target !== r.target || !choice.weapon.context.attackTarget.creature)) throw new CharacterRuntimeError('Keep the pulled creature as the attack target');
  if (choice.kind === 'miss') {
    if (r.outcome === 'critical') throw new CharacterRuntimeError('A natural 20 is a critical hit');
    r.status = 'finished'; r.outcome = 'miss'; r.damageId = id;
    return {runtime,summary:`${r.target}：反应攻击未命中；不造成伤害`,summaryEn:`${r.target}: reaction attack missed; no damage`};
  }
  if (choice.kind === 'damage') {
    const attack = combat.history.find(record => record.id === r.attackId && record.kind === 'attack');
    const sourceId = weapon.presetId ? `preset:${weapon.presetId}` : `weapon:${weapon.weaponId}`;
    if (!attack || attack.sourceActionId !== sourceId) throw new CharacterRuntimeError('Resolve the original Guardian weapon and preset');
    if (!weapon.hit || r.outcome === 'miss' || (r.outcome === 'critical' && !weapon.options.critical))
      throw new CharacterRuntimeError('Confirm the Guardian hit; natural 1 misses and natural 20 is critical');
  }
  const record = resolveWeaponRoll(c,runtime,combat,source,weapon,id,die,equipment,undefined,r.attackId,r.id);
  record.record.weaponSequence = {id:r.id,source:'guardian',index:0};
  if (choice.kind === 'damage' && r.attackId) record.record.weaponDamageOf = r.attackId;
  if (choice.kind === 'attack') {
    r.attackId = id; r.weaponId = source.id; r.attackTotal = record.record.total;
    const natural = attackNatural(record.record);
    r.outcome = natural === 20 ? 'critical' : natural === 1 ? 'miss' : 'pending';
  } else {r.damageTotal = record.record.total; r.damageId = id; r.status = 'finished'; r.outcome = weapon.options.critical ? 'critical' : 'hit';}
  return {runtime:record.runtime,summary:`${r.target}：同一次反应的${choice.kind==='attack'?'命中':'伤害'} ${record.record.total}${record.bard.summary ? '；'+record.bard.summary : ''}${record.stun ? '；'+record.stun.summary : ''}`,
    summaryEn:`${r.target}: ${choice.kind==='attack'?'attack':'damage'} ${record.record.total} as part of the same reaction${record.bard.summaryEn ? '; '+record.bard.summaryEn : ''}${record.stun ? '; '+record.stun.summaryEn : ''}`};
}
