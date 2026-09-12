import type { ComputedCharacter } from '../src/engine/types.js';

export function createComputedSnapshot(computed: ComputedCharacter, generatedAt = new Date().toISOString()) {
  return {
    version: 2 as const,
    generatedAt,
    totalLevel: computed.input.classes.reduce((sum, entry) => sum + entry.level, 0),
    abilityScores: computed.abilityScores,
    abilityModifiers: computed.abilityModifiers,
    maxHp: computed.maxHp,
    proficiencyBonus: computed.proficiencyBonus,
    size: computed.size,
    speed: computed.speed,
    armorClass: computed.armorClass,
    initiative: computed.initiative,
    savingThrowProficiencies: [...computed.savingThrowProfs],
    skillProficiencies: [...computed.skillProfs],
    skillExpertise: [...computed.skillExpertise],
    skillHalfProficiency: computed.skillHalfProficiency,
    skillBonuses: computed.skillBonuses,
    armorProficiencies: computed.armorProfs,
    weaponProficiencies: computed.weaponProfs,
    toolProficiencies: computed.toolProfs,
    toolExpertise: [...computed.toolExpertise],
    languages: computed.languages,
    resistances: computed.resistances,
    visions: computed.visions,
    capabilities: computed.capabilities,
    spellcastingAbility: computed.spellcastingAbility,
    spellcastingStats: computed.spellcastingStats,
    effectiveCasterLevel: computed.effectiveCasterLevel,
    spellSlots: computed.spellSlots,
    pactSlots: computed.pactSlots,
    pactLevel: computed.pactLevel,
    totalWeight: computed.totalWeight,
    carryingCapacity: computed.carryingCapacity,
    weaponAttacks: computed.weaponAttacks,
    warnings: computed.warnings,
  };
}

export type ComputedCharacterSnapshot = ReturnType<typeof createComputedSnapshot>;
