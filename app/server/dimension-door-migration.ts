import type {Database} from 'sql.js';
import type {z} from 'zod';
import {queryAll,queryOne} from './db.js';
import {readCombatState,combatStateSchema} from '../shared/combat.js';
import {dimensionDoorMigrationSelection,type DimensionDoorMigrationReview} from '../shared/dimension-door-state.js';
import {CharacterRuntimeError} from '../shared/character-runtime.js';
function copies(db:Database,castId:string){
 return queryAll(db,'SELECT id,name,revision,combat_state_json FROM characters WHERE combat_state_json IS NOT NULL ORDER BY id').flatMap(row=>{
  const combat=readCombatState(row.combat_state_json as string),cast=combat.classState.spellCasts.find(c=>c.id===castId),door=cast?.dimensionDoor;
  return door?[{characterId:Number(row.id),name:String(row.name),revision:Number(row.revision),combat,door}]:[];
 });
}
export function getDimensionDoorMigrationReview(db:Database,id:number,castId:string):DimensionDoorMigrationReview{
 const rows=copies(db,castId),source=rows.find(r=>r.characterId===id);
 if(!source)throw new CharacterRuntimeError('The original Dimension Door receipt is unavailable');
 const registered=queryOne(db,'SELECT caster_id FROM dimension_door_legacy_origins WHERE cast_id=?',[castId]);
 const bound=rows.find(r=>r.door.casterCharacterId!==undefined)?.door.casterCharacterId;
 const claimedBy=registered?Number(registered.caster_id):bound??null;
 return {castId,characterId:id,revision:source.revision,claimedBy,eligible:claimedBy===null&&rows.length<=1000&&rows.every(r=>!!r.door.companion&&r.door.companionPending&&!r.door.companionResolution&&!r.door.companionSceneResolution),copies:rows.map(r=>({characterId:r.characterId,revision:r.revision,name:r.name,companion:r.door.companion?.name??'',to:r.door.to,failed:r.door.failed,pending:r.door.companionPending}))};
}
/** Called inside the character action transaction; previews are revalidated before any writes. */
export function migrateDimensionDoorRecord(db:Database,id:number,input:z.input<typeof dimensionDoorMigrationSelection>,requestId:string,expectedRevision:number){
 const s=dimensionDoorMigrationSelection.parse(input),registered=queryOne(db,'SELECT caster_id,request_id FROM dimension_door_legacy_origins WHERE cast_id=?',[s.castId]);
 if(registered&&Number(registered.caster_id)===id&&registered.request_id===requestId)return;
 const review=getDimensionDoorMigrationReview(db,id,s.castId);
 if(!review.eligible)throw new CharacterRuntimeError('This receipt has already been claimed or a copy has been resolved; review its original caster');
 if(review.revision!==expectedRevision||s.copies.length!==review.copies.length||new Set(s.copies.map(c=>c.characterId)).size!==s.copies.length||review.copies.some(c=>!s.copies.some(v=>v.characterId===c.characterId&&v.revision===c.revision)))throw new CharacterRuntimeError('The source or its copies changed; review the complete list again');
 const at=new Date().toISOString(),copyIds=review.copies.map(c=>c.characterId);
 db.run('INSERT INTO dimension_door_legacy_origins(cast_id,caster_id,request_id,created_at) VALUES(?,?,?,?)',[s.castId,id,requestId,at]);
 for(const row of copies(db,s.castId)){
  if(row.combat.classState.requests.includes(requestId))throw new CharacterRuntimeError('This migration request identifier was already used');
  row.door.casterCharacterId=id;row.door.legacyBinding={id:requestId,at,copyIds};
  row.combat.classState.requests=[...row.combat.classState.requests,requestId].slice(-64);
  row.combat.classState.events=[{id:requestId,at,name:'任意门旧回执迁移',nameEn:'Dimension Door legacy receipt migration',summary:`已核对${copyIds.length}份回执，原施法者为角色#${id}；未重新施法或结算伤害`,summaryEn:`Reviewed ${copyIds.length} receipts; original caster is character #${id}. No recasting or damage applied.`},...row.combat.classState.events].slice(0,20);
  db.run('UPDATE characters SET combat_state_json=?,revision=revision+1,updated_at=? WHERE id=?',[JSON.stringify(combatStateSchema.parse(row.combat)),at,row.characterId]);
 }
}
