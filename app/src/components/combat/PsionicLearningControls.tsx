import {hasClockworkMagic,activeClockworkSpells} from '../../../shared/clockwork-spells';
import {useEffect,useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {CharacterAction} from '../../../shared/character-action';
import {readCombatState} from '../../../shared/combat';
import {hasPsionicSpells,activePsionicSpells} from '../../../shared/psionic-spells';
import {api,type SpellSummary} from '../../lib/api';
import {useCombatResolution} from './useCombatResolution';
import {combatInput,combatPrimary} from './styles';
type Props={clockwork?:boolean;character:CharacterRecord;zh:boolean;busy:boolean;onAction:(a:CharacterAction)=>Promise<boolean>};
export function PsionicLearningControls(props:Props){
 const available=props.clockwork?hasClockworkMagic(props.character):hasPsionicSpells(props.character),[catalog,setCatalog]=useState<SpellSummary[]>([]),[failed,setFailed]=useState(false);
 useEffect(()=>{if(!available)return;let live=true;Promise.all(['sorcerer','warlock','wizard'].map(cls=>api.getSpells({class:cls}))).then(rows=>{if(live)setCatalog([...new Map(rows.flat().map(s=>[s.id,s])).values()]);}).catch(()=>{if(live)setFailed(true);});return()=>{live=false;};},[available]);
 if(!available)return null;
 const state=readCombatState(props.character.combat_state_json).classState.sorcerer[props.clockwork?'clockwork':'psionic'];
 return <PsionicForm key={JSON.stringify([props.character.id,state])} {...props} catalog={catalog} failed={failed}/>;
}
function PsionicForm({character,zh,busy,onAction,catalog,failed,clockwork}:Props&{catalog:SpellSummary[];failed:boolean}){
 const l=(a:string,b:string)=>zh?a:b,state=readCombatState(character.combat_state_json).classState.sorcerer[clockwork?'clockwork':'psionic'],rows=clockwork?activeClockworkSpells(character):activePsionicSpells(character),resolution=useCombatResolution(character,busy,onAction);
 const manifestations=zh?['幽灵齿轮悬浮在身后','眼中旋转着时钟指针','皮肤泛出黄铜光泽','漂浮的公式与几何物体覆盖身体','施法法器暂时变成微型发条机构','自己与受魔法影响者听到齿轮滴答或钟声']:['Spectral cogwheels hover behind you','Clock hands spin in your eyes','Your skin glows with a brassy sheen','Floating equations and geometric objects overlay your body','Your focus temporarily becomes a Tiny clockwork mechanism','You and creatures affected by your magic hear ticking gears or a ringing clock'];
 const manifest=readCombatState(character.combat_state_json).classState.sorcerer.clockworkManifest;
 const [manifestChoice,setManifestChoice]=useState(String(manifest??1));
 const [at,setAt]=useState(String(state?.pending[0]??'')),[slot,setSlot]=useState(''),[spell,setSpell]=useState('');
 const selected=rows.find(r=>r.spell===slot),candidates=catalog.filter(s=>s.level===selected?.level&&(clockwork?['abjuration','transmutation']:['divination','enchantment']).includes(s.school_id??'')&&!rows.some(r=>r.current===s.id));
 const name=(id:string)=>{const s=character.spells.find(s=>s.spell_id===id)??catalog.find(s=>s.id===id);return (zh?s?.name_zh:s?.name_en)||s?.name_en||id;};
 return <details data-testid={clockwork?"clockwork-learning":"psionic-learning"} className="my-4 min-w-0 rounded border border-border p-3 text-sm"><summary>{clockwork?l('时钟魔法 · 升级替换','Clockwork Magic · level-up replacement'):l('灵能法术 · 升级替换','Psionic Spells · level-up replacement')}</summary><div className="space-y-3 pt-3">
 <p>{clockwork?l('每个新术士等级可替换一项同环赠法，须来自术士、邪术师或法师法术表的防护／变化学派。独立于普通已知法术替换；游戏行动或休息关闭未用机会。','Each new sorcerer level permits one same-level abjuration or transmutation bonus-spell replacement from the sorcerer, warlock or wizard list. Independent of ordinary replacements; gameplay or rest closes unused opportunities.'):l('每个新术士等级可替换一项赠法（含戏法），须同环且属于术士、邪术师或法师的预言／惑控法术。不占普通已知法术替换机会；开始游戏行动或休息后关闭未用机会。','At each new sorcerer level, replace one bonus spell (including a cantrip) with a same-level divination or enchantment spell from the sorcerer, warlock or wizard list. This is separate from ordinary known-spell replacement. Gameplay or rest closes unused opportunities.')}</p>
 {clockwork&&<div data-testid="clockwork-manifestation"><label>{l('施法时的秩序显现','Manifestation of Order while casting')}<select data-testid="clockwork-manifest-choice" className={combatInput} value={manifestChoice||String(manifest??1)} onChange={e=>setManifestChoice(e.target.value)}>{manifestations.map((v,i)=><option key={i} value={i+1}>{v}</option>)}</select></label><button data-testid="clockwork-manifest-save" className={combatPrimary} disabled={busy} onClick={()=>void resolution.run({ability:'clockwork-manifestation',choice:Number(manifestChoice||manifest||1)}).then(ok=>{if(ok)setManifestChoice('');})}>{l('保存选择','Save choice')}</button><button className={combatPrimary} disabled={busy} onClick={()=>void resolution.run({ability:'clockwork-manifestation'}).then(ok=>{if(ok)setManifestChoice('');})}>{l('掷d6随机选择','Roll d6 to choose')}</button>{manifest&&<p>{l('当前：','Current: ')}{manifestations[manifest-1]}</p>}</div>}
 <ul>{rows.map(r=><li key={r.spell}>{name(r.current)} · {l(`${r.level}环`, `Level ${r.level}`)}</li>)}</ul>
 {!state?.pending.length?<p>{l('当前没有未使用的升级替换机会。','No unused level-up replacement opportunity.')}</p>:<>
 <label className="block">{l('使用哪一级机会','Use level-up opportunity')}<select data-testid="psionic-level" className={combatInput} value={at} onChange={e=>{setAt(e.target.value);setSlot('');setSpell('');}}>{state.pending.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
 <label className="block">{l('替换赠法','Bonus spell to replace')}<select data-testid="psionic-slot" className={combatInput} value={slot} onChange={e=>{setSlot(e.target.value);setSpell('');}}><option value="">{l('选择赠法','Choose a bonus spell')}</option>{rows.filter(r=>r.at<=Number(at)&&!state.changes.some(c=>c.slot===r.spell&&c.at>Number(at))).map(r=><option key={r.spell} value={r.spell}>{name(r.current)}</option>)}</select></label>
 <label className="block">{l('学习新法术','New spell')}<select data-testid="psionic-new" className={combatInput} value={spell} onChange={e=>setSpell(e.target.value)}><option value="">{l('选择同环法术','Choose a same-level spell')}</option>{candidates.map(s=><option key={s.id} value={s.id}>{(zh?s.name_zh:s.name_en)||s.name_en}</option>)}</select></label>
 <button data-testid="psionic-replace" className={combatPrimary} disabled={busy||!slot||!spell||!candidates.some(s=>s.id===spell)} onClick={()=>void resolution.run({ability:clockwork?'clockwork-replace':'psionic-replace',at:Number(at),slot,spell})}>{l('确认升级替换','Confirm level-up replacement')}</button></>}
 {failed&&<p role="alert">{l('法术目录加载失败，请刷新。','Spell catalog failed to load; refresh to retry.')}</p>}
 {resolution.error&&<p role="alert">{l('替换失败，请核对等级机会与法术。','Replacement failed; check the level-up opportunity and spell.')}</p>}
 </div></details>;
}
