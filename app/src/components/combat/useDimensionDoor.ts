import {useState} from 'react';
import type {z} from 'zod';
import type {CharacterRecord} from '../../../shared/character-document';
import {readCombatState} from '../../../shared/combat';
import {dimensionDoorChoice,dimensionDoorDefense} from '../../../shared/dimension-door-state';
import {creatureSizes,effectiveCreatureSize,sizeCapacityRatio} from '../../../shared/creature-size';
type Defense=z.input<typeof dimensionDoorDefense>;
export function useDimensionDoor(character:CharacterRecord,spellId?:string,distant=false){
 const combat=readCombatState(character.combat_state_json),plane=combat.classState.sorcerer.surge?.planarPosition?.plane,size=effectiveCreatureSize(character,combat),capacity=(character.derived?.snapshot.carryingCapacity??0)*sizeCapacityRatio(character,combat),range=distant?1000:500;
 const [data,setData]=useState({to:'',feet:'500',method:'visualized',occupied:false,weight:String(character.derived?.snapshot.totalWeight??0),companion:false,name:'',size:'Small',companionFeet:'5',gear:'0',capacity:'0',willing:false,dice:'',wardDice:'',source:'',resistant:false,vulnerable:false,immune:false});
 const [bastion,setBastion]=useState<Defense['bastion']>(),[grave,setGrave]=useState<Defense['strengthGrave']>(),[confirmedKey,setConfirmedKey]=useState<string>();
 const update=(patch:Partial<typeof data>)=>setData(previous=>({...previous,...patch}));
 const numeric=(s:string)=>s.trim()?Number(s):NaN,dice=(s:string)=>s.trim()?s.trim().split(/[ ,]+/).map(Number):undefined;
 const external=data.resistant||data.vulnerable||data.immune?{source:data.source,confirmed:true as const,resistant:data.resistant,vulnerable:data.vulnerable,immune:data.immune}:undefined;
 const defense=data.occupied&&(bastion||grave||external)?{bastion,strengthGrave:grave,external}:undefined;
 const parsed=dimensionDoorChoice.safeParse({to:data.to,feet:numeric(data.feet),destinationPlane:plane,destinationMethod:data.method,destinationOccupied:data.occupied,carriedWeight:numeric(data.weight),failureDice:data.occupied?dice(data.dice):undefined,defense,companion:data.companion?{name:data.name,size:data.size,feet:numeric(data.companionFeet),willing:data.willing,gearWeight:numeric(data.gear),carryingCapacity:numeric(data.capacity)}:undefined});
 const key=JSON.stringify({data,bastion,grave,plane,range}),confirmed=confirmedKey===key,setConfirmed=(value:boolean)=>setConfirmedKey(value?key:undefined),active=spellId==='dimension-door';
 const ward=combat.classState.sorcerer.bastion;
 const invalidWard=data.occupied&&bastion&&(!ward||ward.target!=='self'||ward.id!==bastion.wardId||ward.remaining<bastion.count||(bastion.rolls!==undefined&&bastion.rolls.length!==bastion.count));
 const invalid=!!invalidWard||!parsed.success||!size||numeric(data.feet)>range||numeric(data.weight)>capacity||data.companion&&(numeric(data.gear)>numeric(data.capacity)||creatureSizes.indexOf(data.size as typeof creatureSizes[number])>creatureSizes.indexOf(size!));
 return {active,data,update,bastion,setBastion,grave,setGrave,confirmed,setConfirmed,plane,range,capacity,size,combat,blocked:active&&(!confirmed||invalid),choice:active&&confirmed&&!invalid&&parsed.success?parsed.data:undefined};
}
