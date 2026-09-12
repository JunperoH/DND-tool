import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {ownsFavoredByGods,FAVORED_BY_GODS_RESOURCE} from '../../../shared/sorcerer-favored';
import {favoredWeaponSource} from '../../../shared/sorcerer-favored-weapon';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function FavoredWeaponControls({character,attackId,zh,busy,onAction}:{character:CharacterRecord;attackId?:string;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>}){
 const [confirmed,setConfirmed]=useState(false),[raw,setRaw]=useState(''),[manual,setManual]=useState(false),resolution=useCombatResolution(character,busy,onAction),combat=readCombatState(character.combat_state_json),l=(cn:string,en:string)=>zh?cn:en;
 if(!attackId||!ownsFavoredByGods(character))return null;
 const custom=(combat.classState.customAttacks??[]).find(row=>row.attackId===attackId)?.favoredByGods;
 if(custom)return <p data-testid="favored-weapon-receipt">{l('众神眷恩','Favored by the Gods')} · 2d4 [{custom.dice.join(', ')}] · {l('命中合计','Attack total')} {custom.total}</p>;
 const receipt=combat.history.find(row=>row.adjustmentOf===attackId&&row.favoredByGods);
 if(receipt)return <p data-testid="favored-weapon-receipt">{l('众神眷恩','Favored by the Gods')} · 2d4 [{receipt.favoredByGods!.dice.join(', ')}] · {l('命中合计','Attack total')} {receipt.total}</p>;
 if(!favoredWeaponSource(combat,attackId))return null;
 const resource=JSON.parse(character.feature_resources_json||'{}')[FAVORED_BY_GODS_RESOURCE],dice=raw.trim().split(/[\s,，]+/).map(Number),valid=!manual||(dice.length===2&&dice.every(n=>Number.isInteger(n)&&n>=1&&n<=4));
 return <div data-testid="favored-weapon" className="space-y-2 rounded border border-border p-3 text-sm">
 <p>{l('众神眷恩：未命中后追加2d4，与其他攻击及豁免共用次数。','Favored by the Gods: add 2d4 after a miss; shares its use with other attacks and saves.')}</p>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="favored-weapon-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('DM已判定未命中，仍在结算这次攻击','The DM ruled this attack a miss; it is still being resolved')}</label>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="favored-weapon-manual" type="checkbox" checked={manual} onChange={e=>setManual(e.target.checked)}/>{l('录入实体2d4','Enter physical 2d4')}</label>
 {manual&&<input data-testid="favored-weapon-dice" aria-label="2d4" className={combatInput} value={raw} onChange={e=>setRaw(e.target.value)}/>}
 <button data-testid="favored-weapon-apply" className={combatPrimary} disabled={busy||!confirmed||!valid||!resource||resource.used>=resource.max} onClick={()=>void resolution.run({ability:'favored-weapon-attack',attackId,missed:true,stillResolving:true,rolls:manual?dice as [number,number]:undefined})}>{l('使用众神眷恩','Use Favored by the Gods')}</button>
 {resolution.error&&<p role="alert">{l('未保存，请检查攻击时机、次数和骰点。','Not saved: check the attack window, uses and dice.')}</p>}
 </div>;
}
