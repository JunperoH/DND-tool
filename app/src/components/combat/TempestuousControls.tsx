import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {useCombatResolution} from './useCombatResolution';
import type {useTempestuousMagic} from './useTempestuousMagic';
import {combatInput,combatPrimary} from './styles';
export function TempestuousControls({draft,zh,busy,character,onAction}:{draft:ReturnType<typeof useTempestuousMagic>;zh:boolean;busy:boolean;character:CharacterRecord;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const resolution=useCombatResolution(character,busy,onAction);
 const l=(a:string,b:string)=>zh?a:b;
 if(!draft.eligible&&!draft.last)return null;
 return <div className="space-y-2 text-sm" data-testid="tempestuous-controls">
 {draft.eligible&&<><label className="flex items-center gap-2"><input data-testid="tempestuous-enable" type="checkbox" disabled={busy} checked={draft.enabled} onChange={e=>draft.setEnabled(e.target.checked)}/>{l('本次施法使用暴风魔法 · 附赠动作','Use Tempestuous Magic with this cast · bonus action')}</label>
 {(draft.enabled||draft.pendingCast)&&<><p>{l('紧接施法前或后飞行至多10尺，不引发借机攻击。此移动与本次施法一并确认；目标距离等按选择的先后顺序裁定。','Fly up to 10 ft immediately before or after casting, without opportunity attacks. Confirm movement with this cast; resolve spell targeting and range in the selected order.')}</p>
 <select data-testid="tempestuous-timing" aria-label={l('移动时机','Movement timing')} className={combatInput} value={draft.timing} onChange={e=>draft.setTiming(e.target.value as 'before'|'after')}><option value="before">{l('紧接施法前','Immediately before casting')}</option><option value="after">{l('紧接施法后','Immediately after casting')}</option></select>
 <label className="block">{l('飞行距离（尺）','Flight distance (ft)')}<input data-testid="tempestuous-feet" type="number" min={0.1} max={10} step="any" className={combatInput} value={draft.feet} onChange={e=>draft.setFeet(e.target.value)}/></label>
 <label className="block">{l('起点与终点','From and to')}<input data-testid="tempestuous-route" maxLength={160} className={combatInput} value={draft.route} onChange={e=>draft.setRoute(e.target.value)}/></label>
 <label className="flex items-center gap-2"><input data-testid="tempestuous-confirm" type="checkbox" checked={draft.confirmed} onChange={e=>draft.setConfirmed(e.target.checked)}/>{l('路径允许移动，已按顺序确认法术目标及终点','The route is traversable; spell targets and destination were checked in this order')}</label>
 {draft.issue&&<p role="status">{l('当前无法使用：需要自己的回合、可用附赠动作且移动未被阻止。附赠动作法术不能同时使用。',draft.issue)}</p>}
 <p>{l('这是一次短暂飞行，不获得持续飞行速度或悬浮；终点若无支撑须处理坠落。','This is brief flight, not an ongoing flying speed or hover. Resolve falling if the destination provides no support.')}</p>
 </>}
 </>}
 {draft.pendingCast&&<><p>{l('刚施放的法术仍可使用暴风魔法；确认尚未进行其他行动或移动。','Tempestuous Magic is still available for this cast. Confirm no other action or movement has intervened.')}</p><button data-testid="tempestuous-after" className={combatPrimary} disabled={busy||!!draft.afterIssue||!draft.afterChoice} onClick={()=>void resolution.run({ability:'tempestuous-after-cast',castId:draft.pendingCast!.id,immediatelyAfterCasting:true,feet:draft.afterChoice!.feet,route:draft.afterChoice!.route,movementAvailable:true})}>{l('现在使用 · 施法后飞行','Use now · fly after casting')}</button></>}
 {resolution.error&&<p role="alert">{resolution.error}</p>}
 {draft.last&&<p data-testid="tempestuous-receipt">{l(`上次：施法${draft.last.timing==='before'?'前':'后'}飞行${draft.last.feet}尺，${draft.last.route}；无借机攻击。`,`Last cast: flew ${draft.last.feet} ft ${draft.last.timing} casting, ${draft.last.route}; no opportunity attacks.`)}</p>}
 </div>;
}
