import type {CharacterRecord} from './character-document.js';
import type {PolymorphForm} from './polymorph-form.js';
const projection=Symbol('polymorph-view');
type View=CharacterRecord&{[projection]?:{original:CharacterRecord;form:PolymorphForm}};
/** Enumerable symbols survive transient object spreads but are omitted by JSON serialization. */
export function bindPolymorphView(view:CharacterRecord,original:CharacterRecord,form:PolymorphForm){
 Object.defineProperty(view,projection,{value:{original,form},enumerable:true});return view;
}
export const polymorphFormFor=(character:CharacterRecord)=>(character as View)[projection]?.form;
export const originalPolymorphCharacter=(character:CharacterRecord)=>(character as View)[projection]?.original??character;
