import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {DimensionDoorMigrationReview} from '../../../shared/dimension-door-state';
import {readCombatState} from '../../../shared/combat';
import {api} from '../../lib/api';
import {useCombatResolution} from './useCombatResolution';
import {combatButton,combatInput,combatPrimary} from './styles';
export function DimensionDoorMigration({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),resolution=useCombatResolution(character,busy,onAction);
 const legacy=combat.classState.spellCasts.filter(c=>c.dimensionDoor?.companionPending&&c.dimensionDoor.casterCharacterId===undefined),bound=combat.classState.spellCasts.find(c=>c.dimensionDoor?.legacyBinding)?.dimensionDoor;
 const [castId,setCastId]=useState(''),[review,setReview]=useState<DimensionDoorMigrationReview|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(false),[original,setOriginal]=useState(false),[unresolved,setUnresolved]=useState(false);
 const refresh=async()=>{setLoading(true);setError(false);setReview(null);setOriginal(false);setUnresolved(false);try{setReview(await api.getDimensionDoorMigration(character.id!,castId));}catch{setError(true);}finally{setLoading(false);}};
 if(!legacy.length&&!bound)return null;
 return <details data-testid="dimension-migration" className="rounded border p-3"><summary>{l('恢复旧任意门同伴回执','Restore legacy Dimension Door companion receipts')}</summary><div className="space-y-2">
 {legacy.length>0&&<><p>{l('旧回执没有记录原施法者。先核对同一施法的现存副本，再选择本卡作为原施法者；迁移不重新施法或结算伤害。','Legacy receipts do not identify their original caster. Review existing copies of this cast before identifying this character as the original; migration does not recast the spell or apply damage.')}</p>
 <select data-testid="migration-cast" className={combatInput} disabled={busy||loading} value={castId} onChange={e=>{setCastId(e.target.value);setReview(null);setOriginal(false);setUnresolved(false);}}><option value="">{l('选择旧回执','Choose legacy receipt')}</option>{legacy.map(c=><option key={c.id} value={c.id}>{c.dimensionDoor!.companion?.name} · {c.dimensionDoor!.to}</option>)}</select>
 <button data-testid="migration-review" className={combatButton} disabled={busy||loading||!castId} onClick={()=>void refresh()}>{l('核对全部现存副本','Review all existing copies')}</button>
 {review&&<><ul data-testid="migration-copies">{review.copies.map(c=><li key={c.characterId}>#{c.characterId} · {c.name} · {c.companion} · {c.to} · {c.failed?l('传送失败','Teleport failed'):l('成功传送','Teleported')}</li>)}</ul>
 {review.claimedBy!==null&&<p data-testid="migration-claimed">{l(`此施法已登记原施法者#${review.claimedBy}，不能从旧副本重新认领。`,`This cast already belongs to original caster #${review.claimedBy}; a legacy copy cannot claim it again.`)}</p>}
 {!review.eligible&&review.claimedBy===null&&<p>{l('存在已经结算或不一致的副本，请先核对原始场景记录。','A copy is already resolved or inconsistent; review the original scene record first.')}</p>}
 <label className="flex min-h-11 gap-2"><input data-testid="migration-original" type="checkbox" checked={original} onChange={e=>setOriginal(e.target.checked)}/>{l('已核对上列副本，本卡是此次施法的原施法者','Reviewed the listed copies; this is the original caster of this spell')}</label>
 <label className="flex min-h-11 gap-2"><input data-testid="migration-unresolved" type="checkbox" checked={unresolved} onChange={e=>setUnresolved(e.target.checked)}/>{l('同伴的位置／失败伤害尚未在任何角色卡或场景中结算','The companion’s arrival/failure damage has not been applied on any character sheet or in the scene')}</label>
 <button data-testid="migration-bind" className={combatPrimary} disabled={busy||loading||!review.eligible||review.revision!==character.revision||!original||!unresolved} onClick={()=>void resolution.run({ability:'dimension-door-migrate',castId:review.castId,copies:review.copies.map(c=>({characterId:c.characterId,revision:c.revision})),originalConfirmed:true,unresolvedConfirmed:true}).then(ok=>{if(ok){setReview(null);setOriginal(false);setUnresolved(false);}})}>{l('迁移原回执并标识副本','Migrate original receipt and identify its copies')}</button></>}
 </>}
 {bound&&<p data-testid="migration-receipt">{l(`已迁移；原施法者#${bound.casterCharacterId}，核对${bound.legacyBinding!.copyIds.length}份回执。`,`Migrated; original caster #${bound.casterCharacterId}, ${bound.legacyBinding!.copyIds.length} receipts reviewed.`)}</p>}
 {(error||resolution.error)&&<p role="alert">{l('迁移未完成；角色或副本可能已变化，请重新核对。','Migration failed; a character or copy may have changed. Review again.')}</p>}
 </div></details>;
}
