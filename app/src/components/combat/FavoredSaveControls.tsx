import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {FAVORED_BY_GODS_RESOURCE,ownsFavoredByGods} from '../../../shared/sorcerer-favored';
import {useCombatResolution} from './useCombatResolution';
import {combatPrimary} from './styles';
export function FavoredSaveControls({character,id,zh,busy,onAction}:{character:CharacterRecord;id:string;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>}) {
 const [confirmed,setConfirmed]=useState(false);
 const resolution=useCombatResolution(character,busy,onAction),record=readCombatState(character.combat_state_json).history.find(row=>row.id===id);
 const l=(cn:string,en:string)=>zh?cn:en;
 if(!ownsFavoredByGods(character)||!record?.geniusSaveWindow?.open||record.favoredByGods)return null;
 const dc=record.geniusSaveWindow.dc;
 if(dc!==null&&record.total>=dc)return null;
 const resource=JSON.parse(character.feature_resources_json||'{}')[FAVORED_BY_GODS_RESOURCE];
 const available=!!resource&&resource.used<resource.max;
 return <div data-testid="favored-save" className="space-y-2 rounded border border-border p-3">
  <p>{l('众神眷恩：追加 2d4，无需动作。短休或长休恢复一次。','Favored by the Gods: add 2d4, no action. One use per short or long rest.')}</p>
  <label className="flex min-h-11 items-center gap-2"><input data-testid="favored-save-confirm" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('本次豁免失败，仍在结算，尚未落实后续效果','This save failed and is still being resolved, before applying its effects')}</label>

  <button data-testid="favored-save-apply" className={combatPrimary} disabled={busy||!confirmed||!available} onClick={()=>void resolution.run({ability:'favored-by-gods-save',rollId:id,stillResolving:true,failedSave:true})}>{l('使用众神眷恩','Use Favored by the Gods')}</button>
  {!available&&<p>{l('次数已用完，短休或长休后恢复。','No uses remain until a short or long rest.')}</p>}
  {resolution.error&&<p role="alert">{l('未保存，请检查原豁免时机、次数及骰点。','Not saved: check the original save window, uses and dice.')}</p>}
 </div>;
}
