import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsEmpoweredHealing} from './spell-healing.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import {cannotAct} from './conditions.js';
export const ALLIED_HEALING={
 'cure-wounds':{name:'治疗伤势',nameEn:'Cure Wounds',level:1,count:1,sides:8,upcast:1,targets:1},
 'healing-word':{name:'治愈真言',nameEn:'Healing Word',level:1,count:1,sides:4,upcast:1,targets:1},
 'mass-cure-wounds':{name:'群体疗伤术',nameEn:'Mass Cure Wounds',level:5,count:3,sides:8,upcast:1,targets:6},
 'mass-healing-word':{name:'群体治愈真言',nameEn:'Mass Healing Word',level:3,count:1,sides:4,upcast:1,targets:6},
 'prayer-of-healing':{name:'治疗祷言',nameEn:'Prayer of Healing',level:2,count:2,sides:8,upcast:1,targets:6},
 'aura-of-vitality':{name:'活力灵光',nameEn:'Aura of Vitality',level:3,count:2,sides:6,upcast:0,targets:1},
 'healing-spirit':{name:'治愈之魂',nameEn:'Healing Spirit',level:2,count:1,sides:6,upcast:1,targets:1},
 'regenerate':{name:'再生术（初始治疗）',nameEn:'Regenerate (initial healing)',level:7,count:4,sides:8,upcast:0,targets:1},
} as const;
const spellId=z.enum(['cure-wounds','healing-word','mass-cure-wounds','mass-healing-word','prayer-of-healing','aura-of-vitality','healing-spirit','regenerate']);
export const alliedHealingSelections=[
 z.object({ability:z.literal('empower-allied-healing'),sourceRollId:z.string().uuid(),caster:z.string().trim().min(1).max(100),spellId,level:z.number().int().min(1).max(9),targets:z.array(z.string().trim().min(1).max(100)).min(1).max(6),bonus:z.number().int().min(-100).max(100),original:z.array(z.number().int().min(1).max(8)).min(1).max(9),selected:z.array(z.number().int().min(0).max(8)).min(1).max(9),rolls:z.array(z.number().int().min(1).max(8)).max(9).optional(),withinFiveFeet:z.literal(true),spellDiceNow:z.literal(true),eligibleTargets:z.literal(true)}),
 z.object({ability:z.literal('apply-allied-healing'),id:z.string().uuid(),appliedOnTargets:z.literal(true)}),
] as const;
const schema=z.discriminatedUnion('ability',alliedHealingSelections);
export const isAlliedHealing=(s:{ability:string}):s is z.input<typeof schema>=>alliedHealingSelections.some(v=>v.shape.ability.value===s.ability);
export function resolveAlliedHealing(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:z.input<typeof schema>,id:string,die:(sides:number)=>number,tabletop=false){
 const s=schema.parse(input),state=combat.classState.sorcerer;
 if(s.ability==='apply-allied-healing'){
  const saved=state.alliedHealing.find(r=>r.id===s.id);if(!saved||saved.applied)throw new CharacterRuntimeError('Choose an unresolved allied healing receipt');
  saved.applied=true;return {runtime:current,name:'强效治疗',nameEn:'Empowered Healing',summary:'已在目标卡处理盟友治疗',summaryEn:'Allied healing applied on target sheets'};
 }
 if(!ownsEmpoweredHealing(c)||cannotAct(c,combat)||current.currentHp<=0||state.healingUsedTurn===combat.classState.turn)throw new CharacterRuntimeError('Empowered Healing requires a conscious Divine Soul and an unused turn');
 if(state.alliedHealing.some(r=>r.sourceRollId===s.sourceRollId))throw new CharacterRuntimeError('This allied healing roll was already empowered');
 const rule=ALLIED_HEALING[s.spellId],count=rule.count+(s.level-rule.level)*rule.upcast;
 if(s.level<rule.level||s.original.length!==count||s.original.some(n=>n>rule.sides)||s.targets.length>rule.targets||new Set(s.targets.map(t=>t.toLocaleLowerCase())).size!==s.targets.length)throw new CharacterRuntimeError('The spell level, healing dice or targets do not match this spell');
 if(s.spellId==='regenerate'&&s.bonus!==15)throw new CharacterRuntimeError('Regenerate initial healing adds 15');
 if(['aura-of-vitality','healing-spirit'].includes(s.spellId)&&s.bonus!==0)throw new CharacterRuntimeError('This healing spell does not add an ability modifier');
 if(new Set(s.selected).size!==s.selected.length||s.selected.some(n=>n>=count))throw new CharacterRuntimeError('Choose each healing die once');
 const replacements=s.rolls??s.selected.map(()=>die(rule.sides));if(replacements.length!==s.selected.length||replacements.some(n=>!Number.isInteger(n)||n<1||n>rule.sides))throw new CharacterRuntimeError('Enter one replacement per selected healing die');
 const retained=tabletop?[]:state.alliedHealing.filter(r=>!r.applied);if(retained.length>=40)throw new CharacterRuntimeError('Confirm earlier allied healing on target sheets first');
 const runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:1}),values=[...s.original];s.selected.forEach((index,i)=>{values[index]=replacements[i];});
 const result={id,sourceRollId:s.sourceRollId,turn:combat.classState.turn,caster:s.caster,spellId:s.spellId,name:rule.name,nameEn:rule.nameEn,level:s.level,targets:s.targets,withinFiveFeet:true as const,sides:rule.sides,bonus:s.bonus,original:s.original,values,selected:s.selected,total:Math.max(0,values.reduce((a,b)=>a+b,s.bonus)),applied:tabletop};
 state.alliedHealing=[result,...retained,...state.alliedHealing.filter(r=>tabletop||r.applied)].slice(0,40);state.healingUsedTurn=combat.classState.turn;
 const history:RollRecord={id,at:new Date().toISOString(),sourceActionId:`spell:${s.spellId}`,name:`${s.caster} · ${rule.name} · 强效治疗`,nameEn:`${s.caster} · ${rule.nameEn} · Empowered Healing`,target:s.targets.join(', ').slice(0,100),kind:'damage',purpose:'healing',mode:'normal',critical:false,manual:true,formula:`${count}d${rule.sides}+${s.bonus}`,total:result.total,rows:[{name:rule.name,nameEn:rule.nameEn,damageType:'healing',dice:values,bonus:s.bonus,total:result.total}]};
 const original={...structuredClone(history),id:crypto.randomUUID(),name:`${s.caster} · ${rule.name} · 原始治疗骰`,nameEn:`${s.caster} · ${rule.nameEn} · Original healing dice`,total:Math.max(0,s.original.reduce((a,b)=>a+b,s.bonus)),rows:[{...history.rows[0],dice:s.original,total:Math.max(0,s.original.reduce((a,b)=>a+b,s.bonus))}]};history.adjustmentOf=original.id;
 combat.history=[history,original,...combat.history].slice(0,20);
 return {runtime,name:'强效治疗',nameEn:'Empowered Healing',summary:`${s.caster}的治疗骰已重掷；治疗 ${result.total}，消耗1术法点`,summaryEn:`Rerolled ${s.caster}'s healing dice: ${result.total} healing; spent 1 sorcery point`};
}
