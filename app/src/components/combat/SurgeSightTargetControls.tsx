import type {CharacterRecord} from '../../../shared/character-document';
import {readCombatState} from '../../../shared/combat';
import {activeSurgeFog,checkSurgeVisualTarget,type SurgeVisualEvidence} from '../../../shared/surge-visibility';
import {combatInput,combatButton} from './styles';
type Proof={sourceId:string;lineOfSight:true;visual?:SurgeVisualEvidence};
export function SurgeSightTargetControls({character,target,proof,onChange,zh}:{character:CharacterRecord;target:string;proof:Proof;onChange:(proof:Proof)=>void;zh:boolean}){
 return <VisualTargetControls character={character} target={target} value={proof.visual} invisible sourceId={proof.sourceId} zh={zh} onChange={visual=>onChange({...proof,visual})}/>;
}
export function VisualTargetControls({character,target,value,invisible=false,sourceId,onChange,zh}:{character:CharacterRecord;target:string;value?:SurgeVisualEvidence;invisible?:boolean;sourceId?:string;onChange:(visual:SurgeVisualEvidence)=>void;zh:boolean}){
 const l=(cn:string,en:string)=>zh?cn:en,combat=readCombatState(character.combat_state_json),fog=activeSurgeFog(combat);
 if(!fog.length&&!value)return null;
 const old=value?.revision===character.revision&&value?.observerId===character.id&&value?.target===target.trim()?value:undefined;
 const draft:SurgeVisualEvidence={observerId:character.id,revision:character.revision??0,target:target.trim(),targetInvisible:invisible,surgeSightSourceId:sourceId,otherObstruction:old?.otherObstruction??false,fog:fog.map(f=>({...f,relation:old?.fog.find(a=>a.castId===f.castId&&a.location===f.location)?.relation??'unknown'}))};
 const set=(visual:SurgeVisualEvidence)=>onChange(visual);
 return <div className="space-y-2" data-testid="surge-sight-target-controls">
 {draft.fog.map((f,index)=><label key={f.castId} className="block">{l('此目标的云雾视线','Fog sight for this target')}: {f.location}<select data-testid="sight-fog-ray" className={combatInput} value={f.relation} onChange={e=>set({...draft,fog:draft.fog.map((a,i)=>i===index?{...a,relation:e.target.value as typeof f.relation}:a)})}>{([['unknown','尚未确认','Not confirmed'],['clear','双方在区域外，视线不穿雾','Both outside; sight does not cross fog'],['observer-inside','我在云雾内','I am inside the fog'],['target-inside','目标在云雾内','Target is inside the fog'],['crosses','视线穿过云雾','Sight crosses fog']] as const).map(([v,cn,en])=><option key={v} value={v}>{l(cn,en)}</option>)}</select></label>)}
 <label className="flex min-h-11 items-start gap-2"><input data-testid="sight-other-obstruction" type="checkbox" checked={draft.otherObstruction} onChange={e=>set({...draft,otherObstruction:e.target.checked})}/>{l('其他障碍妨碍看见此目标','Other obstruction prevents seeing this target')}</label>
 <button type="button" data-testid="sight-confirm-current" className={combatButton} disabled={!checkSurgeVisualTarget(character,combat,draft,target).visible} onClick={()=>set(draft)}>{l('确认当前目标视线','Confirm current target sight')}</button>
 <p>{l('逐区确认此目标。看见隐形不能看穿云雾；角色状态变化后需重新确认。','Confirm each area for this target. Seeing invisibility does not see through fog; confirm again after character state changes.')}</p>
 </div>;
}
