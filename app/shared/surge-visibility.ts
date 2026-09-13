import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {activeConditions} from './conditions.js';
import {surgeSightAvailable} from './surge-sight.js';

/** A visual observation, not a grant of blindsight or permission to see through fog. */
export const surgeVisualEvidenceSchema=z.object({
 observerId:z.number().int().positive(),revision:z.number().int().min(0),
 target:z.string().trim().min(1).max(160),targetInvisible:z.boolean(),
 otherObstruction:z.boolean(),surgeSightSourceId:z.string().uuid().optional(),
 fog:z.array(z.object({castId:z.string().uuid(),location:z.string().min(1).max(160),
  relation:z.enum(['clear','observer-inside','target-inside','crosses','unknown'])})).max(40),
}).strict();
export type SurgeVisualEvidence=z.infer<typeof surgeVisualEvidenceSchema>;
export type SurgeVisualIssue='invalid-evidence'|'wrong-observer'|'stale-evidence'|'wrong-target'|'fog-evidence'|'cannot-see'|'obscured'|'invisible'|'sight-source';
export function activeSurgeFog(combat:CombatState){
 return (combat.classState.sorcerer.surge?.areas??[])
  .filter(area=>area.cast.spellId==='fog-cloud'&&area.seconds>0&&!area.ending)
  .map(area=>({castId:area.cast.id,location:area.location}));
}
/** Read-only. Callers must bind the expected target and reject before spending resources.
 * All active local fog sources need explicit evidence; old or foreign sources fail closed.
 * Scene geometry is attested by the caller, never inferred from free-text locations.
 * Nonvisual senses and external/linked area registries need their own verified adapters.
 */
export function checkSurgeVisualTarget(character:CharacterRecord,combat:CombatState,input:unknown,expectedTarget:string):
 {visible:true;evidence:SurgeVisualEvidence}|{visible:false;issue:SurgeVisualIssue}{
 const parsed=surgeVisualEvidenceSchema.safeParse(input);
 const no=(issue:SurgeVisualIssue)=>({visible:false as const,issue});
 if(!parsed.success)return no('invalid-evidence');
 const evidence=parsed.data;
 if(evidence.observerId!==character.id)return no('wrong-observer');
 if(character.revision===undefined||evidence.revision!==character.revision)return no('stale-evidence');
 if(evidence.target!==expectedTarget.trim())return no('wrong-target');
 const fog=activeSurgeFog(combat),ids=new Set(evidence.fog.map(area=>area.castId));
 if(ids.size!==evidence.fog.length||fog.length!==evidence.fog.length||fog.some(area=>!evidence.fog.some(entry=>entry.castId===area.castId&&entry.location===area.location)))return no('fog-evidence');
 const conditions=activeConditions(character,combat);
 if(conditions.has('blinded')||conditions.has('unconscious'))return no('cannot-see');
 if(evidence.otherObstruction||evidence.fog.some(area=>area.relation!=='clear'))return no('obscured');
 if(evidence.surgeSightSourceId&&!surgeSightAvailable(character,combat,evidence.surgeSightSourceId))return no('sight-source');
 if(evidence.targetInvisible&&!evidence.surgeSightSourceId)return no('invisible');
 return {visible:true,evidence};
}
