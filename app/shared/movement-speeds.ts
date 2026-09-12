import {activeHaste,hasteLethargy} from './haste-state.js';
import {longstriderBonus} from './longstrider-state.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {activeConditions} from './conditions.js';
import {bardCombatStats} from './bard-weapons.js';
import {druidMovement,projectDruidCharacter} from './druid-view.js';
import {divineFlightSpeed,dragonFlightSpeed} from './sorcerer-movement.js';
import {windSoulFlight} from './wind-soul.js';
import {surgeFlightSpeed} from './surge-flight.js';
import {fleshSpeed} from './revelation-flesh.js';
import {classLevel} from './combat-character.js';
export function hasMovementAthlete(c:CharacterRecord,combat:CombatState){
 return !combat.classState.polymorph&&(c.levelChoices.some(x=>x.choice_type==='feat'&&x.feat_id==='athlete'&&classLevel(c,x.class_id)>=x.level)||c.ruleChoices.some(x=>x.option_type==='feat'&&x.option_id==='athlete'&&(x.class_id?classLevel(c,x.class_id):c.level)>=x.level)||c.features.some(x=>!x.is_custom&&x.feature_id==='athlete'));
}
export type MovementLocomotion='walk'|'climb'|'swim'|'fly';
/** Speeds from the current body and active recorded grants, never a client-supplied allowance. */
export function movementSpeeds(character:CharacterRecord,combat:CombatState){
 const current={...character,combat_state_json:JSON.stringify(combat)},body=druidMovement(current);
 const walk=bardCombatStats(projectDruidCharacter(current),combat).speed;
 const maximum=(values:Array<number|null|undefined>)=>{const known=values.filter((v):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0);return known.length?Math.max(...known):null;};
 const boost=(speed:number|null|undefined)=>typeof speed==='number'&&speed>0?(speed+longstriderBonus(combat))*(activeHaste(combat)?2:1):speed;
 const polymorphed=!!combat.classState.polymorph;
 const speeds={walk,climb:maximum([boost(body?.climb)]),swim:maximum([boost(body?.swim),polymorphed?null:fleshSpeed(current,combat,'swim')]),fly:maximum([boost(body?.fly),boost(surgeFlightSpeed(current,combat)),...(polymorphed?[]:[divineFlightSpeed(current,combat),dragonFlightSpeed(current,combat),boost(windSoulFlight(current,combat)),fleshSpeed(current,combat,'flight')])])};
 const conditions=activeConditions(current,combat);
 if(hasteLethargy(combat)||(['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(c=>conditions.has(c)))return {walk:0,climb:0,swim:0,fly:0};
 return speeds;
}
export function movementLocomotion(character:CharacterRecord,combat:CombatState,mode:MovementLocomotion,walkingSpeed=false){
 const speeds=movementSpeeds(character,combat);
 if(mode==='walk'||mode==='fly')return {speed:speeds[mode],extraCost:0};
 const native=walkingSpeed?null:speeds[mode];
 return {speed:native!==null&&native>0?native:speeds.walk,extraCost:native!==null&&native>0||mode==='climb'&&hasMovementAthlete(character,combat)?0:1};
}
