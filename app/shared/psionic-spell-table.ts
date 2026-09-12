export const psionicSpellTable = [
 {at:1,level:1,spell:'arms-of-hadar'}, {at:1,level:1,spell:'dissonant-whispers'}, {at:1,level:0,spell:'mind-sliver'},
 {at:3,level:2,spell:'calm-emotions'}, {at:3,level:2,spell:'detect-thoughts'},
 {at:5,level:3,spell:'hunger-of-hadar'}, {at:5,level:3,spell:'sending'},
 {at:7,level:4,spell:'black-tentacles'}, {at:7,level:4,spell:'summon-aberration'},
 {at:9,level:5,spell:'telepathic-bond'}, {at:9,level:5,spell:'telekinesis'},
] as const;
export function isPsionicReplacement(originalLevel:number,spell:{level:number;school:string;classes:readonly string[]}){
 return spell.level===originalLevel && ['divination','enchantment'].includes(spell.school) && spell.classes.some(c=>['sorcerer','warlock','wizard'].includes(c));
}
