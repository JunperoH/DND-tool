import type { CharacterRecord } from '../../../shared/character-document';
import { armorEffects, armorSpellIssue } from '../../../shared/armor-rules';

export function ArmorNotice({ character, zh }: { character: CharacterRecord; zh: boolean }) {
  const armor = armorEffects(character);
  if (!armor.untrained.length && !armor.stealth.length) return null;
  return <div data-testid="armor-effects" className="[overflow-wrap:anywhere] space-y-1 rounded-md border border-[#d8bdae] bg-[#fff7ef] p-3 text-sm">
    <strong>{zh ? '当前装备限制' : 'Current armor effects'}</strong>
    {!!armor.untrained.length && <><p>{armorSpellIssue(character, zh)}</p><p>{zh ? '力量／敏捷相关的攻击、检定和豁免具有劣势；其他优势仍可与之抵消。' : 'STR/DEX attacks, checks and saves have disadvantage; other advantage still cancels it.'}</p></>}
    {!!armor.stealth.length && <p>{zh ? `敏捷（隐匿）劣势：${armor.stealth.map(i => i.name).join('、')}` : `Dexterity (Stealth) disadvantage: ${armor.stealth.map(i => i.nameEn).join(', ')}`}</p>}
  </div>;
}
