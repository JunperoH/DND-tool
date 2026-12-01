import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct} from '../../../shared/conditions';
import {sorceryBonusUsed} from '../../../shared/sorcerer-combat';
import {speechAvailable,speechMiles} from '../../../shared/telepathic-speech';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary,combatButton} from './styles';
export function TelepathicSpeechControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),state=combat.classState.sorcerer.speech,active=speechAvailable(character,combat),range=speechMiles(character),resolution=useCombatResolution(character,busy,onAction);
 const [target,setTarget]=useState(''),[feet,setFeet]=useState('30'),[visible,setVisible]=useState(false),[distance,setDistance]=useState(String(state?.distanceMiles??0)),[confirmed,setConfirmed]=useState(false),[mutual,setMutual]=useState(state?.mutualLanguage??false),[language,setLanguage]=useState(state?.language??''),[seconds,setSeconds]=useState('60'),[elapsed,setElapsed]=useState(false);
 const blocked=busy||cannotAct(character,combat)||!combat.classState.ownTurn||sorceryBonusUsed(combat),communication=active&&state?.checked&&state.mutualLanguage&&state.distanceMiles!==null&&state.distanceMiles<=range;
 return <div className="min-w-0 space-y-3" data-testid="speech-controls"><p>{l('附赠动作，与30尺内可见的另一生物建立连接；无需术法点或专注。持续分钟数等于术士等级。','Bonus action: connect with another visible creature within 30 ft. No sorcery points or concentration; duration in minutes equals your sorcerer level.')}</p>
 <p>{l(`双向通信距离：${range}英里；每人须使用对方理解的语言。`,`Two-way communication range: ${range} miles; each speaker must use a language the listener understands.`)}</p>
 <button data-testid="speech-connect-at-table" className={combatPrimary} disabled={blocked} onClick={()=>void resolution.run({ability:'telepathic-speech',atTable:true})}>{l('建立／更换连接 · 附赠动作','Connect / replace link · bonus action')}</button>
 <details><summary>{l('详细连接记录（选填）','Detailed connection log (optional)')}</summary>
 <label className="block space-y-1">{l('连接目标','Creature to connect')}<input data-testid="speech-target" className={combatInput} maxLength={100} value={target} onChange={e=>setTarget(e.target.value)}/></label>
 <label className="block space-y-1">{l('建立时距离（尺）','Distance when connecting (ft)')}<input data-testid="speech-feet" className={combatInput} type="number" min={0} max={30} value={feet} onChange={e=>setFeet(e.target.value)}/></label>
 <label className="flex min-h-11 items-start gap-2"><input data-testid="speech-visible" type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/><span>{l('确认能看见这个生物','Confirm I can see this creature')}</span></label>
 <button data-testid="speech-connect" className={combatPrimary} disabled={blocked||!target.trim()||!visible||!feet.trim()||Number(feet)<0||Number(feet)>30} onClick={()=>void resolution.run({ability:'telepathic-speech',target,feet:Number(feet),visibleCreature:true}).then(ok=>{if(ok){setVisible(false);setConfirmed(false);setDistance(String(Number(feet)/5280));setMutual(false);setLanguage('');}})}>{l('建立／更换连接 · 附赠动作','Connect / replace link · bonus action')}</button>
 </details>
 {state&&<><p data-testid="speech-status">{state.target??l('桌上传心连接','Tabletop telepathic link')} · {active?l(`连接中，剩余${state.remaining}秒`,`Connected, ${state.remaining}s remaining`):l('连接已结束','Connection ended')}</p>
 {state.ended&&<p>{({expired:l('持续时间到期','Duration expired'),incapacitated:l('失能或死亡','Incapacitated or dead'),'source-lost':l('能力来源失效','Feature source unavailable')})[state.ended]}</p>}
 {active&&state.target&&<><p data-testid="speech-communication">{communication?l('通信条件已确认','Communication conditions confirmed'):state.checked?l('当前距离或语言条件不满足','Current distance or language prevents communication'):l('尚未确认当前通信条件','Current communication conditions not confirmed')}</p>
 <label className="block space-y-1">{l('双方当前距离（英里）','Current distance between you (miles)')}<input data-testid="speech-distance" className={combatInput} type="number" min={0} step="any" value={distance} onChange={e=>{setDistance(e.target.value);setConfirmed(false);}}/></label>
 <label className="flex min-h-11 items-start gap-2"><input data-testid="speech-distance-confirmed" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>{l('确认当前距离','Confirm current distance')}</span></label>
 <label className="flex min-h-11 items-start gap-2"><input data-testid="speech-mutual" type="checkbox" checked={mutual} onChange={e=>setMutual(e.target.checked)}/><span>{l('双方都会使用对方理解的语言进行传心谈话','Each speaker will use a language understood by the other')}</span></label>
 <label className="block space-y-1">{l('双方使用的语言','Language(s) used by each speaker')}<input data-testid="speech-language" className={combatInput} maxLength={100} value={language} onChange={e=>setLanguage(e.target.value)}/></label>
 <button data-testid="speech-check" className={combatButton} disabled={busy||!confirmed||!distance.trim()||Number(distance)<0||(mutual&&!language.trim())} onClick={()=>void resolution.run({ability:'telepathic-speech-check',distanceMiles:Number(distance),distanceConfirmed:true,mutualLanguage:mutual,language})}>{l('更新通信条件','Update communication conditions')}</button>
 {state.checked&&<p>{state.distanceMiles} {l('英里','miles')} · {state.language||l('未确认共同理解的语言','No understood language confirmed')}</p>}
 <p>{l('超出距离不会提前结束连接；在时限内回到范围并满足语言条件即可继续。','Leaving range does not end the connection; communication can resume within its duration once distance and language conditions are met.')}</p></>}
 <label className="block space-y-1">{l('经过的游戏秒数','Elapsed game seconds')}<input data-testid="speech-seconds" className={combatInput} type="number" min={1} value={seconds} onChange={e=>setSeconds(e.target.value)}/></label>
 <label className="flex min-h-11 items-start gap-2"><input data-testid="speech-elapsed" type="checkbox" checked={elapsed} onChange={e=>setElapsed(e.target.checked)}/><span>{l('确认游戏时间已经过','Confirm time elapsed in game')}</span></label>
 <button data-testid="speech-time" className={combatButton} disabled={busy||!elapsed||!Number.isInteger(Number(seconds))||Number(seconds)<=0} onClick={()=>void resolution.run({ability:'telepathic-speech-time',seconds:Number(seconds),elapsedInGame:true}).then(ok=>{if(ok)setElapsed(false);})}>{l('推进游戏时间','Advance game time')}</button></>}
 {blocked&&<p>{l('建立连接需要自己的回合、能够行动及可用附赠动作。','Connecting requires your own turn, ability to act and an available bonus action.')}</p>}
 {resolution.error&&<p role="alert">{l('操作未完成，请核对连接状态及输入。','Action failed; check connection state and inputs.')}</p>}
 </div>;
}
