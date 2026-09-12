import type {z} from 'zod';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {polymorphSpellAdjustment,saveSpellAdjustmentSchema} from './save-spell-adjustment-state.js';
import {pendingPolymorphSave,currentPolymorphSave} from './surge-polymorph-save.js';
export const saveSpellNames={bless:['祝福术','Bless'],bane:['祸害术','Bane'],resistance:['抵抗术','Resistance']} as const;
export function resolvePolymorphSaveSpell(combat:CombatState,input:z.input<typeof polymorphSpellAdjustment>,id:string,die:(sides:number)=>number){
 const s=polymorphSpellAdjustment.parse(input),pending=pendingPolymorphSave(combat),original=currentPolymorphSave(combat);
 if(!pending||pending.cast.id!==s.castId||!original||original.id!==s.rollId)throw new CharacterRuntimeError('Choose the current pending Polymorph saving throw');
 if(original.saveSpellAdjustments?.some(a=>a.spellId===s.spellId))throw new CharacterRuntimeError('The same spell cannot modify this saving throw twice');
 if(original.saveSpellAdjustments?.some(a=>a.caster.trim().toLocaleLowerCase()===s.caster.trim().toLocaleLowerCase()))throw new CharacterRuntimeError('One caster cannot concentrate on multiple spells for the same saving throw');
 if(s.spellId==='resistance'&&!s.resistanceUnused)throw new CharacterRuntimeError('Confirm this Resistance has not already been used');
 if(s.spellId==='resistance'&&combat.classState.sorcerer.surge?.polymorphs?.some(r=>r.spellAdjustments?.some(a=>a.spellId==='resistance'&&a.caster.trim().toLocaleLowerCase()===s.caster.trim().toLocaleLowerCase()&&a.source===s.source&&a.sourceEnded)))throw new CharacterRuntimeError('This recorded Resistance has already been consumed');
 if(s.spellId!=='resistance'&&s.resistanceUnused)throw new CharacterRuntimeError('Only Resistance is consumed after one saving throw');
 if(original.rows.length>=40)throw new CharacterRuntimeError('This saving throw has reached its adjustment limit');
 const rolled=s.roll??die(4),adjustment=s.spellId==='bane'?-rolled:rolled;
 const evidence=saveSpellAdjustmentSchema.parse({id,rollId:original.id,spellId:s.spellId,caster:s.caster,source:s.source,die:rolled,adjustment,sourceEnded:s.spellId==='resistance'});
 const [name,nameEn]=saveSpellNames[s.spellId],total=original.total+adjustment;
 const result:RollRecord={...structuredClone(original),id,adjustmentOf:original.id,polymorphSaveId:pending.cast.id,name,nameEn,at:new Date().toISOString(),manual:original.manual||s.roll!==undefined,total,
  geniusSaveWindow:{save:'wis',dc:pending.dc,open:true},saveSpellAdjustments:[...(original.saveSpellAdjustments??[]),evidence],
  formula:`${original.formula} ${adjustment<0?'-':'+'} ${rolled}`,
  rows:[...original.rows,{name:`${s.caster} · ${name}`,nameEn:`${s.caster} · ${nameEn}`,dice:[rolled],bonus:0,total:adjustment,operation:adjustment<0?'subtract':'add',damageType:''}]};
 if(result.genius){result.genius.baseTotal=total-result.genius.bonus;result.genius.outcome=total>=pending.dc?'passed':'failed';}
 if(result.favoredByGods)result.favoredByGods.outcome=total>=pending.dc?'passed':'failed';
 for(const previous of combat.history)if(previous.geniusSaveWindow)previous.geniusSaveWindow.open=false;
 combat.history=[result,...combat.history].slice(0,20);
 return {name,nameEn,summary:`${s.caster}的${name}：${original.total} ${adjustment<0?'−':'+'} ${rolled} = ${total}${evidence.sourceEnded?'；该抵抗术已使用并结束':''}`,summaryEn:`${s.caster}'s ${nameEn}: ${original.total} ${adjustment<0?'-':'+'} ${rolled} = ${total}${evidence.sourceEnded?'; that Resistance is consumed and ends':''}`};
}
