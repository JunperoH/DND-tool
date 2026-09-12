import {z} from 'zod';
import {wildShapeFormSchema,type WildShapeForm} from './wild-shape-form-schema.js';
export const polymorphFormSchema=wildShapeFormSchema.omit({source:true}).extend({
 type:z.literal('beast'),
 source:z.object({edition:z.literal('2014'),book:z.literal("Storm King's Thunder"),page:z.literal(142),url:z.url(),base: wildShapeFormSchema.shape.source}),
});
export type PolymorphForm=z.infer<typeof polymorphFormSchema>;
/** SKT p.142 modifies the SRD goat; do not mislabel the sheep as an SRD monster. */
export function surgeSheepForm(goat:WildShapeForm):PolymorphForm{
 if(goat.id!=='goat'||goat.type!=='beast')throw new Error('The 2014 goat base is required for the sheep form');
 return polymorphFormSchema.parse({...structuredClone(goat),id:'surge-sheep',name:'绵羊',nameEn:'Sheep',size:'Small',cr:0,maxHp:3,
 hitDice:{count:1,sides:6},hitPointsFormula:'1d6',speeds:{walk:30,climb:0,swim:0,fly:0,burrow:0},actions:[],
 traits:goat.traits.filter(t=>t.name.toLowerCase()!=='charge'),descriptionEn:'Sheep form using the goat changes from Storm King’s Thunder, p.142. No effective attacks.',
 source:{edition:'2014',book:"Storm King's Thunder",page:142,url:'https://www.dndbeyond.com/monsters/sheep',base:goat.source}});
}
