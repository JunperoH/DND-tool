import type {CharacterRuntimeState} from './character-runtime.js';
import {reincarnationState} from './reincarnation-state.js';
import {surgeCastFailure} from './surge-cast-failure-state.js';
import {polymorphSpellAdjustment} from './save-spell-adjustment-state.js';
import {glowChoice,glowRecord,glowSelections,advanceGlowTime} from './surge-glow-state.js';
import {polymorphChoice,surgePolymorphRecord,polymorphDispel,polymorphResolve} from './surge-polymorph-state.js';
import {veilChoice,veilRecord,veilSelections,advanceVeilTime,endSelfVeils} from './surge-veil-state.js';
import {advanceFlightTime,flightChoice,flightRecord,flightSelections} from './surge-flight-state.js';
import {advanceAerialTime,levitateChoice,aerialRecord,aerialSelections} from './surge-aerial-state.js';
import {astralChoice,astralRecord,astralReturn,planarPositionSchema} from './surge-astral.js';
import {flumphChoice,flumphCountSelection,surgeCreatureChoice,surgeCreatureRecord,surgeCreatureDepart} from './surge-creatures.js';
import {surgeAreaChoice,surgeAreaRecord,surgeAreaEndSelection} from './surge-area-state.js';
import {surgeActions} from './surge-action-state.js';
import {alterationChoice,alterationRecords} from './surge-alteration.js';
import {surgeAppearance,appearanceEndSelection,advanceAppearance} from './surge-appearance-state.js';
import {surgeManifestations} from './surge-manifestations.js';
import {surgeMirrorSelections,surgeMirrorState,advanceMirrorTime} from './surge-mirror-state.js';
import {surgeNecroticChoice,surgeNecroticRecords,surgeNecroticSelections} from './surge-necrotic-state.js';
import {surgePiercingChoice,surgePiercingRecords,surgePiercingSelections} from './surge-piercing.js';
import {surgePoisonChoice,surgePoisonRecords,surgePoisonSelections,advanceSurgePoison} from './surge-poison.js';
import {surgeLightningChoice,surgeLightningSelections,surgeLightningRecords} from './surge-lightning.js';
import type {CombatState} from './combat.js';
import {z} from 'zod';
const surgePlace=z.string().trim().min(1).max(160);
export const surgeSelections=[
 polymorphDispel,polymorphResolve,polymorphSpellAdjustment,
 ...glowSelections,...veilSelections,...flightSelections,...aerialSelections,astralReturn,flumphCountSelection,surgeCreatureDepart, surgeAreaEndSelection,
 z.object({ability:z.literal('wild-surge-ignite'),sourceId:z.string().uuid(),object:z.string().trim().min(1).max(160),holder:z.enum(['self','unattended']),flammable:z.literal(true),touchedNow:z.literal(true)}),
 appearanceEndSelection,
 ...surgeLightningSelections,
 ...surgePoisonSelections,
 ...surgePiercingSelections,
 ...surgeNecroticSelections,
 ...surgeMirrorSelections,
 z.object({ability:z.literal('wild-surge-teleport'),destinationPlane:surgePlace.optional(),sourceId:z.string().uuid(),from:surgePlace,to:surgePlace,feet:z.number().min(0).max(20),destinationConfirmed:z.literal(true)}),
 z.object({ability:z.literal('wild-magic-surge'),castId:z.string().uuid(),reason:z.enum(['check','tides']),dmRequires:z.literal(true),roll:z.number().int().min(1).max(20).optional()}),
 z.object({ability:z.literal('wild-surge-roll'),id:z.string().uuid(),rolls:z.array(z.number().int().min(1).max(100)).min(1).max(2).optional()}),
 z.object({ability:z.literal('wild-surge-choose'),id:z.string().uuid(),index:z.number().int().min(0).max(1)}),
 z.object({ability:z.literal('wild-surge-effect'),reincarnation:z.object({repeat:z.enum(['once','within-minute'])}).optional(),polymorph:polymorphChoice.optional(),glow:glowChoice.optional(),veil:veilChoice.optional(),flight:flightChoice.optional(),levitate:levitateChoice.optional(),astral:astralChoice.optional(),flumphs:flumphChoice.optional(),creature:surgeCreatureChoice.optional(),area:surgeAreaChoice.optional(),id:z.string().uuid(),alcoholRolls:z.array(z.number().int().min(1).max(6)).length(5).optional(),alteration:alterationChoice.optional(),poison:surgePoisonChoice.optional(),piercing:surgePiercingChoice.optional(),necrotic:surgeNecroticChoice.optional(),fear:z.object({creature:z.string().trim().min(1).max(60),nearestConfirmed:z.literal(true)}).optional(),lightning:surgeLightningChoice.optional(),relocation:z.object({destinationPlane:surgePlace.optional(),from:surgePlace,to:surgePlace,feet:z.number().min(0).max(60),destinationVisibleUnoccupied:z.literal(true)}).optional(),rolls:z.array(z.number().int().min(1).max(10)).length(2).optional(),pool:z.enum(['regular','pact','created']).optional()}),
 z.object({ability:z.literal('wild-surge-applied'),id:z.string().uuid(),note:z.string().trim().min(1).max(1000),resolvedAtTable:z.literal(true)})
] as const;
export const surgeSchema=z.discriminatedUnion('ability',surgeSelections);
export type SurgeSelection=z.input<typeof surgeSchema>;
export const isSurgeSelection=(s:{ability:string}):s is SurgeSelection=>surgeSelections.some(v=>v.shape.ability.value===s.ability);
export const surgeState=z.object({reincarnation:reincarnationState.optional(),polymorphs:z.array(surgePolymorphRecord).max(40).optional(),glows:z.array(glowRecord).max(40).optional(),veils:z.array(veilRecord).max(40).optional(),flights:z.array(flightRecord).max(40).optional(),aerial:z.array(aerialRecord).max(40).optional(),planarPosition:planarPositionSchema.optional(),astral:z.array(astralRecord).max(40).optional(),creatures:z.array(surgeCreatureRecord).max(40).optional(),areas:z.array(surgeAreaRecord).max(40).optional(),actions:surgeActions.optional(),fireTouch:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),ignitions:z.array(z.object({id:z.string().uuid(),sourceId:z.string().uuid(),at:z.string().datetime(),object:z.string().min(1).max(160),holder:z.enum(['self','unattended'])})).max(100).optional(),alcohol:z.object({sourceId:z.string().uuid(),rolls:z.array(z.number().int().min(1).max(6)).length(5),seconds:z.number().int().min(0).max(2592000)}).optional(),alterations:alterationRecords.optional(),appearance:surgeAppearance.optional(),manifestations:surgeManifestations.optional(),seeInvisible:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),mirror:surgeMirrorState.optional(),mirrors:z.array(surgeMirrorState).max(40).optional(),necrotic:surgeNecroticRecords.optional(),piercing:surgePiercingRecords.optional(),poison:surgePoisonRecords.optional(),lightning:surgeLightningRecords.optional(),relocation:z.object({plane:surgePlace.optional(),sourceId:z.string().uuid(),id:z.string().uuid(),at:z.string().datetime(),from:surgePlace,to:surgePlace,feet:z.number().min(0).max(60)}).optional(),teleport:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60),last:z.object({plane:surgePlace.optional(),id:z.string().uuid(),at:z.string().datetime(),from:surgePlace,to:surgePlace,feet:z.number().min(0).max(20)}).optional()}).optional(),plant:z.object({sourceId:z.string().uuid(),active:z.boolean(),ended:z.enum(['turn-start','zero-hp']).optional()}).optional(),recurring:z.object({sourceId:z.string().uuid(),castId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),invisibility:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60),ended:z.enum(['attack','spell']).optional()}).optional(),growth:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),nextDamage:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),nextSave:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),eye:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),bonusCasting:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),mute:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),shield:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),resistance:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),regeneration:z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)}).optional(),checkedTurn:z.number().int().optional(),manualOwnEnded:z.boolean().optional(),window:z.object({castId:z.string().uuid(),name:z.string(),nameEn:z.string(),turn:z.number().int(),controlled:z.boolean(),tidesId:z.string().uuid().nullable(),direct:z.boolean()}).optional(),records:z.array(z.object({castingFailure:surgeCastFailure.optional(),flumphCount:z.number().int().min(1).max(6).optional(),id:z.string().uuid(),castId:z.string().uuid(),name:z.string(),nameEn:z.string(),at:z.string().datetime(),reason:z.enum(['check','tides','recurring']),triggerSourceId:z.string().uuid().optional(),d20:z.number().int().min(1).max(20).nullable(),controlled:z.boolean(),tidesId:z.string().uuid().nullable(),rolls:z.array(z.number().int().min(1).max(100)).max(2),choice:z.number().int().min(0).max(1).nullable(),applied:z.boolean(),note:z.string().max(1000)})).max(40)});

