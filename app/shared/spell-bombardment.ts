import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellDamageRoll} from './spell-roll-state.js';
import {spellDamagePartTotal} from './spell-damage-stages.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {CharacterRuntimeError} from './character-runtime.js';
export const hasBombardment=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'wild-magic',18,'wild-magic--spell-bombardment--lvl18');
export function bombardmentDice(damage:SpellDamageRoll){return damage.parts.flatMap((p,part)=>/^spell-base(?::\d+)?$/.test(p.id)&&!p.maximized?p.dice.flatMap((v,die)=>v.value===p.sides?[{part,die,sides:p.sides}]:[]):[]);}
export function applyBombardment(c:CharacterRecord,combat:CombatState,damage:SpellDamageRoll,selection:{part:number;die:number;roll?:number},id:string,die:(n:number)=>number){
 requireBombardmentAvailable(c,combat,damage);
 const chosen=bombardmentDice(damage).find(v=>v.part===selection.part&&v.die===selection.die);if(!chosen)throw new CharacterRuntimeError('Choose a maximum face rolled for this spell, excluding separate rider damage');
 const part=damage.parts[chosen.part];if(part.dice.length>=100)throw new CharacterRuntimeError('This damage group has reached its dice capacity');
 const value=selection.roll??die(part.sides);if(!Number.isInteger(value)||value<1||value>part.sides)throw new CharacterRuntimeError('Enter a valid additional die result');
 damage.bombardment={id,part:chosen.part,die:chosen.die,sides:part.sides,source:part.dice[chosen.die].value,value,turn:combat.classState.turn};
 part.dice.push({original:value,value,rerolled:false});part.count++;
 part.total=spellDamagePartTotal(part,damage.multiplier);damage.total=damage.parts.reduce((sum,p)=>sum+p.total,0);damage.revision++;damage.manual||=selection.roll!==undefined;
 combat.classState.sorcerer.bombardmentTurn=combat.classState.turn;
 return {summary:`法术轰击追加1d${part.sides}=${value}，伤害合计${damage.total}；本回合已使用`,summaryEn:`Spell Bombardment adds 1d${part.sides}=${value}; damage total ${damage.total}, used this turn`};
}

/** Shared use window for automatic spell dice and the surge's shared Missile die. */
export function requireBombardmentAvailable(c:CharacterRecord,combat:CombatState,damage:{locked:boolean;applied:boolean;bombardment?:unknown;rolledTurn?:number}){
 if(!hasBombardment(c))throw new CharacterRuntimeError('Spell Bombardment requires Wild Magic level 18');
 if(damage.locked||damage.applied||damage.bombardment||damage.rolledTurn!==combat.classState.turn||combat.classState.sorcerer.bombardmentTurn===combat.classState.turn)throw new CharacterRuntimeError('Use Spell Bombardment once this turn, before applying the current damage');
}
