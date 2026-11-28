import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellRollSession} from '../../../shared/spell-roll-state';
import {ownsFavoredByGods,FAVORED_BY_GODS_RESOURCE} from '../../../shared/sorcerer-favored';
import {useCombatResolution} from './useCombatResolution';
import {combatPrimary} from './styles';
export function FavoredSpellAttackControls({character,session,index,zh,busy,onAction}:{character:CharacterRecord;session:SpellRollSession;index:number;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>}){
 const [confirmed,setConfirmed]=useState(false);
 const resolution=useCombatResolution(character,busy,onAction),instance=session.instances[index],attack=instance.attack,l=(cn:string,en:string)=>zh?cn:en;
 if(!ownsFavoredByGods(character)||!attack||instance.outcome!=='miss'||instance.damage||attack.favoredByGods)return null;
 const resource=JSON.parse(character.feature_resources_json||'{}')[FAVORED_BY_GODS_RESOURCE];
 return <div data-testid="favored-spell-attack" className="space-y-2 rounded border border-border p-3">
 <p>{l('众神眷恩：追加2d4，无需动作；与豁免共用短休／长休一次。','Favored by the Gods: add 2d4, no action; shares one short/long-rest use with saves.')}</p>
 <label className="flex min-h-11 items-center gap-2"><input data-testid="favored-attack-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('仍在结算本次未命中攻击','Still resolving this missed attack')}</label>

 <button data-testid="favored-attack-apply" className={combatPrimary} disabled={busy||!confirmed||!resource||resource.used>=resource.max} onClick={()=>void resolution.run({ability:'favored-by-gods-spell-attack',castId:session.cast.id,index,attackId:attack.id,stillResolving:true})}>{l('使用众神眷恩','Use Favored by the Gods')}</button>
 {resolution.error&&<p role="alert">{l('无法追加，请检查原攻击、次数和骰点。','Cannot add: check the original attack, uses and dice.')}</p>}
 </div>;
}
