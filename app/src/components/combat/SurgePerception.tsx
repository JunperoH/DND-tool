import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {activeConditions} from '../../../shared/conditions';
import {activeManifestations,manifestationLabels} from '../../../shared/surge-manifestations';
import {useCombatResolution} from './useCombatResolution';
import {combatButton} from './styles';
export function SurgePerception({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const combat=readCombatState(character.combat_state_json),state=combat.classState.sorcerer.surge,l=(a:string,b:string)=>zh?a:b;
 const resolution=useCombatResolution(character,busy,onAction),manifestations=activeManifestations(combat),conditions=activeConditions(character,combat),sightBlocked=conditions.has('blinded')||conditions.has('unconscious');
 return <div className="space-y-2">
 {manifestations.length>0&&<div data-testid="surge-manifestations">{manifestations.map(effect=><p key={effect.kind} data-testid={`surge-${effect.kind}`}>{manifestationLabels[effect.kind][zh?0:1]} · {l(`剩余${effect.seconds}秒`,`${effect.seconds}s remaining`)}</p>)}<button data-testid="surge-manifestations-time" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:60,elapsedInGame:true})}>{l('游戏时间经过60秒','Advance game time 60s')}</button></div>}
 {state?.seeInvisible&&state.seeInvisible.seconds>0&&<div data-testid="surge-see-invisible"><p>{l(`可看见视线内的隐形生物 · 剩余${state.seeInvisible.seconds}秒`,`See invisible creatures in line of sight · ${state.seeInvisible.seconds}s remaining`)}</p><p>{sightBlocked?l('当前无法视物，此能力不会解除目盲或昏迷。','You cannot currently see; this ability does not remove blindness or unconsciousness.'):l('目标仍须在视线内；遮蔽和其他视觉限制另行核对。此效果不授予真视。','The creature must still be in line of sight; check obscuration and other sight restrictions. This effect does not grant truesight.')}</p><button data-testid="surge-see-invisible-time" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'wild-surge-time',seconds:60,elapsedInGame:true})}>{l('游戏时间经过60秒','Advance game time 60s')}</button></div>}
 {resolution.error&&<p role="alert">{l('计时未保存，请重试。','Time update was not saved; please retry.')}</p>}
 </div>;
}