export function advanceSurgeTime(combat:CombatState,seconds:number){advanceGlowTime(combat,seconds);advanceVeilTime(combat,seconds);advanceFlightTime(combat,seconds);advanceAerialTime(combat,seconds);advanceAppearance(combat,seconds);advanceSurgePoison(combat,seconds);advanceMirrorTime(combat,seconds);const state=combat.classState.sorcerer.surge;for(const effect of [...(state?.reincarnation?.windows??[]),...(state?.creatures??[]),...(state?.areas??[]),...Object.values(state?.manifestations??{}),...(state?.piercing??[]),state?.fireTouch,state?.alcohol,state?.seeInvisible,state?.teleport,state?.regeneration,state?.resistance,state?.shield,state?.mute,state?.bonusCasting,state?.eye,state?.nextSave,state?.nextDamage,state?.growth,state?.invisibility,state?.recurring])if(effect)effect.seconds=Math.max(0,effect.seconds-seconds);}

/** Check the effective components after any casting exception has been applied. */
export function surgeBlocksVerbal(combat:CombatState,spell:{components?:string|null}){return (combat.classState.sorcerer.surge?.mute?.seconds??0)>0&&/\bV\b/i.test(spell.components??'');}

export function surgeVisualAdvantage(combat:CombatState,attribute:string,skill:string|undefined,sightBased:boolean){return sightBased&&attribute==='wis'&&skill==='perception'&&(combat.classState.sorcerer.surge?.eye?.seconds??0)>0;}

export function endSurgeInvisibility(combat:CombatState,reason:'attack'|'spell'){
 endSelfVeils(combat,reason);
 const effect=combat.classState.sorcerer.surge?.invisibility;
 if(effect&&effect.seconds>0){effect.seconds=0;effect.ended=reason;}
}

export function endSurgePlant(combat:CombatState,reason:'turn-start'|'zero-hp'){
 const plant=combat.classState.sorcerer.surge?.plant;
 if(plant?.active){plant.active=false;plant.ended=reason;}
}

/** Damage may exhaust a replacement body even when reversion restores positive HP. */
export function endSurgePlantAfterDamage(combat:CombatState,before:CharacterRuntimeState,after:CharacterRuntimeState){
 if(after.currentHp<=0||after.lifeStatus==='dead'||(before.polymorph&&!after.polymorph)||(before.wildShape&&!after.wildShape))endSurgePlant(combat,'zero-hp');
}
