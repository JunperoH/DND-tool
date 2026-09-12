import type {z} from 'zod';
import {CharacterRuntimeError,characterLifeStatus,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {reincarnationBody,reincarnationEvent,reincarnationWindow,reincarnationSoulChoice,type ReincarnationState,type ReincarnationBody} from './reincarnation-state.js';

/** 2014 Reincarnate table with explicit race and subrace identities. */
export const reincarnationTable=[
 {min:1,max:4,raceId:'dragonborn',subraceId:null},
 {min:5,max:13,raceId:'dwarf',subraceId:'hill-dwarf'},
 {min:14,max:21,raceId:'dwarf',subraceId:'mountain-dwarf'},
 {min:22,max:25,raceId:'elf',subraceId:'drow'},
 {min:26,max:34,raceId:'elf',subraceId:'high-elf'},
 {min:35,max:42,raceId:'elf',subraceId:'wood-elf'},
 {min:43,max:46,raceId:'gnome',subraceId:'forest-gnome'},
 {min:47,max:52,raceId:'gnome',subraceId:'rock-gnome'},
 {min:53,max:56,raceId:'half-elf',subraceId:null},
 {min:57,max:60,raceId:'half-orc',subraceId:null},
 {min:61,max:68,raceId:'halfling',subraceId:'lightfoot-halfling'},
 {min:69,max:76,raceId:'halfling',subraceId:'stout-halfling'},
 {min:77,max:96,raceId:'human',subraceId:null},
 {min:97,max:100,raceId:'tiefling',subraceId:null},
] as const;
function fail(message:string):never{throw new CharacterRuntimeError(message);}
export function reincarnationBodyForRoll(roll:number):ReincarnationBody{
 if(!Number.isInteger(roll)||roll<1||roll>100)fail('Reincarnate requires a d100 result from 1 to 100');
 const row=reincarnationTable.find(row=>roll>=row.min&&roll<=row.max)!;
 return {raceId:row.raceId,subraceId:row.subraceId};
}
export function pendingReincarnation(state:ReincarnationState){return state.events.find(event=>event.status==='pending-soul'||event.status==='pending-body');}
function idle(state:ReincarnationState){if(pendingReincarnation(state))fail('Resolve the immediate Reincarnate outcome before advancing play');}
function dead(runtime:CharacterRuntimeState){return characterLifeStatus(runtime.currentHp,runtime.deathSaveFailures,runtime.lifeStatus)==='dead';}
export function beginReincarnationWindow(current:ReincarnationState,input:{id:string;sourceId:string;repeat:'once'|'within-minute'}):ReincarnationState{
 idle(current);
 if(current.windows.some(window=>window.id===input.id||window.sourceId===input.sourceId))fail('This Reincarnate surge is already recorded');
 const state=structuredClone(current),retained=state.windows.filter(window=>window.seconds>0);
 if(retained.length>=40)fail('Resolve existing Reincarnate windows before adding another');
 state.windows=[reincarnationWindow.parse({...input,seconds:60,triggered:0}),...retained,...state.windows.filter(window=>window.seconds===0)].slice(0,40);
 return state;
}
export function advanceReincarnationTime(current:ReincarnationState,seconds:number):ReincarnationState{
 if(!Number.isInteger(seconds)||seconds<0)fail('Elapsed time must be a nonnegative whole number of seconds');
 if(seconds>0)idle(current);
 const state=structuredClone(current);for(const window of state.windows)window.seconds=Math.max(0,window.seconds-seconds);return state;
}
/** Called on the final death transition, after defenses and form overflow have settled. */
export function captureReincarnationDeath(current:ReincarnationState,before:CharacterRuntimeState,after:CharacterRuntimeState,input:{id:string;at:string;turn:number;cause:string;originalBody:ReincarnationBody;humanoid:boolean|null}):ReincarnationState{
 if(current.events.some(event=>event.id===input.id)||dead(before)||!dead(after))return structuredClone(current);
 idle(current);
 const state=structuredClone(current),window=state.windows.find(window=>window.seconds>0&&(window.repeat==='within-minute'||window.triggered===0));
 if(!window)return state;
 // A full receipt history must never prevent a real death from being committed.
 state.events=state.events.slice(0,99);
 const event=reincarnationEvent.parse({...input,windowId:window.id,sourceId:window.sourceId,...(input.humanoid!==false?{status:'pending-soul'}:{status:'failed',reason:'not-humanoid'})});
 window.triggered++;state.events.unshift(event);return state;
}
/** The body result is frozen separately from racial choices; rerolling is not an edit. */
export function chooseReincarnationBody(current:ReincarnationState,eventId:string,input:z.input<typeof reincarnationSoulChoice>,die:()=>number):ReincarnationState{
 const choice=reincarnationSoulChoice.parse(input),state=structuredClone(current),index=state.events.findIndex(event=>event.id===eventId),event=state.events[index];
 if(!event||event.status!=='pending-soul')fail('Choose an unresolved Reincarnate soul decision');
 if(!choice.returns){state.events[index]={...event,humanoid:choice.reason==='not-humanoid'?false:event.humanoid,status:'failed',reason:choice.reason};return state;}
 if(event.humanoid!==true&&!choice.humanoid)fail('Confirm that the settled dead creature is a humanoid');
 const roll=choice.body.kind==='roll'?choice.body.roll??die():null;
 const body=choice.body.kind==='roll'?reincarnationBodyForRoll(roll!):choice.body.body;
 state.events[index]={...event,humanoid:true,status:'pending-body',selected:{body,roll,ruling:choice.body.kind==='dm'?choice.body.ruling:null}};
 return state;
}
/** The caller must derive and persist the selected race and choices in the same transaction. */
export function finishReincarnation(current:ReincarnationState,eventId:string,runtime:CharacterRuntimeState,body:ReincarnationBody&{maxHp:number;constitutionModifier:number;hitPoints:number;hpRuling:string}):{state:ReincarnationState;runtime:CharacterRuntimeState}{
 const state=structuredClone(current),index=state.events.findIndex(event=>event.id===eventId),event=state.events[index];
 if(!event||event.status!=='pending-body')fail('Choose a Reincarnate body awaiting racial derivation');
 const identity=reincarnationBody.parse(body);
 if(identity.raceId!==event.selected.body.raceId||identity.subraceId!==event.selected.body.subraceId)fail('The derived body must match the frozen Reincarnate result');
 if(!dead(runtime)||runtime.wildShape||runtime.polymorph)fail('Reincarnate requires the settled dead original body');
 if(!Number.isInteger(body.maxHp)||body.maxHp<=0||!Number.isInteger(body.constitutionModifier))fail('Derive valid new-body hit points and Constitution first');
 const revived=applyCharacterRuntimeAction({...runtime,maxHp:body.maxHp,constitutionModifier:body.constitutionModifier},{type:'revive',hitPoints:body.hitPoints});
 state.events[index]=reincarnationEvent.parse({...event,status:'revived',hitPoints:revived.currentHp,maxHp:revived.maxHp,hpRuling:body.hpRuling});
 return {state,runtime:revived};
}
