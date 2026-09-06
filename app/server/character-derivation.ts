import type { Database } from 'sql.js';
import { getDnd5eDb, queryAll, queryOne } from './db.js';
import { attachRuleRelations, attachRuleRelationsToAll } from './rule-relations.js';
import { resolveChoiceOptions } from './choice-resolver.js';
import { buildCharacter } from '../src/engine/character-builder.js';
import { parseJson, type RuleDataProvider, type RaceData, type RaceTraitData, type SubraceData, type ClassData, type SubclassData, type ClassFeatureData, type EquipmentData, type BackgroundData, type FeatData, type SpellData, type SkillData, type CharacterInput, type AbilityScores, type CustomBackgroundDefinition } from '../src/engine/types.js';
import { createComputedSnapshot } from '../shared/computed-character.js';
import type { CharacterRecord } from '../shared/character-document.js';

/** The live sheet and creation wizard consume the same engine and rule relations. */
export class SqlRuleDataProvider implements RuleDataProvider {
  constructor(private db: Database) {}
  private async entity<T>(table: string, id: string, owner: string): Promise<T> {
    const row = queryOne(this.db, `SELECT * FROM ${table} WHERE id = ?`, [id]);
    if (!row) throw new Error(`Missing ${owner}: ${id}`);
    return attachRuleRelations(this.db, row, owner) as unknown as T;
  }
  getRace(id: string) { return this.entity<RaceData>('races', id, 'race'); }
  getRaceTrait(id: string) { return this.entity<RaceTraitData>('race_traits', id, 'race_trait'); }
  getSubrace(id: string) { return this.entity<SubraceData>('subraces', id, 'subrace'); }
  getClass(id: string) { return this.entity<ClassData>('classes', id, 'class'); }
  getSubclass(id: string) { return this.entity<SubclassData>('subclasses', id, 'subclass'); }
  getEquipment(id: string) { return this.entity<EquipmentData>('equipment', id, 'equipment'); }
  getBackground(id: string) { return this.entity<BackgroundData>('backgrounds', id, 'background'); }
  getFeat(id: string) { return this.entity<FeatData>('feats', id, 'feat'); }
  getSpell(id: string) { return this.entity<SpellData>('spells', id, 'spell'); }
  async getSkills() { return queryAll(this.db, 'SELECT * FROM skills') as unknown as SkillData[]; }
  async getClassFeatures(id: string, maxLevel: number) { return attachRuleRelationsToAll(this.db, queryAll(this.db, 'SELECT * FROM class_features WHERE class_id = ? AND level <= ? ORDER BY level, id', [id, maxLevel]), 'class_feature') as unknown as ClassFeatureData[]; }
  async getSubclassFeatures(id: string, maxLevel: number) { return attachRuleRelationsToAll(this.db, queryAll(this.db, 'SELECT * FROM class_features WHERE subclass_id = ? AND level <= ? ORDER BY level, id', [id, maxLevel]), 'class_feature') as unknown as ClassFeatureData[]; }
  async resolveRuleChoiceOptions(id: string) { return resolveChoiceOptions(this.db, id)?.options ?? []; }
}

export function liveCharacterInput(character: CharacterRecord): CharacterInput {
  const saved = parseJson<{ customBackground?: CustomBackgroundDefinition }>(character.input_json, {});
  const finalScores = { ...parseJson<AbilityScores>(character.ability_scores_json, { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }), ...parseJson<Partial<AbilityScores>>(character.custom_ability_scores_json, {}) };
  return {
    name: character.name, raceId: character.race_id ?? '', subraceId: character.subrace_id ?? undefined,
    backgroundId: character.background_id ?? '', customBackground: character.background_id === 'custom' ? saved.customBackground : undefined,
    classes: (character.classes.length ? character.classes : [{ class_id: character.class_id ?? '', subclass_id: character.subclass_id, level: character.level, hit_die_rolls: '[]' }]).map((cls) => ({ classId: cls.class_id, subclassId: cls.subclass_id ?? undefined, level: cls.level, hitDieRolls: parseJson<number[]>(cls.hit_die_rolls, []) })),
    baseAbilityScores: finalScores, abilityScoresAreFinal: true,
    levelChoices: character.levelChoices.map((choice) => ({ classId: choice.class_id, level: choice.level, type: choice.choice_type, featId: choice.feat_id ?? undefined, abilityIncreases: parseJson(choice.ability_scores_json, {}) })),
    selectedFeatIds: character.features.flatMap((feature) => feature.source_type === 'feat' && feature.feature_id ? [feature.feature_id] : []),
    ruleChoices: character.ruleChoices.map((choice) => ({ choiceId: choice.choice_id, optionType: choice.option_type, optionId: choice.option_id, ownerType: choice.owner_type ?? undefined, ownerId: choice.owner_id ?? undefined, classId: choice.class_id ?? undefined, level: choice.level, metadataJson: choice.metadata_json })),
    skillProficiencies: parseJson<string[]>(character.skill_prof_json, []),
    toolProficiencies: parseJson<string[]>(character.tool_prof_json, []), languages: parseJson<string[]>(character.language_json, []),
    inventory: character.inventory.map((item) => ({ equipmentId: item.equipment_id ?? undefined, customName: item.custom_name ?? undefined, customWeight: item.custom_weight, quantity: item.quantity, isEquipped: item.is_equipped === 1 })),
  };
}

export async function withCharacterDerivation(character: CharacterRecord | null): Promise<CharacterRecord | null> {
  if (!character || !character.race_id || !(character.classes.length || character.class_id)) return character;
  try {
    const input = liveCharacterInput(character);
    const provider = new SqlRuleDataProvider(getDnd5eDb());
    const baseline = await buildCharacter(input, provider);
    const overrides = parseJson<Record<string, number>>(character.custom_overrides_json, {});
    const proficiency = overrides.proficiencyBonus ?? character.custom_proficiency_bonus;
    const computed = proficiency == null ? baseline : await buildCharacter({ ...input, proficiencyBonusOverride: proficiency }, provider);
    const snapshot = createComputedSnapshot(computed);
    const stored = parseJson<{ maxHp?: number; pactSlots?: number; pactLevel?: number }>(character.computed_snapshot_json, {});
    // Existing max-HP defaults include the player's saved hit-die decisions.
    const defaults = { armorClass: baseline.armorClass, speed: baseline.speed, initiative: baseline.initiative, maxHp: stored.maxHp ?? baseline.maxHp, proficiencyBonus: baseline.proficiencyBonus };
    snapshot.armorClass = overrides.armorClass ?? snapshot.armorClass;
    snapshot.speed = overrides.speed ?? snapshot.speed;
    snapshot.initiative = overrides.initiative ?? snapshot.initiative;
    // Resource limits are persisted at construction time and are also the
    // authority used by runtime commands (including imported character sheets).
    snapshot.spellSlots = parseJson<number[]>(character.spell_slots_total_json, snapshot.spellSlots);
    snapshot.pactSlots = stored.pactSlots ?? snapshot.pactSlots;
    snapshot.pactLevel = stored.pactLevel ?? snapshot.pactLevel;
    character.derived = { snapshot, defaults };
  } catch {
    character.derived_error = 'rules-unavailable';
  }
  return character;
}
