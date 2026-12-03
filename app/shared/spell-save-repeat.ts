// These lists describe saves by the same creature for one casting. Repeated
// damage can still occur without another save (for example, Wall of Fire).
const oneSave = new Set([
  'sapping-sting', 'magnify-gravity', 'pulse-wave', 'gravity-sinkhole', 'gravity-fissure', 'time-ravage', 'vortex-warp',
  'temporal-shunt', 'tether-essence', 'wither-and-bloom',
  'acid-splash', 'aganazzar-scorcher', 'abi-dalzim-horrid-wilting', 'animal-friendship', 'arms-of-hadar',
  'bane', 'banishment', 'blight', 'bones-of-the-earth', 'burning-hands', 'calm-emotions', 'catapult',
  'chain-lightning', 'charm-monster', 'charm-person', 'circle-of-death', 'command', 'cone-of-cold',
  'conjure-barrage', 'conjure-volley', 'contact-other-plane', 'destructive-wave', 'detect-thoughts',
  'disintegrate', 'dispel-evil-and-good', 'dissonant-whispers', 'divine-word', 'dream', 'earth-tremor',
  'earthbind', 'elemental-bane', 'enervation', 'enlarge-reduce', 'ensnaring-strike', 'entangle',
  'enthrall', 'erupting-earth', 'faerie-fire', 'finger-of-death', 'fire-storm', 'fireball',
  'flame-strike', 'freezing-sphere', 'frostbite', 'geas', 'glyph-of-warding', 'gust', 'hail-of-thorns',
  'harm', 'hellish-rebuke', 'hypnotic-pattern', 'ice-knife', 'ice-storm', 'imprisonment', 'infestation',
  'levitate', 'light', 'lightning-arrow', 'lightning-bolt', 'lightning-lure', 'mass-polymorph',
  'mass-suggestion', 'mental-prison', 'meteor-swarm', 'mind-sliver', 'mind-spike', 'modify-memory',
  'negative-energy-flood', 'phantasmal-force', 'planar-binding', 'plane-shift', 'poison-spray',
  'polymorph', 'pyrotechnics', 'raulothim-psychic-lance', 'ray-of-sickness', 'resilient-sphere',
  'reverse-gravity', 'rime-binding-ice', 'sacred-flame', 'scatter', 'scrying', 'seeming', 'shatter',
  'snilloc-snowball-swarm', 'staggering-smite', 'suggestion', 'sword-burst', 'tasha-caustic-brew',
  'tasha-mind-whip', 'tenser-transformation', 'thunder-step', 'thunderclap', 'thunderous-smite',
  'thunderwave', 'tidal-wave', 'toll-the-dead', 'true-polymorph', 'vicious-mockery', 'vitriolic-sphere',
  'wall-of-fire', 'wall-of-stone', 'wind-wall', 'word-of-radiance', 'wrathful-smite',
]);

const untilSuccess = new Set([
  'reality-break',
  'blinding-smite', 'blindness-deafness', 'cause-fear', 'compulsion', 'confusion', 'crown-of-madness',
  'dominate-beast', 'dominate-monster', 'dominate-person', 'enemies-abound', 'eyebite', 'fear',
  'feeblemind', 'hideous-laughter', 'hold-monster', 'hold-person', 'holy-weapon', 'immolation',
  'irresistible-dance', 'phantasmal-killer', 'power-word-stun', 'psychic-scream', 'ray-of-enfeeblement',
  'searing-smite', 'slow', 'snare', 'summon-greater-demon', 'sunburst', 'synaptic-static', 'wall-of-light', 'weird',
]);

// Passing a later save can change its own outcome without ending the effect.
const initiallyFailed = new Set(['bestow-curse', 'compelled-duel', 'flesh-to-stone']);

const eachTrigger = new Set([
  'dark-star', 'ravenous-void',
  'antipathy-sympathy', 'black-tentacles', 'blade-barrier', 'call-lightning', 'cloudkill', 'contagion',
  'control-water', 'control-winds', 'cordon-of-arrows', 'create-bonfire', 'dawn', 'delayed-blast-fireball',
  'draconic-transformation', 'dragon-breath', 'dust-devil', 'earthquake', 'flaming-sphere', 'forcecage',
  'grasping-vine', 'grease', 'guardian-of-faith', 'gust-of-wind', 'hallow', 'heat-metal', 'holy-aura',
  'hunger-of-hadar', 'illusory-dragon', 'incendiary-cloud', 'insect-plague', 'investiture-of-flame',
  'investiture-of-ice', 'investiture-of-stone', 'investiture-of-wind', 'maddening-darkness', 'maelstrom',
  'magic-circle', 'magic-jar', 'maximilian-earthen-grasp', 'melf-minute-meteors', 'moonbeam', 'nathair-mischief',
  'power-word-pain', 'prismatic-spray', 'prismatic-wall', 'sanctuary', 'sickening-radiance', 'sleet-storm',
  'spirit-guardians', 'stinking-cloud', 'storm-of-vengeance', 'storm-sphere', 'sunbeam', 'symbol',
  'temple-of-the-gods', 'transmute-rock', 'tsunami', 'wall-of-ice', 'wall-of-thorns', 'watery-sphere',
  'web', 'whirlwind', 'wrath-of-nature', 'zone-of-truth',
]);

export function spellSaveRepeatRule(spellId: string) {
  if (oneSave.has(spellId)) return 'once';
  if (untilSuccess.has(spellId)) return 'until-success';
  if (initiallyFailed.has(spellId)) return 'after-initial-failure';
  if (eachTrigger.has(spellId)) return 'triggered';
  return undefined;
}

// Only offer another save when the effect can keep separate results for multiple creatures.
export function tableSaveTargetLimit({spellId, baseLevel, castLevel}: {
  spellId: string; baseLevel: number; castLevel: number;
}) {
  if (['blindness-deafness', 'cause-fear', 'hold-monster', 'hold-person'].includes(spellId))
    return 1 + Math.max(0, castLevel - baseLevel);
  if (spellId === 'slow') return 6;
  if (spellId === 'psychic-scream') return 10;
  if ((spellId !== 'power-word-pain' && eachTrigger.has(spellId)) ||
      ['compulsion', 'confusion', 'fear', 'holy-weapon', 'sunburst', 'synaptic-static', 'wall-of-light', 'weird'].includes(spellId))
    return 40;
  return 1;
}
