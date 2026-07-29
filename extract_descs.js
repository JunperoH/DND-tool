const fs = require('fs');
const path = require('path');

const srdPath = path.join(__dirname, 'data/external/5e-SRD-Spells.json');
const transPath = path.join(__dirname, 'data/seeds/spells_translations.json');

const srdSpells = JSON.parse(fs.readFileSync(srdPath, 'utf8'));
const translations = JSON.parse(fs.readFileSync(transPath, 'utf8'));

// Build a map: index -> { desc: string[] }
const srdMap = {};
for (const spell of srdSpells) {
  srdMap[spell.index] = {
    name: spell.name,
    desc: spell.desc
  };
}

console.log(`SRD spells count: ${srdSpells.length}`);
console.log(`Translation entries count: ${translations.length}`);

// Check how many translation entries have matching SRD spells
let matched = 0;
let unmatched = [];
for (const t of translations) {
  if (srdMap[t.id]) {
    matched++;
  } else {
    unmatched.push(t.id);
  }
}
console.log(`Matched: ${matched}`);
console.log(`Unmatched: ${unmatched.length}`);
if (unmatched.length > 0) {
  console.log(`Unmatched IDs: ${unmatched.join(', ')}`);
}

// Extract all descriptions for translation reference
const extract = [];
for (const t of translations) {
  const srd = srdMap[t.id];
  if (srd) {
    extract.push({
      id: t.id,
      name_en: t.name_en,
      name_zh: t.name_zh,
      desc_en: srd.desc.join('\n\n')
    });
  }
}

fs.writeFileSync(
  path.join(__dirname, 'spell_descs_extract.json'),
  JSON.stringify(extract, null, 2),
  'utf8'
);
console.log(`Extracted ${extract.length} spell descriptions to spell_descs_extract.json`);
