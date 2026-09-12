import type {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {CombatRules} from './class-combat.js';
import type {surgeCastFailure} from './surge-cast-failure-state.js';
import {armorEffects} from './armor-rules.js';
import {isRaging} from './combat-character.js';
import {surgeAreaSpell} from './surge-area-state.js';

const spells:Record<number,string>={7:'fireball',9:'magic-missile',45:'levitate',77:'polymorph',85:'mirror-image',87:'fly'};
type Failure=z.infer<typeof surgeCastFailure>;
/** Freeze hard casting prohibitions when the selected result becomes known. */
export function surgeCastingFailure(c:CharacterRecord,combat:CombatState,result:number,rules?:Pick<CombatRules,'spell'>&Partial<Pick<CombatRules,'equipment'>>):Failure|null{
 const spellId=surgeAreaSpell(result)??spells[result%2===0?result-1:result];if(!spellId)return null;
 const fail=(reason:Failure['reason'],message:string,messageEn:string):Failure=>({spellId,at:new Date().toISOString(),reason,message,messageEn});
 if(combat.classState.polymorph)return fail('polymorph','变形术当前形态不能施法','The current Polymorph form cannot cast spells');
 if(isRaging(c,combat))return fail('rage','狂暴期间不能施法','Rage prevents spellcasting');
 if(armorEffects(c,rules?.equipment).untrained.length)return fail('armor','穿戴未熟练护甲或盾牌，不能施法','Untrained armor or shield prevents spellcasting');
 // Beast Spells only permits druid spells; these castings belong to the sorcerer.
 if(combat.classState.druid.shape)return fail('wild-shape','荒野形态不能施放此术士法术','Wild Shape cannot cast this sorcerer spell');
 // Every spell directly cast by this table has a verbal component in the 2014 rules.
 if((combat.classState.sorcerer.surge?.mute?.seconds??0)>0)return fail('verbal','当前无法提供所需言语成分','The required verbal component cannot be provided');
 return null;
}
