import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import type {SpellSaveSession} from '../../../shared/spell-save-state';
import {UNARMED_STRIKE} from '../../../shared/martial-arts';
import {readCombatState} from '../../../shared/combat';
import {selfConfusionActive} from '../../../shared/self-confusion';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatButton} from './styles';
type Behavior=NonNullable<SpellSaveSession['targets'][number]['confusionTurns']>[number];
export function ConfusionAttackControls({character,session,index,behavior,zh,busy,onAction}:{character:CharacterRecord;session:SpellSaveSession;index:number;behavior:Behavior;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction),combat=readCombatState(character.combat_state_json),strike=behavior.strike;
 const [weapon,setWeapon]=useState(UNARMED_STRIKE),[die,setDie]=useState(''),[mode,setMode]=useState<'normal'|'advantage'|'disadvantage'>('normal'),[reach,setReach]=useState(false),[notCharmer,setNotCharmer]=useState(false),[hit,setHit]=useState(false),[critical,setCritical]=useState(false);
 const target=behavior.candidates[behavior.chosen!],weaponId=strike?.weaponId??weapon,active=combat.classState.ownTurn&&behavior.ownTurn===combat.classState.turn&&(!!strike?.attackId||selfConfusionActive(combat,session.cast.id))&&!behavior.applied&&!strike?.damageId;
 const formBlocksAttack=!!combat.classState.polymorph&&!strike?.attackId;
 const dice=die.trim()?die.trim().split(/[ ,，]+/).map(Number):undefined,valid=!dice||dice.length<=2&&dice.every(n=>Number.isInteger(n)&&n>=1&&n<=20);
 const execute=(kind:'attack'|'damage')=>resolution.run({ability:'weapon-roll',weaponId,kind,confusion:{castId:session.cast.id,behaviorId:behavior.id,targetInReach:true},options:{delivery:'melee',ability:strike?.attackAbility??undefined,grip:strike?.grip??undefined,mode,critical:strike?.natural===20||critical},context:{attackTarget:{target,creature:true},targetNotCharmer:notCharmer},hit,rolls:kind==='attack'?dice:undefined});
 return <div data-testid="confusion-attack" className="space-y-2">
 {behavior.attackTotal!==undefined&&<p data-testid="confusion-attack-total">{l('命中总值','Attack total')}: {behavior.attackTotal}</p>}
 {behavior.damageTotal!==undefined&&<p data-testid="confusion-damage-total">{l('伤害总值','Damage total')}: {behavior.damageTotal}</p>}
 {strike?.outcome==='miss'&&<p>{l('本击未命中','This attack missed')}</p>}
 {active&&<>
 {formBlocksAttack&&<p data-testid="confusion-form-blocked">{l('当前绵羊形态没有可用攻击，不能使用原身的武器或徒手打击。回合结束后可确认本次行为记录。','The current sheep form has no available attack and cannot use the original body’s weapons or unarmed strike. Confirm this behavior record after the turn ends.')}</p>}
 <p>{l('该次攻击消耗本回合动作，不增加额外攻击次数。伤害仍需在随机目标卡落实。','This single attack spends your action and grants no Extra Attack. Apply damage on the randomly chosen target’s sheet.')}</p>
 {!strike?.attackId&&<><label>{l('近战武器','Melee weapon')}<select data-testid="confusion-weapon" className={combatInput} value={weapon} onChange={e=>setWeapon(e.target.value)}><option value={UNARMED_STRIKE}>{l('徒手打击','Unarmed strike')}</option>{character.inventory.filter(i=>i.quantity>0&&i.category==='weapon'&&!/ranged/i.test(i.subcategory??'')).map(i=><option key={i.id} value={i.equipment_id??''}>{zh?i.name_zh||i.name_en:i.name_en}</option>)}</select></label>
 <label>{l('命中方式','Attack mode')}<select className={combatInput} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="normal">{l('普通','Normal')}</option><option value="advantage">{l('优势','Advantage')}</option><option value="disadvantage">{l('劣势','Disadvantage')}</option></select></label>
 <label>{l('实体d20（留空自动；多个用空格分隔）','Physical d20s (blank to roll; separate with spaces)')}<input data-testid="confusion-attack-dice" className={combatInput} value={die} onChange={e=>setDie(e.target.value)}/></label>
 </>}
 <label className="flex gap-2"><input data-testid="confusion-attack-reach" type="checkbox" checked={reach} onChange={e=>setReach(e.target.checked)}/>{l(`确认随机目标${target}在所用攻击的触及范围内`,`Confirm ${target} is within this attack’s reach`)}</label>
 <label className="flex gap-2"><input type="checkbox" checked={notCharmer} onChange={e=>setNotCharmer(e.target.checked)}/>{l('目标不是魅惑我的生物','The target is not charming me')}</label>
 {!strike?.attackId?<button data-testid="confusion-attack-roll" className={combatButton} disabled={busy||formBlocksAttack||!reach||!valid} onClick={()=>void execute('attack')}>{l('掷指定近战攻击','Roll designated melee attack')}</button>:<>
 <label className="flex gap-2"><input data-testid="confusion-attack-hit" type="checkbox" checked={hit} onChange={e=>setHit(e.target.checked)}/>{l('确认该击命中随机目标','Confirm this attack hit its random target')}</label>
 {strike.natural!==20&&<label className="flex gap-2"><input type="checkbox" checked={critical} onChange={e=>setCritical(e.target.checked)}/>{l('其他规则使该击暴击','Another rule makes this a critical hit')}</label>}
 <button data-testid="confusion-attack-damage" className={combatButton} disabled={busy||!reach||!hit} onClick={()=>void execute('damage')}>{l('掷该击伤害','Roll this hit’s damage')}</button>
 {strike.natural!==20&&<button data-testid="confusion-attack-miss" className={combatButton} disabled={busy} onClick={()=>void resolution.run({ability:'spell-confusion-applied',castId:session.cast.id,index,behaviorId:behavior.id,resolvedAtTable:true,attackMiss:true})}>{l('确认未命中并结束该击','Confirm miss and finish this attack')}</button>}
 </>}
 </>}
 {resolution.error&&<p role="alert">{l('未结算，请核对目标、武器、骰数和当前状态。','Not resolved; check target, weapon, dice count and current state.')}</p>}
 </div>;
}
