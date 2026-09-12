import {useState} from 'react';
import type {CharacterAction} from '../../../shared/character-action';
import {useCombatResolution} from './useCombatResolution';
import {combatButton} from './styles';
import type {z} from 'zod';
import type {CharacterRecord} from '../../../shared/character-document';
import type {SpellRollSession} from '../../../shared/spell-roll-state';
import type {affinityChoiceSchema} from '../../../shared/elemental-affinity-state';
import {readCombatState} from '../../../shared/combat';
import {damageLabels} from '../../../shared/combat-rolls';
import {combatInput} from './styles';
export type AffinityChoice=z.input<typeof affinityChoiceSchema>;
export type AffinityPart={id:string;type:string};
export function ElementalAffinityChoice({session,parts,value,onChange,zh}:{session:SpellRollSession;parts:AffinityPart[];value:AffinityChoice|undefined;onChange:(v:AffinityChoice|undefined)=>void;zh:boolean}){
 const source=session.affinitySource;if(!source||session.affinityUsed)return null;
 const candidates=parts.filter(p=>p.type===source.type),l=(cn:string,en:string)=>zh?cn:en;
 return <div data-testid="elemental-affinity-choice" className="space-y-2 rounded border p-3">
  <label className="flex min-h-11 items-center gap-2"><input data-testid="elemental-affinity-enable" type="checkbox" checked={!!value} disabled={!value&&!candidates.length} onChange={e=>onChange(e.target.checked?{partId:candidates[0].id,spellDamageNow:true,resistance:false}:undefined)}/>{l('元素亲和','Elemental Affinity')} · {damageLabels[source.type][zh?0:1]} · {source.bonus>=0?'+':''}{source.bonus}</label>
  {!candidates.length&&<p>{l('本组没有先祖对应类型的法术伤害。','This roll has no spell damage of your ancestor’s type.')}</p>}
  {value&&<><label className="block">{l('加入哪项法术伤害','Spell damage part')}<select data-testid="elemental-affinity-part" className={combatInput} value={value.partId} onChange={e=>onChange({...value,partId:e.target.value})}>{candidates.map((p,i)=><option key={p.id} value={p.id}>{i+1} · {damageLabels[source.type][zh?0:1]} · {p.id.startsWith('preset:')?l('预设','Preset'):l('法术','Spell')}</option>)}</select></label>
  <p>{l('确认这是本法术正在结算的一次伤害，不含其他能力附伤，且尚未计入元素亲和。多次命中和持续伤害共用本次施法的一次加值。','Confirm this is one damage roll of this spell, excluding other abilities and any Elemental Affinity already added. Multiple hits and ongoing damage share one use per cast.')}</p>
  <label className="flex min-h-11 items-center gap-2"><input data-testid="elemental-affinity-resist" type="checkbox" checked={value.resistance} onChange={e=>onChange({...value,resistance:e.target.checked})}/>{l('同时支出1术法点，获得此类型抗性1小时','Also spend 1 sorcery point for resistance to this type for 1 hour')}</label></>}
 </div>;
}
export function ElementalAffinityReceipt({session,zh}:{session:SpellRollSession;zh:boolean}){const used=session.affinityUsed;return used?<p data-testid="elemental-affinity-receipt">{zh?'元素亲和':'Elemental Affinity'} · {used.index+1} · {damageLabels[used.type][zh?0:1]} {used.bonus>=0?'+':''}{used.bonus}{used.resistance?(zh?' · 已支出1术法点':' · 1 sorcery point spent'):''}</p>:null;}
export function ElementalAffinityResistance({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const [seconds,setSeconds]=useState('60'),[confirmed,setConfirmed]=useState(false),resolution=useCombatResolution(character,busy,onAction);
 const r=readCombatState(character.combat_state_json).classState.sorcerer.affinityResistance;
 return r?<div className="space-y-2" data-testid="elemental-affinity-active"><p>{zh?'元素亲和抗性':'Elemental Affinity resistance'} · {damageLabels[r.type][zh?0:1]} · {r.remainingSeconds}{zh?'秒':' seconds'}</p>
 <label>{zh?'已过去秒数':'Elapsed seconds'}<input data-testid="affinity-elapsed" className={combatInput} value={seconds} onChange={e=>setSeconds(e.target.value)}/></label>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="affinity-time-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{zh?'确认游戏内经过了这段时间（会推进其他计时）':'This time elapsed in game (also advances other timers)'}</label>
 <button data-testid="affinity-time-advance" className={combatButton} disabled={busy||!confirmed||!/^\d+$/.test(seconds)||Number(seconds)<1||Number(seconds)>2592000} onClick={()=>void resolution.run({ability:'advance-affinity-time',seconds:Number(seconds),elapsedInGame:true})}>{zh?'推进时间':'Advance time'}</button>
 {resolution.error&&<p role="alert">{zh?'时间更新失败，请重试。':'Time update failed; retry.'}</p>}</div>:null;
}
