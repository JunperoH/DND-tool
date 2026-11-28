import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {cannotAct,activeConditions} from '../../../shared/conditions';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
export function StormFuryControls({character,zh,busy,onAction}:{character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>}){
 const [attacker,setAttacker]=useState(''),[hit,setHit]=useState(false),[notCharmer,setNotCharmer]=useState(false),[resistant,setResistant]=useState(false),[immune,setImmune]=useState(false),[vulnerable,setVulnerable]=useState(false),[selected,setSelected]=useState(''),[bonus,setBonus]=useState('0'),[mode,setMode]=useState('normal'),[feet,setFeet]=useState('20'),[straight,setStraight]=useState(false);
 const combat=readCombatState(character.combat_state_json),records=combat.classState.sorcerer.stormFury??[],record=records.find(r=>r.id===selected)??records.find(r=>!r.applied)??records[0],l=(a:string,b:string)=>zh?a:b,resolution=useCombatResolution(character,busy,onAction);
 const valid=Number.isInteger(Number(bonus))&&bonus!==''&&Math.abs(Number(bonus))<=100&&feet!==''&&Number(feet)>=0&&Number(feet)<=20;
 return <div className="space-y-2 text-sm" data-testid="storm-fury-controls">
 <p>{l('近战攻击命中你时可使用反应，对攻击者造成等于术士等级的闪电伤害；力量豁免失败再沿直线远离你至多20尺。无需看见攻击者或消耗术法点。','When hit by a melee attack, use your reaction to deal lightning damage equal to your sorcerer level. A failed Strength save pushes the attacker up to 20 ft straight away. No sight requirement or sorcery point cost.')}</p>
 <label className="block">{l('攻击者','Attacker')}<input className={combatInput} data-testid="storm-fury-attacker" maxLength={100} value={attacker} onChange={e=>setAttacker(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="storm-fury-hit" type="checkbox" checked={hit} onChange={e=>setHit(e.target.checked)}/>{l('该攻击者刚以近战攻击命中我，正在处理反应','This attacker just hit me with a melee attack; resolve the reaction now')}</label>
 {activeConditions(character,combat).has('charmed')&&<label className="flex gap-2"><input type="checkbox" checked={notCharmer} onChange={e=>setNotCharmer(e.target.checked)}/>{l('攻击者不是使我魅惑的生物','The attacker is not charming me')}</label>}
 <label className="inline-flex gap-1 mr-3"><input type="checkbox" checked={resistant} onChange={e=>setResistant(e.target.checked)}/>{l('闪电抗性','Lightning resistance')}</label><label className="inline-flex gap-1 mr-3"><input data-testid="storm-fury-immune" type="checkbox" checked={immune} onChange={e=>setImmune(e.target.checked)}/>{l('闪电免疫','Lightning immunity')}</label><label className="inline-flex gap-1"><input type="checkbox" checked={vulnerable} onChange={e=>setVulnerable(e.target.checked)}/>{l('闪电易伤','Lightning vulnerability')}</label>
 <button data-testid="storm-fury-react" className={combatPrimary} disabled={busy||cannotAct(character,combat)||combat.classState.reactionUsed||!attacker.trim()||!hit||(activeConditions(character,combat).has('charmed')&&!notCharmer)} onClick={()=>void resolution.run({ability:'storm-fury',attacker,meleeHitNow:true,targetNotCharmer:notCharmer,resistant,immune,vulnerable}).then(ok=>{if(ok){setSelected('');setHit(false);}})}>{l('使用暴风狂怒 · 反应','Use Storm Fury · reaction')}</button>
 {!!records.length&&<><select className={combatInput} aria-label={l('受击记录','Hit record')} value={record?.id??''} onChange={e=>setSelected(e.target.value)}>{records.map(r=><option value={r.id} key={r.id}>{r.attacker} · {r.damage}</option>)}</select>
 <p data-testid="storm-fury-damage">{record!.attacker}: {record!.damage} {l('闪电伤害','lightning damage')} · {l('力量','Strength')} DC {record!.dc}</p>
 {!record!.save&&!record!.applied&&<><label className="block">{l('力量豁免总修正','Strength save modifier')}<input data-testid="storm-fury-bonus" className={combatInput} type="number" value={bonus} onChange={e=>setBonus(e.target.value)}/></label>
 <select data-testid="storm-fury-mode" className={combatInput} aria-label={l('豁免模式','Save mode')} value={mode} onChange={e=>setMode(e.target.value)}><option value="normal">{l('普通','Normal')}</option><option value="advantage">{l('优势','Advantage')}</option><option value="disadvantage">{l('劣势','Disadvantage')}</option></select>

 <label className="block">{l('失败时推离距离（尺）','Push distance on failure (ft)')}<input data-testid="storm-fury-feet" className={combatInput} type="number" min={0} max={20} value={feet} onChange={e=>setFeet(e.target.value)}/></label>
 <label className="flex gap-2"><input data-testid="storm-fury-straight" type="checkbox" checked={straight} onChange={e=>setStraight(e.target.checked)}/>{l('按直线远离我，距离已考虑障碍等桌面情况','Straight away from me; distance accounts for obstacles and table rulings')}</label>
 <button data-testid="storm-fury-save" className={combatPrimary} disabled={busy||!straight||!valid} onClick={()=>void resolution.run({ability:'storm-fury-save',id:record!.id,bonus:Number(bonus),advantage:mode==='advantage',disadvantage:mode==='disadvantage',feet:Number(feet),straightAway:true})}>{l('结算力量豁免','Resolve Strength save')}</button></>}
 {record!.save&&<><p data-testid="storm-fury-save-result">d20 [{record!.save.dice.join(', ')}] + {record!.save.bonus} = {record!.save.total} · {l(`推离${record!.save.feet}尺`,`pushed ${record!.save.feet} ft`)}</p><button data-testid="storm-fury-applied" className={combatPrimary} disabled={busy||record!.applied} onClick={()=>void resolution.run({ability:'storm-fury-applied',id:record!.id,appliedToTarget:true})}>{record!.applied?l('已落实','Applied'):l('已向目标落实伤害与推离','Damage and push applied to target')}</button></>}
 </>}
 {resolution.error&&<p role="alert">{resolution.error}</p>}
 </div>;
}
