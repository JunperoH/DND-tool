import type {CharacterRecord} from './character-document.js';
import type {SpellData} from '../src/engine/types.js';
import type {SpellDamageConversion} from './spell-transmutation-state.js';
import {transmutableDamageTypes} from './spell-transmutation.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {classLevel} from './combat-character.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {heartStormChoice,heartStormReceipt} from './heart-storm-state.js';
import type {z} from 'zod';
export const HEART_STORM='storm-sorcery--heart-of-the-storm--lvl6',WIND_SOUL='storm-sorcery--wind-soul--lvl18';
export function stormDefense(character:CharacterRecord,type:string){return ['lightning','thunder'].includes(type)?ownsSorcererOriginFeature(character,'storm-sorcery',18,WIND_SOUL)?'immune':ownsSorcererOriginFeature(character,'storm-sorcery',6,HEART_STORM)?'resistant':null:null;}
export function stormTriggerTypes(spell:Parameters<typeof transmutableDamageTypes>[0],conversion?:SpellDamageConversion|null){return [...new Set(transmutableDamageTypes(spell).map(t=>conversion&&t===conversion.from?conversion.to:t).filter((t):t is 'lightning'|'thunder'=>t==='lightning'||t==='thunder'))];}
export function resolveHeartStorm(character:CharacterRecord,spell:SpellData,conversion:SpellDamageConversion|null|undefined,input?:z.input<typeof heartStormChoice>){
 if(!input)return undefined;
 const c=heartStormChoice.parse(input);
 if(!ownsSorcererOriginFeature(character,'storm-sorcery',6,HEART_STORM)||spell.level<1||!stormTriggerTypes(spell,conversion).includes(c.triggerType))throw new CharacterRuntimeError('Heart of the Storm requires a qualifying leveled lightning or thunder spell and Storm Sorcery level 6');
 if(new Set(c.targets.map(t=>t.name.toLocaleLowerCase())).size!==c.targets.length)throw new CharacterRuntimeError('Choose each visible creature only once');
 const baseDamage=Math.floor(classLevel(character,'sorcerer')/2);
 return heartStormReceipt.parse({...c,baseDamage,targets:c.targets.map(t=>({...t,damage:t.immune?0:(t.resistant?Math.floor(baseDamage/2):baseDamage)*(t.vulnerable?2:1)}))});
}
