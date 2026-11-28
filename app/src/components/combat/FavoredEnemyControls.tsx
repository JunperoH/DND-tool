import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { enemyLevels,activeEnemies } from '../../../shared/ranger-enemies';
import { ENEMY_TYPES,enemyTypeLabels,enemyChoiceLabel,type EnemyChoice,type EnemyCheckChoice,type SavedEnemy } from '../../../shared/ranger-enemy-state';
import { useCombatResolution } from './useCombatResolution';
import { combatInput,combatPrimary } from './styles';
type Props={character:CharacterRecord;zh:boolean;busy:boolean;onAction:(action:CharacterAction)=>Promise<boolean>};
function EnemySlot({level,saved,...props}:Props&{level:1|6|14;saved?:SavedEnemy}){
 const {character,zh,busy}=props,l=(cn:string,en:string)=>zh?cn:en,resolution=useCombatResolution(character,busy,props.onAction);
 const [choice,setChoice]=useState<EnemyChoice>(saved?.choice??{kind:'type',type:'aberration'}),[speaks,setSpeaks]=useState(saved?.speaks??false),[language,setLanguage]=useState(saved?.language??''),[confirmed,setConfirmed]=useState(false);
 const valid=choice.kind==='type'||choice.races.every(r=>r.trim())&&choice.races[0].trim().toLowerCase()!==choice.races[1].trim().toLowerCase();
 return <fieldset disabled={busy} className="min-w-0 space-y-2 rounded border border-success-edge p-3" data-testid={`favored-enemy-slot-${level}`}>
  <legend>{l(`${level} 级宿敌`, `Level ${level} favored enemy`)}</legend>
  {saved&&<p data-testid="saved-favored-enemy">{l('已保存','Saved')}: {enemyChoiceLabel(saved.choice,zh)}{saved.language&&` · ${saved.language}`}</p>}
  <label className="block">{l('宿敌类型','Favored enemy type')}<select className={combatInput} aria-label={l('宿敌类型','Favored enemy type')} value={choice.kind==='type'?choice.type:'humanoid'} onChange={e=>{setChoice(e.target.value==='humanoid'?{kind:'humanoids',races:['','']}:{kind:'type',type:e.target.value as typeof ENEMY_TYPES[number]});setConfirmed(false);}}>{ENEMY_TYPES.map(type=><option key={type} value={type}>{enemyTypeLabels[type][zh?0:1]}</option>)}<option value="humanoid">{l('两个人形种族','Two humanoid races')}</option></select></label>
  {choice.kind==='humanoids'&&([0,1] as const).map(index=><label key={index} className="block">{l(`人形种族 ${index+1}`,`Humanoid race ${index+1}`)}<input className={combatInput} maxLength={60} value={choice.races[index]} onChange={e=>{const races:[string,string]=[...choice.races];races[index]=e.target.value;setChoice({kind:'humanoids',races});}}/></label>)}
  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={speaks} onChange={e=>{setSpeaks(e.target.checked);setLanguage('');setConfirmed(false);}}/>{l('这些宿敌会使用语言','These enemies speak a language')}</label>
  {speaks&&<><label className="block">{l('学习的宿敌语言','Learned enemy language')}<input className={combatInput} maxLength={80} value={language} onChange={e=>setLanguage(e.target.value)}/></label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{l('已确认这是所选宿敌使用的语言','Confirmed this language is spoken by the chosen enemies')}</label></>}
  <button className={combatPrimary} disabled={!valid||(speaks&&(!language.trim()||!confirmed))} onClick={()=>void resolution.run({ability:'configure-favored-enemy',level,choice,speaks,language:speaks?language.trim():'',languageSpokenByEnemy:confirmed})}>{l('保存宿敌选择','Save favored enemy choice')}</button>
  {resolution.error&&<p role="alert">{l('未保存：检查等级、重复宿敌与语言资格。','Not saved: check level, duplicate enemies and language eligibility.')}</p>}
 </fieldset>;
}
export function FavoredEnemyControls(props:Props){
 const {character,zh}=props,combat=readCombatState(character.combat_state_json),choices=activeEnemies(character,combat);
 return <div className="min-w-0 space-y-3 text-sm" data-testid="favored-enemy-controls"><p>{zh?'记录宿敌类型，或两个人形种族。追踪该类宿敌的感知（求生）及回忆其信息的智力检定具有优势；不会增加攻击伤害。':'Choose an enemy type or two humanoid races. WIS Survival to track them and INT checks to recall information about them have advantage. This does not add attack damage.'}</p>{enemyLevels(character).map(level=>{const saved=choices.find(row=>row.level===level);return <EnemySlot {...props} key={`${level}:${saved?.id??'new'}`} level={level} saved={saved}/>;})}</div>;
}
export function FavoredEnemyCheckControls({character,zh,value,onChange}:{character:CharacterRecord;zh:boolean;value?:EnemyCheckChoice;onChange:(value:EnemyCheckChoice|undefined)=>void}){
 const choices=activeEnemies(character,readCombatState(character.combat_state_json)),l=(cn:string,en:string)=>zh?cn:en;
 if(!choices.length&&!value)return null;
 return <fieldset className="min-w-0 space-y-2 rounded border border-success-edge p-3" data-testid="favored-enemy-check-controls"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!value} onChange={e=>onChange(e.target.checked?{target:'',type:'aberration',purpose:'track',confirmed:true}:undefined)}/>{l('本次追踪宿敌或回忆其信息','Track a favored enemy or recall information about it')}</label>
 {value&&<><p>{l('当前宿敌','Current favored enemies')}: {choices.map(row=>enemyChoiceLabel(row.choice,zh)).join(' · ')}</p>
 <label className="block">{l('宿敌检定用途','Favored enemy check purpose')}<select className={combatInput} aria-label={l('宿敌检定用途','Favored enemy check purpose')} value={value.purpose} onChange={e=>onChange({...value,purpose:e.target.value as 'track'|'recall'})}><option value="track">{l('追踪：感知（求生）','Track: WIS Survival')}</option><option value="recall">{l('回忆信息：智力','Recall information: INT')}</option></select></label>
 <label className="block">{l('本次宿敌目标','Favored enemy target')}<input className={combatInput} maxLength={100} value={value.target} onChange={e=>onChange({...value,target:e.target.value})}/></label>
 <label className="block">{l('目标生物类型','Target creature type')}<select className={combatInput} aria-label={l('目标生物类型','Target creature type')} value={value.type} onChange={e=>onChange({...value,type:e.target.value as EnemyCheckChoice['type'],race:''})}>{[...ENEMY_TYPES,'humanoid' as const].map(type=><option key={type} value={type}>{enemyTypeLabels[type][zh?0:1]}</option>)}</select></label>
 {value.type==='humanoid'&&<label className="block">{l('目标人形种族','Target humanoid race')}<input className={combatInput} maxLength={60} value={value.race??''} onChange={e=>onChange({...value,race:e.target.value})}/></label>}
 <p>{l('按桌上裁定填写目标类型与种族；系统与已保存的宿敌选择匹配。','Enter the target type and race as established at the table; these are matched to your saved choices.')}</p></>}
 </fieldset>;
}
