import {useState} from 'react';
import type {z} from 'zod';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {dimensionDoorCompanionSelection,dimensionDoorDefense} from '../../../shared/dimension-door-state';
import {prepareDimensionDoorCompanion} from '../../../shared/dimension-door-companion';
import {api} from '../../lib/api';
import {useCombatResolution} from './useCombatResolution';
import {StrengthGraveControls} from './StrengthGraveControls';
import {combatButton,combatInput,combatPrimary} from './styles';
type Defense=z.input<typeof dimensionDoorDefense>;
export function DimensionDoorCompanion({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction),combat=readCombatState(character.combat_state_json),ward=combat.classState.sorcerer.bastion;
 const [sources,setSources]=useState<CharacterRecord[]>([]),[caster,setCaster]=useState<CharacterRecord|null>(null),[castId,setCastId]=useState(''),[plane,setPlane]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState(false);
 const [external,setExternal]=useState({source:'',resistant:false,vulnerable:false,immune:false}),[bastion,setBastion]=useState<Defense['bastion']>(),[raw,setRaw]=useState(''),[grave,setGrave]=useState<Defense['strengthGrave']>(),[confirmation,setConfirmation]=useState('');
 const casts=caster?readCombatState(caster.combat_state_json).classState.spellCasts.filter(c=>c.dimensionDoor?.companionPending&&c.dimensionDoor.casterCharacterId===caster.id&&c.dimensionDoor.companion?.name.trim().toLowerCase()===character.name.trim().toLowerCase()):[];
 const cast=casts.find(c=>c.id===castId),door=cast?.dimensionDoor;
 const defense=door?.failed?{bastion,strengthGrave:grave,external:external.resistant||external.vulnerable||external.immune?{...external,confirmed:true as const}:undefined}:undefined;
 const parsed=dimensionDoorCompanionSelection.safeParse({ability:'dimension-door-companion',casterId:caster?.id,casterRevision:caster?.revision,castId,plane,confirmed:true,defense});
 const key=JSON.stringify({caster:caster?.revision,castId,plane,defense,revision:character.revision}),confirmed=confirmation===key;
 let valid=parsed.success;
 if(parsed.success){try{prepareDimensionDoorCompanion(character,combat,caster??undefined,parsed.data);}catch{valid=false;}}
 if(door?.failed&&bastion&&(!ward||ward.id!==bastion.wardId||ward.remaining<bastion.count||bastion.rolls&&bastion.rolls.length!==bastion.count))valid=false;
 const load=async(id:number)=>{setLoading(true);setError(false);setCaster(null);setCastId('');setConfirmation('');setBastion(undefined);setRaw('');setGrave(undefined);setExternal({source:'',resistant:false,vulnerable:false,immune:false});try{setCaster(await api.getCharacter(id));}catch{setError(true);}finally{setLoading(false);}};
 const latest=combat.classState.dimensionDoorArrivals?.[0];
 return <details data-testid="dimension-companion-controls" className="rounded border p-3"><summary>{l('接受任意门同伴传送','Resolve accompanying Dimension Door')}</summary><div className="space-y-2">
 <p>{l('读取施法者的原始回执，结算本卡的位置或失败伤害。请在继续其他行动前完成。','Read the caster’s original receipt to resolve this character’s arrival or failure damage before continuing other actions.')}</p>
 <button data-testid="dimension-find-caster" className={combatButton} disabled={busy||loading} onClick={()=>{setLoading(true);setError(false);void api.getCharacters().then(rows=>setSources(rows.filter(r=>r.id!==character.id))).catch(()=>setError(true)).finally(()=>setLoading(false));}}>{l('查找施法者','Find caster')}</button>
 <select data-testid="dimension-caster" className={combatInput} value={caster?.id??''} disabled={busy||loading} onChange={e=>e.target.value&&void load(Number(e.target.value))}><option value="">{l('选择施法者角色卡','Choose caster character')}</option>{sources.map(c=><option key={c.id} value={c.id}>{c.name} · #{c.id}</option>)}</select>
 {caster&&<><button className={combatButton} disabled={busy||loading} onClick={()=>void load(caster.id!)}>{l('刷新原始回执','Refresh original receipts')}</button><select data-testid="dimension-companion-cast" className={combatInput} value={castId} onChange={e=>{setCastId(e.target.value);const next=casts.find(c=>c.id===e.target.value)?.dimensionDoor;setPlane(next?.plane??next?.destinationPlane??combat.classState.sorcerer.surge?.planarPosition?.plane??'');setConfirmation('');}}><option value="">{l('选择以本卡姓名登记的待结算施法','Choose a pending cast naming this character')}</option>{casts.map(c=><option key={c.id} value={c.id}>{c.at} · {c.dimensionDoor!.to}</option>)}</select></>}
 {door&&<><p data-testid="dimension-companion-outcome">{door.failed?l(`传送失败；基础力场伤害${door.forceDamage}，使用本卡防御。`,`Teleport failed; base force damage ${door.forceDamage}, using this character’s defenses.`):l(`传送至${door.to}`,`Teleport to ${door.to}`)}</p>
 <label className="block">{l('本次施法所在位面','Plane of this cast')}<input data-testid="dimension-companion-plane" className={combatInput} value={plane} maxLength={160} onChange={e=>setPlane(e.target.value)}/></label>
 {door.failed&&<div className="space-y-2">{(['resistant','vulnerable','immune'] as const).map((flag,i)=><label key={flag} className="flex min-h-11 gap-2"><input data-testid={`companion-${flag}`} type="checkbox" checked={external[flag]} onChange={e=>setExternal({...external,[flag]:e.target.checked})}/>{(zh?['场景力场抗性','场景力场易伤','场景力场免疫']:['Scene force resistance','Scene force vulnerability','Scene force immunity'])[i]}</label>)}
 {(external.resistant||external.vulnerable||external.immune)&&<label>{l('场景防御来源','Scene defense source')}<input data-testid="companion-defense-source" className={combatInput} value={external.source} onChange={e=>setExternal({...external,source:e.target.value})}/></label>}
 {ward?.target==='self'&&ward.remaining>0&&<><label>{l('壁垒消耗骰数','Bastion dice to spend')}<select data-testid="companion-bastion" className={combatInput} value={bastion?.count??0} onChange={e=>{setRaw('');setBastion(Number(e.target.value)?{wardId:ward.id,count:Number(e.target.value)}:undefined);}}>{Array.from({length:ward.remaining+1},(_,i)=><option key={i} value={i}>{i}</option>)}</select></label>{bastion&&<label>{l('实体d8，空格分隔；留空自动','Physical d8, space separated; blank to roll')}<input data-testid="companion-bastion-dice" className={combatInput} value={raw} onChange={e=>{setRaw(e.target.value);setBastion({...bastion,rolls:e.target.value.trim()?e.target.value.trim().split(/\s+/).map(Number):undefined});}}/></label>}</>}
 <StrengthGraveControls character={character} zh={zh} options={{damageType:'force',strengthGrave:grave}} onChange={v=>setGrave(v.strengthGrave)}/></div>}
 <label className="flex min-h-11 gap-2"><input data-testid="dimension-companion-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmation(e.target.checked?key:'')}/>{l('确认本卡就是该同伴，施法时在5尺内且自愿；体型、携带量、位面和当前防御仍对应本次结算，尚未另行应用结果。','Confirm this is the named willing companion within 5 ft at casting; body, carrying capacity, plane and current defenses match this resolution, which has not already been applied.')}</label>
 <button data-testid="dimension-companion-resolve" className={combatPrimary} disabled={busy||loading||!valid||!confirmed} onClick={()=>parsed.success&&void resolution.run(parsed.data).then(ok=>{if(ok){setCaster(null);setCastId('');setConfirmation('');}})}>{l('结算本卡并更新施法者回执','Resolve this character and update caster receipt')}</button></>}
 {latest&&<p data-testid="dimension-companion-receipt">{latest.failed?l(`任意门失败；实际承受${latest.resolution.damage}力场伤害`,`Dimension Door failed; took ${latest.resolution.damage} force damage`):l(`已抵达${latest.resolution.plane}：${latest.to}`,`Arrived on ${latest.resolution.plane}: ${latest.to}`)}</p>}
 {(error||resolution.error)&&<p role="alert">{l('未完成结算，请刷新施法者回执并核对本卡状态。','Resolution failed; refresh the caster receipt and check this character’s state.')}</p>}
 </div></details>;
}
