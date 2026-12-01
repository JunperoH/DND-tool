import {migrateDimensionDoorRecord} from './dimension-door-migration.js';
import { equipmentRule } from './equipment-rules.js';
import {preserveDimensionDoorEvidence} from '../shared/dimension-door-companion.js';
import {captureReincarnationDeath,pendingReincarnation,chooseReincarnationBody,finishReincarnation} from '../shared/reincarnation.js';
import type {ReincarnationAction} from '../shared/reincarnation-action.js';
import type {ReincarnationPlan} from './reincarnation-plan.js';
import {prepareLinkedInspiration,applyLinkedInspiration,settleLinkedInspiration} from '../shared/inspiration-save-linked.js';
import {prepareLinkedBendLuck,applyLinkedBendLuck} from '../shared/bend-luck-linked.js';
import {preserveSelfConfusionEvidence} from '../shared/self-confusion.js';
import {advanceHasteTime} from '../shared/haste-state.js';
import {advanceLongstriderTime} from '../shared/longstrider-state.js';
import {advanceSurgeTime,endSurgePlantAfterDamage} from '../shared/wild-surge-state.js';
import {advanceAdeptLearning} from '../shared/adept-advancement.js';
import {hasMetamagicAdept} from '../shared/metamagic-points.js';
import {grantClockworkSpells,hasClockworkMagic,clockworkSpellRules} from '../shared/clockwork-spells.js';
import {advanceFleshTime} from '../shared/revelation-flesh-state.js';
import {advancePsionicLearning,validatePsionicLearning} from '../shared/psionic-learning.js';
import {hasPsionicSpells} from '../shared/psionic-spells.js';
import {grantPsionicSpells} from '../shared/psionic-spells.js';
import {advanceSpeechTime} from '../shared/telepathic-speech-state.js';
import {advanceUmbralTime} from '../shared/shadow-transform-state.js';
import {advanceHoundTime} from '../shared/hound-state.js';
import {grantShadowDarkness} from '../shared/shadow-magic.js';
import {preserveAffinityEvidence} from '../shared/elemental-affinity.js';
import {reconcileFavoredDeath} from '../shared/sorcerer-death.js';
import { preserveSpellDomainEvidence } from '../shared/spell-domain-damage.js';
import { preserveCustomAttacks, resetCustomAttackCosts } from '../shared/custom-attacks.js';
import { closeGuardianWindows } from '../shared/perfected-guardian.js';
import { closeInitiative, currentInitiative, isSurprised } from '../shared/initiative.js';
import { WINDING_PATH } from '../shared/winding-path.js';
import { openInfusionAttunementRest } from '../shared/infusion-attunement.js';
import { CLASS_BONUS_SPENT, DEFENSIVE_FIELD, syncDefensiveField, reconcileDefensiveField } from '../shared/defensive-field.js';
import { advanceSpellTempHp, reconcileSpellTempHp } from '../shared/spell-temp-hp.js';
import { expireArmorThunder } from '../shared/armor-model.js';
import { reconcileArcaneArmor } from '../shared/arcane-armor.js';
import { activeRitual } from '../shared/ritual-progress.js';
import { reconcileArtificerRitual } from '../shared/artificer-rituals.js';
import { reconcileArtificerCantrips } from '../shared/artificer-cantrips.js';
import { artificerAlwaysPrepared, initializeArtificerPreparation } from '../shared/artificer-preparation.js';
import { queueConcentrationCheck, requireConcentrationResolved, preserveConcentrationChecks, reconcileConcentrationLife } from '../shared/concentration-checks.js';
import { projectDruidCharacter } from '../shared/druid-view.js';
import { recordHitDiceHistory } from '../shared/hit-dice-history.js';
import { checkInfusionLearning, infusionKnowledge } from './infusion-learning.js';
import { planInfusionRepair, InfusionReviewError } from './infusion-review.js';
import type { InfusionRepair } from '../shared/infusion-review.js';
import { advanceInfusionLearning, initialInfusionLearning } from '../shared/infusion-advancement.js';
import { classLevel } from '../shared/combat-character.js';
import { reconcileInfusions, advanceInfusionTime, ownsInfusions } from '../shared/artificer-infusions.js';
import { closeAbilityCheckWindows } from '../shared/ability-checks.js';
import { preserveGeniusEvidence, closeGeniusSaveWindows } from '../shared/artificer-genius.js';
import { reconcileWizardRitualOwnership } from '../shared/wizard-rituals.js';
import { preserveWizardSpellEvidence } from '../shared/wizard-spells.js';
import { resolveArcaneRecovery } from '../shared/wizard-recovery.js';
import { preserveFoeSlayerSpellEvidence } from '../shared/foe-slayer.js';
import { ownsFoeSlayer } from '../shared/foe-slayer.js';
import { FOE_SLAYER } from '../shared/foe-slayer-state.js';
import { ownsFavoredFoe, reconcileFavoredFoe } from '../shared/favored-foe.js';
import { FAVORED_FOE, FAVORED_ENEMY_FEATURES } from '../shared/ranger-feature-choice.js';
import { preserveSpellPresetEvidence } from '../shared/spell-preset-evidence.js';
import { preserveMarkAttackEvidence } from '../shared/mark-attack.js';
import { advanceTargetMarkTime } from '../shared/concentration.js';
import { setConcentration } from '../shared/concentration.js';
import { advanceSpellGlyphTime } from '../shared/combat-time.js';
import { advanceSpellSummonTime } from '../shared/spell-summon-state.js';
import { advanceSpellWardTime } from '../shared/spell-ward-state.js';
import { advanceSpellWeaponTime } from '../shared/spell-weapon-state.js';
import { advanceSpellFaithfulHoundTime } from '../shared/spell-faithful-hound-state.js';
import { druidEquipmentMode, reconcileDruidEquipment } from '../shared/druid-equipment.js';
import { inventoryItemKey } from '../shared/inventory-identity.js';
import { loadDruidRuntime, syncDruidRuntime, reconcileDruidLife, recordDruidRuntime } from '../shared/druid-runtime.js';
import {originalBodyRuntime} from '../shared/polymorph-storage.js';
import { getWildShapeForm } from './wild-shape-catalog.js';
import { resolveSorcererRest } from '../shared/sorcerer-combat.js';
import { planSorcererLearningRepair, reconcileSorcererLearning, sorcererSpellReview } from './sorcerer-learning.js';
import type { SorcererLearningRepair } from '../shared/sorcerer-learning-state.js';
import { closeAttackWindow } from '../shared/cleric-domain-effects.js';
import { advanceClericTime } from '../shared/cleric-state.js';
import { emptyAttackState } from '../shared/attack-state.js';
import { advanceCreationTime, closeDancingReaction } from '../shared/creation-state.js';
import { closeGlamourMovement } from '../shared/glamour-state.js';
import { resolveBardRest } from '../shared/bard-rest.js';
import { emptyBardState } from '../shared/bard-state.js';
import { advanceBardSocialTime } from '../shared/bard-social-state.js';
import type { Database } from 'sql.js';
import { getDnd5eDb, queryAll, queryOne } from './db.js';
import {
  CHARACTER_DATA_VERSION,
  CHARACTER_EXPORT_FORMAT,
  CHARACTER_MAIN_FIELDS,
  CHARACTER_RELATION_FIELDS,
  type CharacterExportDocument,
  type CharacterPatchDocument,
  type CharacterRecord,
} from '../shared/character-document.js';
import type { CharacterAction } from '../shared/character-action.js';
import { applyConditionConsequences } from '../shared/conditions.js';
import { reconcileFeatureResources } from '../shared/character-resources.js';
import { resolveClassCombat, ClassCombatConflictError } from '../shared/class-combat.js';
import { emptyMonkCombatState, readCombatState, combatStateSchema } from '../shared/combat.js';
import { randomUUID } from 'node:crypto';
import { recordActionRoll, rollActionDie } from './action-dice.js';
import { equipmentSlot } from '../shared/equipment-slot.js';
import type { SpellData } from '../src/engine/types.js';
import { isExpansionRuleSource } from '../src/lib/source-labels.js';
import {
  applyCharacterRuntimeAction,
  characterLifeStatus,
  reconcileHitDicePools,
  type HitDicePools,
  CharacterRuntimeError,
  type CharacterResourceState,
  type CharacterRuntimeAction,
  type CharacterRuntimeState,
} from '../shared/character-runtime.js';

export { CHARACTER_DATA_VERSION, CHARACTER_EXPORT_FORMAT };
export type CharacterPayload = CharacterPatchDocument;

function insertRelations(db: Database, characterId: number, payload: CharacterPayload) {
  const classes = payload._classes;
  if (classes) {
    for (const cls of classes) {
      db.run(`
        INSERT INTO character_classes (
          character_id, class_id, subclass_id, level,
          hit_die_rolls, spellcasting_ability
        ) VALUES (?, ?, ?, ?, ?, ?)
      `, [
        characterId, cls.class_id, cls.subclass_id ?? null, cls.level ?? 1,
        cls.hit_die_rolls ?? null, cls.spellcasting_ability ?? null,
      ]);
    }
  }

  const levelChoices = payload._level_choices;
  if (levelChoices) {
    for (const choice of levelChoices) {
      db.run(`
        INSERT INTO character_level_choices (
          character_id, class_id, level, choice_type,
          ability_scores_json, feat_id, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, choice.class_id, choice.level, choice.choice_type,
        choice.ability_scores_json ?? null, choice.feat_id ?? null,
        choice.notes ?? null,
      ]);
    }
  }

  const spells = payload._spells;
  if (spells) {
    for (const spell of spells) {
      db.run(`
        INSERT INTO character_spells (
          character_id, spell_id, is_prepared, is_always_prepared,
          casting_origin, spellcasting_source, grant_owner_type, grant_owner_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, spell.spell_id, spell.is_prepared ?? 0,
        spell.is_always_prepared ?? 0,
        spell.casting_origin ?? null, spell.spellcasting_source ?? null,
        spell.grant_owner_type ?? null, spell.grant_owner_id ?? null,
      ]);
    }
  }

  const inventory = payload._inventory;
  if (inventory) {
    const keys = new Set<string>();
    for (const item of inventory) {
      const key = item.instance_id || randomUUID();
      if (keys.has(key)) throw new CharacterActionError('Inventory identities must be unique');
      keys.add(key);
      db.run(`
        INSERT INTO character_inventory (
          character_id, equipment_id, custom_name, quantity,
          is_equipped, notes, custom_weight, instance_id, item_details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, item.equipment_id ?? null, item.custom_name ?? null,
        item.quantity ?? 1, item.is_equipped ?? 0, item.notes ?? null, item.custom_weight ?? null, key, item.item_details_json ?? null,
      ]);
    }
  }

  const features = payload._features;
  if (features) {
    for (const feature of features) {
      db.run(`
        INSERT INTO character_features (
          character_id, feature_id, name, description,
          source_type, is_custom, level_gained
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, feature.feature_id ?? null, feature.name ?? '',
        feature.description ?? null, feature.source_type ?? null,
        feature.is_custom ?? 0, feature.level_gained ?? null,
      ]);
    }
  }

  const ruleChoices = payload._rule_choices;
  if (ruleChoices) {
    for (const choice of ruleChoices) {
      db.run(`
        INSERT INTO character_rule_choices (
          character_id, choice_id, option_type, option_id,
          owner_type, owner_id, class_id, level, name, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        characterId, choice.choice_id, choice.option_type, choice.option_id,
        choice.owner_type ?? null, choice.owner_id ?? null,
        choice.class_id ?? null, choice.level ?? 0, choice.name ?? null,
        choice.metadata_json ?? null,
      ]);
    }
  }
}

function replaceRelations(db: Database, characterId: number, payload: CharacterPayload) {
  let hasRelations = false;
  for (const [field, table] of CHARACTER_RELATION_FIELDS) {
    if (!Object.hasOwn(payload, field)) continue;
    hasRelations = true;
    db.run(`DELETE FROM ${table} WHERE character_id = ?`, [characterId]);
  }
  if (hasRelations) insertRelations(db, characterId, payload);
}

export function createCharacterRecord(
  db: Database,
  payload: CharacterPayload,
  rules: Database | undefined = getDnd5eDb(),
): number {
  const now = new Date().toISOString();
  const defaults: CharacterPayload = {
    name: '未命名角色',
    rule_version: 'phb2014',
    level: 1,
    ability_scores_json: '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}',
    gold: 0,
    silver: 0,
    copper: 0,
    temp_hp: 0,
    death_save_successes: 0,
    death_save_failures: 0,
    life_status: characterLifeStatus(payload.current_hp ?? payload.max_hp ?? 0, payload.death_save_failures ?? 0),
    hit_dice_used: 0,
    pact_slots_used: 0,
    feature_resources_json: '{}',
    data_version: CHARACTER_DATA_VERSION,
  };
  const values = CHARACTER_MAIN_FIELDS.map(
    (field) => payload[field] ?? defaults[field] ?? null,
  );

  db.run('BEGIN');
  try {
    db.run(`
      INSERT INTO characters (${CHARACTER_MAIN_FIELDS.join(', ')}, created_at, updated_at)
      VALUES (${CHARACTER_MAIN_FIELDS.map(() => '?').join(', ')}, ?, ?)
    `, [...values, now, now]);
    const id = Number(queryOne(db, 'SELECT last_insert_rowid() AS id')?.id);
    insertRelations(db, id, payload);
    persistInfusionLearning(db, id, rules);
    persistSorcererLearning(db, id, rules);
    persistArtificerPreparation(db, id, rules);
    persistConstructionResources(db, id, false);
    persistEquipmentAvailability(db, id);
    db.run('COMMIT');
    return id;
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

export class CharacterActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CharacterActionError';
  }
}

export class SorcererLearningError extends CharacterActionError {
  readonly messages: Array<{zh:string;en:string}>;
  constructor(message:string) { super(message); const [zh,en] = message.split(' / '); this.messages=[{zh,en:en ?? zh}]; }
}

export class CharacterConflictError extends Error {}

export class InfusionLearningError extends CharacterActionError {
  readonly messages: Array<{ zh: string; en: string }>;
  constructor(issues: string[]) {
    super(issues.join('; '));
    this.messages = issues.map(issue => { const [zh, ...en] = issue.split(' / '); return { zh, en: en.join(' / ') || zh }; });
  }
}

function persistSorcererLearning(db: Database, id: number, rules: Database | undefined = getDnd5eDb(), previous?: CharacterRecord | null, repairing = false) {
  if (!rules) return;
  const character = loadCharacterRecord(db,id,false);
  if (!character) return;
  const combat = readCombatState(character.combat_state_json);
  try {
  if(hasPsionicSpells(character)){
    const old=readCombatState(previous?.combat_state_json??character.combat_state_json).classState.sorcerer.psionic;
    if(old)validatePsionicLearning(old,id=>{const r=queryOne(rules,'SELECT level,school_id FROM spells WHERE id=?',[id]);return r?{level:Number(r.level),school:String(r.school_id),classes:queryAll(rules,'SELECT class_id FROM spell_classes WHERE spell_id=?',[id]).map(r=>String(r.class_id))}:null;});
    combat.classState.sorcerer.psionic=advancePsionicLearning(old,classLevel(character,'sorcerer'));
  }
  else if(combat.classState.sorcerer.psionic)combat.classState.sorcerer.psionic.pending=[];
  if(hasClockworkMagic(character)){
   const old=readCombatState(previous?.combat_state_json??character.combat_state_json).classState.sorcerer.clockwork;
   if(old)validatePsionicLearning(old,id=>{const r=queryOne(rules,'SELECT level,school_id FROM spells WHERE id=?',[id]);return r?{level:Number(r.level),school:String(r.school_id),classes:queryAll(rules,'SELECT class_id FROM spell_classes WHERE spell_id=?',[id]).map(r=>String(r.class_id))}:null;},clockworkSpellRules);
   combat.classState.sorcerer.clockwork=advancePsionicLearning(old,classLevel(character,'sorcerer'));
  }else if(combat.classState.sorcerer.clockwork)combat.classState.sorcerer.clockwork.pending=[];
  combat.classState.sorcerer.adeptLearning=advanceAdeptLearning(character,previous,combat.classState.sorcerer.adeptLearning);
  combat.classState.sorcerer.learning = reconcileSorcererLearning(character,previous,rules,repairing); }
  catch (error) { if (error instanceof CharacterRuntimeError) throw new SorcererLearningError(error.message); throw error; }
  db.run('UPDATE characters SET combat_state_json=? WHERE id=?',[JSON.stringify(combat),id]);
}

function persistInfusionLearning(db: Database, id: number, rules: Database | undefined = getDnd5eDb(), previous?: CharacterRecord | null) {
  const character = loadCharacterRecord(db, id, false);
  if (!character) return;
  const { issues, correctedLevels } = checkInfusionLearning(character, rules);
  if (issues.length) throw new InfusionLearningError(issues);
  for (const choiceId of correctedLevels) db.run('UPDATE character_rule_choices SET level=18 WHERE character_id=? AND choice_id=?', [id, choiceId]);
  if (!rules) return;
  const combat = readCombatState(character.combat_state_json), level = classLevel(character, 'artificer');
  const knowledge = infusionKnowledge(character, rules), oldKnowledge = previous ? infusionKnowledge(previous, rules) : knowledge;
  let learning = combat.classState.artificer.infusions.learning;
  if (!learning && previous && ownsInfusions(previous) && checkInfusionLearning(previous, rules).issues.length === 0) learning = initialInfusionLearning(classLevel(previous, 'artificer'), oldKnowledge);
  let used: number[] = [];
  if (learning) {
    try {
      const advanced = advanceInfusionLearning(learning, level, knowledge);
      learning = advanced.state; used = advanced.used;
    } catch (error) { throw new InfusionLearningError([error instanceof Error ? error.message : String(error)]); }
  } else if (ownsInfusions(character)) {
    // Old invalid builds may shed invalid/excess knowledge, but cannot use a
    // correction to invent a fresh set of level-up choices without evidence.
    if (previous && checkInfusionLearning(previous, rules).issues.length && knowledge.some(item => !oldKnowledge.some(old => old.key === item.key))) throw new InfusionLearningError(['旧注法记录需先保留合法知识并完成校正，再处理升级 / Correct the legacy infusion record while retaining legal existing knowledge before advancing']);
    learning = initialInfusionLearning(level, knowledge);
  }
  if (learning && !ownsInfusions(character)) learning.pendingLevel = null;
  combat.classState.artificer.infusions.learning = learning;
  const added = knowledge.filter(item => !oldKnowledge.some(old => old.key === item.key));
  const removed = oldKnowledge.filter(item => !knowledge.some(next => next.key === item.key));
  if (previous && (added.length || removed.length)) combat.classState.events = [{id: randomUUID(), at: new Date().toISOString(), name: '注法学习调整', nameEn: 'Infusion learning changed',
    summary: `学习：${added.map(item => item.name).join('、') || '无'}；移除：${removed.map(item => item.name).join('、') || '无'}${used.length ? `；使用 ${used.join('、')} 级替换机会` : ''}`.slice(0, 500),
    summaryEn: `Learned: ${added.map(item => item.nameEn).join(', ') || 'none'}; removed: ${removed.map(item => item.nameEn).join(', ') || 'none'}${used.length ? `; replacement levels: ${used.join(', ')}` : ''}`.slice(0, 500)}, ...combat.classState.events].slice(0, 20);
  if (learning || character.combat_state_json) db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), id]);
}

function persistEquipmentAvailability(db: Database, characterId: number) {
  const character = loadCharacterRecord(db, characterId, false);
  if (!character?.combat_state_json) return;
  for (const binding of readCombatState(character.combat_state_json).classState.artificer.infusions.items) {
    const item = character.inventory.find((item, index) => inventoryItemKey(item, index) === binding.itemKey);
    if (item && item.quantity > 1) throw new CharacterActionError('An infused object must remain a single physical item; add mundane copies as another inventory row');
  }
  for (const object of readCombatState(character.combat_state_json).classState.artificer.tinkering.objects) {
    const item = character.inventory.find((item, index) => inventoryItemKey(item, index) === object.itemKey);
    if (item && item.quantity > 1) throw new CharacterActionError('A magically tinkered object must remain a single physical item');
  }
  const combat = readCombatState(character.combat_state_json), before = JSON.stringify(combat);
  reconcileDruidEquipment(character, combat);
  for (const item of character.inventory) {
    if (item.is_equipped && combat.classState.druid.droppedEquipment.includes(inventoryItemKey(item))) {
      db.run('UPDATE character_inventory SET is_equipped = 0 WHERE id = ? AND character_id = ?', [item.id, characterId]);
    }
  }
  if (JSON.stringify(combat) !== before) db.run('UPDATE characters SET combat_state_json = ? WHERE id = ?', [JSON.stringify(combat), characterId]);
}

function armorSlot(equipmentId: unknown): string | null {
  if (!equipmentId || !getDnd5eDb()) return null;
  const rule = equipmentRule(getDnd5eDb(), String(equipmentId));
  return equipmentSlot(rule);
}

export function normalizeArmor(db: Database, characterId: number, preferredItemId?: number) {
  const occupied = new Map<string, number>();
  db.run('UPDATE character_inventory SET is_equipped=0 WHERE character_id=? AND quantity<=0', [characterId]);
  for (const item of queryAll(db, 'SELECT id, equipment_id FROM character_inventory WHERE character_id = ? AND is_equipped = 1 ORDER BY CASE WHEN id=? THEN 1 ELSE 0 END, id', [characterId, preferredItemId ?? -1])) {
    const slot = armorSlot(item.equipment_id);
    if (!slot) continue;
    const previous = occupied.get(slot);
    if (previous) db.run('UPDATE character_inventory SET is_equipped = 0 WHERE id = ? AND character_id = ?', [previous, characterId]);
    occupied.set(slot, Number(item.id));
  }
}

function artificerRitualRules() {
  const rules = getDnd5eDb();
  return rules ? {
    spell: (id: string) => queryOne(rules, 'SELECT * FROM spells WHERE id=?', [id]) as unknown as SpellData | null,
    spellClasses: (id: string) => queryAll(rules, 'SELECT class_id FROM spell_classes WHERE spell_id=?', [id]).map(row => String(row.class_id)),
  } : undefined;
}

/** Called inside the owning character transaction; keep preparation independent of editable spell rows. */
export function persistArtificerPreparation(db: Database, characterId: number, rules: Database | undefined = getDnd5eDb()) {
  if (!rules) return;
  const character = loadCharacterRecord(db, characterId, false);
  if (!character) return;
  const combat = readCombatState(character.combat_state_json);
  const spellRules = {
    spell: (id: string) => queryOne(rules, 'SELECT * FROM spells WHERE id=?', [id]) as unknown as SpellData | null,
    spellClasses: (id: string) => queryAll(rules, 'SELECT class_id FROM spell_classes WHERE spell_id=?', [id]).map(row => String(row.class_id)),
  };
  initializeArtificerPreparation(character, combat, spellRules);
  reconcileArtificerCantrips(character, combat, spellRules);
  if (combat.classState.artificer.preparation.prepared === null) return;
  const ids = [...new Set([...(combat.classState.artificer.preparation.prepared ?? []), ...artificerAlwaysPrepared(character), ...(combat.classState.artificer.cantrips?.slots.filter((id): id is string => !!id) ?? [])])];
  for (const id of ids) {
    if (!character.spells.some(spell => spell.spell_id === id) && queryOne(rules, 'SELECT id FROM spells WHERE id=?', [id]))
      db.run("INSERT INTO character_spells(character_id,spell_id,is_prepared,is_always_prepared,casting_origin,spellcasting_source) VALUES (?,?,0,0,'class','artificer')", [characterId,id]);
  }
  db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat),characterId]);
}

function persistConstructionResources(db: Database, characterId: number, closePreparation = true) {
  normalizeArmor(db, characterId);
  const character = loadCharacterRecord(db, characterId, false);
  if (!character) return;
  if (character.combat_state_json) {
    const combat = readCombatState(character.combat_state_json);
    const active = reconcileDruidLife(character, combat, runtimeStateFromRecord(character));
    applyConditionConsequences({ ...character, current_hp: active.currentHp, life_status: active.lifeStatus }, combat);
    if(!ownsFoeSlayer(character))for(const window of combat.classState.foeSlayerWindows)window.closed=true;
    reconcileFavoredFoe({ ...character, current_hp: active.currentHp, life_status: active.lifeStatus }, combat);
    reconcileInfusions(character, combat);
    combat.classState.artificer.infusions.restId = null;
    combat.classState.artificer.infusions.attunement.rest = null;
    if (closePreparation) combat.classState.artificer.arcaneArmor.restId = null;
    if (closePreparation && combat.classState.artificer.preparation.rests > 0) combat.classState.artificer.preparation.open = false;
    db.run('UPDATE characters SET combat_state_json = ? WHERE id = ?', [JSON.stringify(combat), characterId]);
  }
  db.run('UPDATE characters SET hit_dice_used = ?, hit_dice_pools_json = ?, feature_resources_json = ? WHERE id = ?', [
    character.hit_dice_used, character.hit_dice_pools_json ?? null, character.feature_resources_json, characterId,
  ]);
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try {
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function runtimeAction(action: CharacterAction): action is CharacterRuntimeAction {
  return [
    'takeDamage', 'heal', 'gainTempHp', 'recordDeathSave', 'resetDeathSaves',
    'spendSpellSlot', 'spendHitDie', 'useFeatureResource', 'shortRest', 'longRest',
    'stabilize', 'revive', 'clearTempHp',
    'returnSpellSlot', 'returnFeatureResource',
    'allocateHitDice',
  ].includes(action.type);
}

function runtimeStateFromRecord(character: CharacterRecord): CharacterRuntimeState {
  const snapshot = character.derived?.snapshot ?? parseJson<{
    spellSlots?: number[];
    pactSlots?: number;
  }>(character.computed_snapshot_json, {});
  const spellSlotsTotal = parseJson<number[]>(
    character.spell_slots_total_json,
    snapshot.spellSlots ?? [],
  );
  const spellSlotsUsed = parseJson<number[]>(character.spell_slots_used_json, []);
  while (spellSlotsUsed.length < spellSlotsTotal.length) spellSlotsUsed.push(0);
  const maxHp = Math.max(0, character.max_hp ?? 0);
  if (ownsFavoredFoe(character)) character.features = character.features.filter(feature => !FAVORED_ENEMY_FEATURES.includes(feature.feature_id ?? ''));
  const abilities = { ...parseJson<Record<string, number>>(character.ability_scores_json, {}), ...parseJson<Record<string, number>>(character.custom_ability_scores_json, {}) };
  return loadDruidRuntime(character, {
    maxHp,
    currentHp: Math.min(maxHp, Math.max(0, character.current_hp ?? maxHp)),
    lifeStatus: character.life_status,
    tempHp: Math.max(0, character.temp_hp ?? 0),
    ...(readCombatState(character.combat_state_json).tempHpSource ? {tempHpSource: readCombatState(character.combat_state_json).tempHpSource} : {}),
    deathSaveSuccesses: Math.max(0, character.death_save_successes ?? 0),
    deathSaveFailures: Math.max(0, character.death_save_failures ?? 0),
    hitDiceTotal: Math.max(1, character.level),
    hitDiceUsed: Math.max(0, character.hit_dice_used ?? 0),
    hitDicePools: parseJson<HitDicePools | undefined>(character.hit_dice_pools_json, undefined),
    constitutionModifier: Math.floor(((abilities.con ?? 10) - 10) / 2),
    spellSlotsTotal,
    spellSlotsUsed,
    createdSpellSlots: readCombatState(character.combat_state_json).classState.sorcerer.createdSlots,
    pactSlotsTotal: Math.max(0, snapshot.pactSlots ?? 0),
    pactSlotsUsed: Math.max(0, character.pact_slots_used ?? 0),
    featureResources: parseJson<Record<string, CharacterResourceState>>(
      character.feature_resources_json,
      {},
    ),
  });
}

function persistRuntimeState(db: Database, id: number, state: CharacterRuntimeState) {
  const underlying=originalBodyRuntime(state);
  const body = underlying.wildShape?.original ?? underlying;
  db.run(`
    UPDATE characters SET
      current_hp = ?, temp_hp = ?, death_save_successes = ?, death_save_failures = ?, life_status = ?,
      hit_dice_used = ?, spell_slots_used_json = ?, pact_slots_used = ?,
      feature_resources_json = ?, hit_dice_pools_json = ?, updated_at = ?
    WHERE id = ?
  `, [
    body.currentHp, state.tempHp, body.deathSaveSuccesses, body.deathSaveFailures, body.lifeStatus ?? 'alive',
    body.hitDiceUsed, JSON.stringify(state.spellSlotsUsed), state.pactSlotsUsed,
    JSON.stringify(state.featureResources), body.hitDicePools ? JSON.stringify(body.hitDicePools) : null, new Date().toISOString(), id,
  ]);
}

function requireInventoryItem(db: Database, characterId: number, itemId: number) {
  const item = queryOne(
    db,
    'SELECT * FROM character_inventory WHERE id = ? AND character_id = ?',
    [itemId, characterId],
  );
  if (!item) throw new CharacterActionError('Inventory item not found');
  return item;
}

function applyNonRuntimeAction(
  db: Database,
  character: CharacterRecord,
  action: Exclude<CharacterAction, CharacterRuntimeAction>,
) {
  switch (action.type) {
    case 'configureResource': {
      const resources = parseJson<Record<string, CharacterResourceState>>(
        character.feature_resources_json,
        {},
      );
      const existing = resources[action.resourceId];
      if (existing?.sourceId || action.resourceId.startsWith('rule:')) throw new CharacterActionError('Automatic resources follow their class rules');
      resources[action.resourceId] = {
        name: action.name,
        max: action.max,
        used: Math.min(existing?.used ?? 0, action.max),
        reset: action.reset,
      };
      db.run('UPDATE characters SET feature_resources_json = ?, updated_at = ? WHERE id = ?', [
        JSON.stringify(resources), new Date().toISOString(), character.id,
      ]);
      return;
    }
    case 'removeResource': {
      const resources = parseJson<Record<string, CharacterResourceState>>(
        character.feature_resources_json,
        {},
      );
      if (resources[action.resourceId]?.sourceId) throw new CharacterActionError('Automatic resources follow their class rules');
      delete resources[action.resourceId];
      db.run('UPDATE characters SET feature_resources_json = ?, updated_at = ? WHERE id = ?', [
        JSON.stringify(resources), new Date().toISOString(), character.id,
      ]);
      return;
    }
    case 'adjustCurrency': {
      const amount = action.gold * 100 + action.silver * 10 + action.copper;
      const balance = character.gold * 100 + character.silver * 10 + character.copper;
      const total = balance + (action.direction === 'income' ? amount : -amount);
      if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(balance) || !Number.isSafeInteger(total)) throw new CharacterActionError('Invalid currency amount');
      if (total < 0) throw new CharacterActionError('Insufficient currency');
      db.run('UPDATE characters SET gold = ?, silver = ?, copper = ?, updated_at = ? WHERE id = ?', [
        Math.floor(total / 100), Math.floor(total % 100 / 10), total % 10, new Date().toISOString(), character.id,
      ]);
      return;
    }
    case 'setCurrency':
      if (!Number.isSafeInteger(action.gold * 100 + action.silver * 10 + action.copper)) throw new CharacterActionError('Invalid currency amount');
      db.run(`
        UPDATE characters SET gold = ?, silver = ?, copper = ?, updated_at = ? WHERE id = ?
      `, [action.gold, action.silver, action.copper, new Date().toISOString(), character.id]);
      return;
    case 'addInventory':
      if (action.equipmentId) {
        const equipment = equipmentRule(getDnd5eDb(), action.equipmentId);
        if (!equipment) throw new CharacterActionError('Equipment not found');
        const settings = parseJson<{ enabledExpansionSources?: string[] }>(character.input_json, {});
        if (isExpansionRuleSource(String(equipment.source)) && !settings.enabledExpansionSources?.includes(String(equipment.source))) throw new CharacterActionError('Equipment source is not enabled');
      }
      db.run(`
        INSERT INTO character_inventory (
          character_id, equipment_id, custom_name, quantity, is_equipped, notes, custom_weight, instance_id, item_details_json
        ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)
      `, [
        character.id, action.equipmentId ?? null, action.customName ?? null,
        action.quantity, action.notes ?? null, action.customWeight ?? null, randomUUID(), action.itemDetails ? JSON.stringify(action.itemDetails) : null,
      ]);
      return;
    case 'updateInventory': {
      const item = requireInventoryItem(db, character.id, action.itemId);
      const assignments: string[] = [];
      const values: unknown[] = [];
      if (action.equipmentId !== undefined) {
        if (!action.equipmentId && !(action.customName ?? item.custom_name)) throw new CharacterActionError('A custom item needs a name');
        if (action.equipmentId) {
          const rule = equipmentRule(getDnd5eDb(), action.equipmentId);
          if (!rule) throw new CharacterActionError('Equipment not found');
          const settings = parseJson<{ enabledExpansionSources?: string[] }>(character.input_json, {});
          if (isExpansionRuleSource(rule.source) && !settings.enabledExpansionSources?.includes(rule.source!)) throw new CharacterActionError('Equipment source is not enabled');
        }
        assignments.push('equipment_id = ?'); values.push(action.equipmentId);
      }
      if (action.itemDetails !== undefined) {
        assignments.push('item_details_json = ?'); values.push(action.itemDetails ? JSON.stringify(action.itemDetails) : null);
      }
      if (action.customName !== undefined) {
        if (!action.customName && !(action.equipmentId === undefined ? item.equipment_id : action.equipmentId)) throw new CharacterActionError('A custom item needs a name');
        assignments.push('custom_name = ?'); values.push(action.customName);
      }
      if (action.customWeight !== undefined) {
        assignments.push('custom_weight = ?'); values.push(action.customWeight);
      }
      if (action.quantity !== undefined) {
        assignments.push('quantity = ?');
        values.push(action.quantity);
      }
      if (action.isEquipped !== undefined || (action.equipmentId !== undefined && action.equipmentId !== item.equipment_id)) {
        if (druidEquipmentMode(character, inventoryItemKey(item)) !== 'retained') throw new CharacterActionError('Retrieve this item before changing its equipped state');
      }
      if (action.isEquipped !== undefined) {
        assignments.push('is_equipped = ?');
        values.push(action.isEquipped ? 1 : 0);
      }
      if (action.notes !== undefined) {
        assignments.push('notes = ?');
        values.push(action.notes);
      }
      if (assignments.length === 0) throw new CharacterActionError('No inventory changes supplied');
      values.push(action.itemId, character.id);
      db.run(`
        UPDATE character_inventory SET ${assignments.join(', ')}
        WHERE id = ? AND character_id = ?
      `, values);
      if (action.isEquipped !== undefined || action.equipmentId !== undefined || action.quantity !== undefined) normalizeArmor(db, character.id, action.itemId);
      return;
    }
    case 'removeInventory':
      requireInventoryItem(db, character.id, action.itemId);
      db.run('DELETE FROM character_inventory WHERE id = ? AND character_id = ?', [
        action.itemId, character.id,
      ]);
      return;
    case 'setOverride': {
      if (action.key !== 'initiative' && action.value < 0) {
        throw new CharacterActionError(`${action.key} cannot be negative`);
      }
      if (action.key === 'maxHp' && action.value < 1) {
        throw new CharacterActionError('maxHp must be at least 1');
      }
      const overrides = parseJson<Record<string, number>>(character.custom_overrides_json, {});
      overrides[action.key] = action.value;
      if (action.key === 'maxHp') {
        db.run(`
          UPDATE characters SET custom_overrides_json = ?, max_hp = ?,
            current_hp = MIN(COALESCE(current_hp, ?), ?), updated_at = ? WHERE id = ?
        `, [
          JSON.stringify(overrides), action.value, action.value, action.value,
          new Date().toISOString(), character.id,
        ]);
      } else {
        db.run('UPDATE characters SET custom_overrides_json = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(overrides), new Date().toISOString(), character.id,
        ]);
      }
      return;
    }
    case 'resetOverride': {
      if (action.key === 'proficiencyBonus') db.run('UPDATE characters SET custom_proficiency_bonus = NULL WHERE id = ?', [character.id]);
      const overrides = parseJson<Record<string, number>>(character.custom_overrides_json, {});
      delete overrides[action.key];
      if (action.key === 'maxHp') {
        const snapshot = parseJson<{ maxHp?: number }>(character.computed_snapshot_json, {});
        if (!snapshot.maxHp || snapshot.maxHp < 1) {
          throw new CharacterActionError('Computed max HP is unavailable');
        }
        db.run(`
          UPDATE characters SET custom_overrides_json = ?, max_hp = ?,
            current_hp = MIN(COALESCE(current_hp, ?), ?), updated_at = ? WHERE id = ?
        `, [
          JSON.stringify(overrides), snapshot.maxHp, snapshot.maxHp, snapshot.maxHp,
          new Date().toISOString(), character.id,
        ]);
      } else {
        db.run('UPDATE characters SET custom_overrides_json = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(overrides), new Date().toISOString(), character.id,
        ]);
      }
    }
  }
}

export function applyCharacterAction(
  db: Database,
  characterId: number,
  action: CharacterAction,
  prepared?: { revision: number; derived: CharacterRecord['derived'] },
) {
  db.run('BEGIN');
  try {
    persistArtificerPreparation(db, characterId);
    const character = loadCharacterRecord(db, characterId, false);
    if (!character) throw new CharacterActionError('Character not found');
    const reincarnation=readCombatState(character.combat_state_json).classState.sorcerer.surge?.reincarnation;
    if(reincarnation&&pendingReincarnation(reincarnation)){
      if(action.type==='resolveClassAction'&&readCombatState(character.combat_state_json).classState.requests.includes(action.requestId)){db.run('COMMIT');return;}
      throw new CharacterActionError('Resolve immediate Reincarnate before continuing');
    }
    if(action.type!=='resolveClassAction'&&readCombatState(character.combat_state_json).classState.sorcerer.surge?.polymorphs?.some(r=>r.outcome==='pending-save'))throw new CharacterActionError('Resolve the pending Polymorph saving throw before continuing');
    if(action.type==='updateInventory'&&readCombatState(character.combat_state_json).classState.polymorph){
      const item = requireInventoryItem(db, character.id!, action.itemId);
      if(action.isEquipped!==undefined||(action.equipmentId!==undefined&&action.equipmentId!==item.equipment_id))throw new CharacterActionError('Equipment is merged into the Polymorph form; it cannot be equipped or removed');
    }
    if((action.type==='shortRest'||action.type==='longRest'||action.type==='spendHitDie')&&(action.requestId||action.expectedRevision!==undefined||(action.type==='shortRest'&&action.arcaneRecovery))){
      if(!action.requestId||action.expectedRevision===undefined)throw new CharacterActionError('A request ID and expected revision are required');
      const combat=readCombatState(character.combat_state_json);
      if(combat.classState.requests.includes(action.requestId)){db.run('COMMIT');return;}
      if(action.expectedRevision!==character.revision)throw new ClassCombatConflictError('Character changed; reload before completing the action');
    }
    if (prepared && prepared.revision !== character.revision) throw new ClassCombatConflictError('Character changed while calculating the action');
    if (prepared) character.derived = prepared.derived;
    const deathCombat=readCombatState(character.combat_state_json);
    reconcileFavoredDeath(deathCombat,runtimeStateFromRecord(character));
    const deathReplay=action.type==='resolveClassAction'&&deathCombat.classState.requests.includes(action.requestId);
    if(deathCombat.classState.sorcerer.deathSave?.status==='pending'&&!deathReplay&&!['heal','stabilize','revive'].includes(action.type)&&!(action.type==='resolveClassAction'&&['roll-favored-death-save','resolve-favored-death-save'].includes(action.selection.ability)))throw new CharacterActionError('Resolve the pending death save before continuing');

    if (action.type === 'resolveClassAction') {
      if(action.selection.ability==='dimension-door-migrate'){migrateDimensionDoorRecord(db,characterId,action.selection,action.requestId,action.expectedRevision);db.run('COMMIT');return;}
      if (action.selection.ability === 'infuse-item' && !readCombatState(character.combat_state_json).classState.requests.includes(action.requestId)) {
        persistInfusionLearning(db, characterId);
        character.combat_state_json = queryOne(db, 'SELECT combat_state_json FROM characters WHERE id=?', [characterId])?.combat_state_json as string | null;
      }
      const linkedSelection=action.selection.ability==='bend-luck'&&action.selection.targetSave&&!deathReplay?action.selection:null;
      const linkedTarget=linkedSelection?.targetSave?loadCharacterRecord(db,linkedSelection.targetSave.characterId,false):null;
      if(linkedSelection&&!linkedTarget)throw new CharacterActionError('The Bend Luck target character is unavailable');
      const linked=linkedSelection&&linkedTarget?prepareLinkedBendLuck(character,linkedTarget,linkedSelection):null;
      const inspirationSelection=action.selection.ability==='use-inspiration'&&action.selection.targetSave&&!deathReplay?action.selection:null;
      const inspiredTarget=inspirationSelection?.targetSave?loadCharacterRecord(db,inspirationSelection.targetSave.characterId,false):null;
      if(inspirationSelection&&!inspiredTarget)throw new CharacterActionError('The inspiration recipient is unavailable');
      const inspired=inspirationSelection&&inspiredTarget?prepareLinkedInspiration(character,inspiredTarget,inspirationSelection):null;
      const doorSelection=action.selection.ability==='dimension-door-companion'&&!deathReplay?action.selection:null;
      const doorCaster=doorSelection?loadCharacterRecord(db,doorSelection.casterId,false):null;
      if(doorSelection&&!doorCaster)throw new CharacterActionError('The Dimension Door caster is unavailable');
      const result = resolveClassCombat(character, runtimeStateFromRecord(character), action, rollActionDie,
        { dimensionDoorCaster:doorCaster??undefined, form: (id) => getWildShapeForm(getDnd5eDb(), id), equipment: (id) => equipmentRule(getDnd5eDb(), id),
          spell: (id) => queryOne(getDnd5eDb(), 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
          spellClasses: (id) => queryAll(getDnd5eDb(), 'SELECT class_id FROM spell_classes WHERE spell_id = ?', [id]).map((row) => String(row.class_id)) });
      if (result.replay) { db.run('COMMIT'); return; }
      const rollRecord = result.combat.history.find(roll => roll.id === action.requestId);
      if (rollRecord) recordActionRoll(rollRecord, action.selection.ability);
      if(doorSelection&&doorCaster){
        const casterCombat=readCombatState(doorCaster.combat_state_json),receipt=casterCombat.classState.spellCasts.find(c=>c.id===doorSelection.castId)!.dimensionDoor!;
        const arrival=result.combat.classState.dimensionDoorArrivals!.find(r=>r.resolution.id===action.requestId)!;
        receipt.companionPending=false;receipt.companionResolution=arrival.resolution;
        db.run('UPDATE characters SET combat_state_json=?,revision=revision+1,updated_at=? WHERE id=?',[JSON.stringify(combatStateSchema.parse(casterCombat)),new Date().toISOString(),doorCaster.id!]);
      }
      if(linked&&linkedTarget){
        applyLinkedBendLuck(character,result.combat,linked,action.requestId);
        if(!combatStateSchema.safeParse(linked.combat).success)throw new CharacterActionError('The linked saving throw exceeds combat history limits');
        db.run('UPDATE characters SET combat_state_json=?,revision=revision+1,updated_at=? WHERE id=?',[JSON.stringify(linked.combat),new Date().toISOString(),linkedTarget.id!]);
      }
      if(inspired&&inspiredTarget&&inspirationSelection){
        const evidence=applyLinkedInspiration(character,result.combat,inspired,inspirationSelection,action.requestId);
        if(evidence.moteHp&&evidence.moteChoice==='replace'){
          const targetRuntime=applyCharacterRuntimeAction(runtimeStateFromRecord(inspiredTarget),{type:'gainTempHp',amount:evidence.moteHp,replace:true});
          syncDefensiveField(inspired.combat,targetRuntime);persistRuntimeState(db,inspiredTarget.id!,targetRuntime);
        }
        if(!combatStateSchema.safeParse(inspired.combat).success)throw new CharacterActionError('The linked inspiration exceeds combat history limits');
        db.run('UPDATE characters SET combat_state_json=?,revision=revision+1,updated_at=? WHERE id=?',[JSON.stringify(inspired.combat),new Date().toISOString(),inspiredTarget.id!]);
      }
      if(action.selection.ability==='wild-surge-polymorph-resolve'){
        const castId=action.selection.castId,entry=result.combat.classState.sorcerer.surge?.polymorphs?.find(r=>r.cast.id===castId),evidence=entry?.inspiration;
        if(evidence){
          const source=loadCharacterRecord(db,evidence.sourceCharacterId,false);
          if(source&&source.id!==characterId){
            const sourceCombat=readCombatState(source.combat_state_json);
            if(settleLinkedInspiration(source,sourceCombat,evidence,characterId,castId,entry!.outcome==='saved',action.requestId))db.run('UPDATE characters SET combat_state_json=?,revision=revision+1,updated_at=? WHERE id=?',[JSON.stringify(sourceCombat),new Date().toISOString(),source.id!]);
          }
        }
      }
      if (result.infusionSplit) {
        const split = result.infusionSplit;
        const item = character.inventory.find((entry, index) => inventoryItemKey(entry, index) === split.itemKey);
        if (!item?.id || item.quantity < 2) throw new CharacterActionError('The inventory stack changed before binding magic');
        db.run('UPDATE character_inventory SET quantity = quantity - 1, is_equipped = 0 WHERE id = ? AND character_id = ?', [item.id, characterId]);
        db.run('INSERT INTO character_inventory (character_id, instance_id, equipment_id, custom_name, custom_weight, quantity, is_equipped, notes, item_details_json) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)',
          [characterId, split.instanceId, item.equipment_id, item.custom_name ?? null, item.custom_weight ?? null, item.is_equipped, item.notes ?? null, item.item_details_json ?? null]);
      }
      for (const item of character.inventory) {
        if (result.unequipInventoryKeys?.includes(inventoryItemKey(item))) db.run('UPDATE character_inventory SET is_equipped = 0 WHERE id = ? AND character_id = ?', [item.id, characterId]);
      }
      if (result.armorEquip) {
        const item = character.inventory.find(i => inventoryItemKey(i) === result.armorEquip!.itemKey);
        if (!item?.id || item.quantity !== 1) throw new CharacterActionError('Arcane Armor inventory changed');
        if (result.armorEquip.wear) for (const other of character.inventory) {
          if (other.id !== item.id && other.is_equipped && armorSlot(other.equipment_id) === 'armor') db.run('UPDATE character_inventory SET is_equipped=0 WHERE id=? AND character_id=?', [other.id, characterId]);
        }
        db.run('UPDATE character_inventory SET is_equipped=? WHERE id=? AND character_id=?', [result.armorEquip.wear ? 1 : 0, item.id, characterId]);
      }
      for(const consumption of result.inventoryConsumption??[]){
        const item=character.inventory.find((entry,index)=>inventoryItemKey(entry,index)===consumption.itemKey);
        if(!item?.id||item.quantity<consumption.quantity)throw new CharacterActionError('Ritual material inventory changed before payment');
        if(item.quantity===consumption.quantity)db.run('DELETE FROM character_inventory WHERE id = ? AND character_id = ?',[item.id,characterId]);
        else db.run('UPDATE character_inventory SET quantity = quantity - ? WHERE id = ? AND character_id = ?',[consumption.quantity,item.id,characterId]);
      }
      if(result.inventoryConsumption?.length)persistEquipmentAvailability(db,characterId);
      persistRuntimeState(db, characterId, result.runtime);
      db.run('UPDATE characters SET combat_state_json = ? WHERE id = ?', [JSON.stringify(result.combat), characterId]);
      persistArtificerPreparation(db, characterId);
    } else if (runtimeAction(action)) {
      if (action.type === 'shortRest' || (action.type === 'longRest' && !action.endConcentration)) requireConcentrationResolved(readCombatState(character.combat_state_json));
      const before = runtimeStateFromRecord(character);
      let state = applyCharacterRuntimeAction(before, action);
      if (character.combat_state_json || action.type === 'spendHitDie' || action.type === 'shortRest' || action.type === 'longRest') {
        const combat = readCombatState(character.combat_state_json);
        // End the old focus in the same transaction as rest recovery, retaining cancelled checks as history.
        if (action.type === 'longRest' && action.endConcentration) setConcentration(combat, '');
        if(action.type==='takeDamage')endSurgePlantAfterDamage(combat,before,state);
        combat.classState.sorcerer.tempestuousWindow=undefined;
        reconcileFavoredDeath(combat,state);
        combat.classState.artificer.infusions.restId = null;
        if (action.type !== 'spendHitDie') combat.classState.artificer.infusions.attunement.rest = null;
        combat.classState.artificer.preparation.open = false;
        if ((action.type === 'shortRest' || action.type === 'longRest') && currentInitiative(combat)) closeInitiative(combat, {ability: 'close-initiative-encounter', encounterId: currentInitiative(combat)!.id, combatEnded: true});
        if((action.type==='shortRest'||action.type==='longRest')&&combat.classState.sorcerer.trance){combat.classState.sorcerer.trance.remaining=0;if(action.type==='longRest')combat.classState.sorcerer.trance.used=false;}
        if(action.type==='longRest'&&combat.classState.sorcerer.balance)combat.classState.sorcerer.balance.used=0;
        if(action.type==='longRest')delete combat.classState.sorcerer.bastion;
        if(action.type==='longRest'&&combat.classState.sorcerer.cavalcade)combat.classState.sorcerer.cavalcade.used=false;
        if(action.type==='longRest'&&combat.classState.sorcerer.implosion)combat.classState.sorcerer.implosion.used=false;
        if((action.type==='shortRest'||action.type==='longRest')&&combat.classState.sorcerer.stormGuide)combat.classState.sorcerer.stormGuide.wind=null;
        if (action.type === 'shortRest' || action.type === 'longRest') advanceInfusionTime(combat, action.type === 'shortRest' ? 3600 : 28800);
        if (action.type === 'longRest' && ownsInfusions(character)) combat.classState.artificer.infusions.restId = randomUUID();
        reconcileInfusions({...character, life_status: state.lifeStatus}, combat);
        if (action.type === 'shortRest') openInfusionAttunementRest(character, combat);
        if (action.type === 'shortRest' || action.type === 'longRest') {combat.classState.artificer.infusions.windingPath.visited = []; combat.classState.artificer.infusions.windingPath.current = '';}
        if (action.type === 'takeDamage') queueConcentrationCheck(character, combat, state, action.amount, randomUUID());
        combat.classState.monk.missile = null;
        combat.classState.bard.infectious = null;
        closeAttackWindow(combat);
        closeGlamourMovement(combat);
        closeDancingReaction(combat);
        if (action.type === 'takeDamage' && combat.classState.effects.rage) combat.classState.effects.rage.sustained = true;
        if (state.currentHp === 0) { combat.classState.effects.rage = null; setConcentration(combat, ''); combat.classState.monk.dodge = false; combat.classState.monk.sequence = null; }
        if (action.type === 'shortRest' || action.type === 'longRest') {
          if(activeRitual(combat))setConcentration(combat,'');
          combat.classState.artificer.arcaneArmor.restId = randomUUID();
          combat.classState.artificer.arcaneArmor.restCount++;
          if (combat.classState.artificer.arcaneArmor.guardian) combat.classState.artificer.arcaneArmor.guardian.reactionSpent = false;
          expireArmorThunder(combat);
          resetCustomAttackCosts(combat, true);
          combat.classState.wizardSpells.signatureUsed = [];
          if(action.type==='longRest') { if (combat.classState.artificer.arcaneArmor.guardian) combat.classState.artificer.arcaneArmor.guardian.used = 0; combat.classState.artificer.arcaneArmor.fieldUsed = 0; combat.classState.wizardSpells.rests++; combat.classState.artificer.preparation.rests++; combat.classState.artificer.preparation.open = true; combat.classState.artificer.geniusUsed = 0; }
          for (const window of combat.classState.foeSlayerWindows) window.closed = true;
          combat.classState.usedThisTurn = [];
          if(action.type==='longRest'&&combat.classState.sorcerer.tides){combat.classState.sorcerer.tides.used=false;combat.classState.sorcerer.tides.armed=null;}
          if(combat.classState.sorcerer.surge){combat.classState.sorcerer.surge.window=undefined;combat.classState.sorcerer.surge.checkedTurn=undefined;}
          combat.classState.movement={turn:combat.classState.turn,spent:0,dashes:[],entries:[]};
          combat.classState.sorcerer.healingUsedTurn=null;
          combat.classState.sorcerer.bombardmentTurn=undefined;
          for(const session of combat.classState.spellRolls)for(const instance of session.instances)if(instance.damage)instance.damage.rolledTurn=undefined;
          combat.classState.sorcerer.affinityResistance=undefined;
          for(const session of combat.classState.spellRolls)for(const instance of session.instances)if(instance.damage?.healingWindow)instance.damage.healingWindow.open=false;
          for(const session of combat.classState.sorcerer.healing)for(const target of session.targets)if(target.roll)target.roll.windowOpen=false;
          combat.classState.cleric.battle.keeperUsed = false;
          combat.classState.attacks = emptyAttackState();
          combat.classState.twoWeapon = null;
          combat.classState.spellTiming = { bonus: false, other: false };
          combat.classState.ownTurn = true;
          combat.classState.attackedThisTurn = false;
          combat.classState.reactionUsed = false;
          combat.classState.effects = { rage: null, reckless: false, relentlessUses: 0 };
          combat.classState.monk = emptyMonkCombatState();
          if(action.type==='longRest'&&combat.classState.sorcerer.grave)combat.classState.sorcerer.grave.used=false;
          if(combat.classState.sorcerer.windSoul){combat.classState.sorcerer.windSoul.used=false;if(combat.classState.sorcerer.windSoul.share)combat.classState.sorcerer.windSoul.share.remaining=0;}
          advanceHasteTime(combat, action.type==='longRest'?28800:3600);
          advanceLongstriderTime(combat, action.type==='longRest'?28800:3600);
          advanceSurgeTime(combat, action.type==='longRest'?28800:3600);
          advanceSpeechTime(combat, action.type==='longRest'?28800:3600);
          advanceFleshTime(combat,action.type==='shortRest'?3600:28800);
          advanceUmbralTime(combat,action.type==='shortRest'?3600:28800);
          advanceHoundTime(combat,action.type==='shortRest'?3600:28800);
          const restSeconds = action.type === 'shortRest' ? 3600 : 28800;
          if (advanceSpellSummonTime(combat, restSeconds)) setConcentration(combat, '');
          advanceSpellWardTime(combat, restSeconds);
          advanceSpellFaithfulHoundTime(combat, restSeconds);
          if (advanceSpellWeaponTime(combat, restSeconds)) setConcentration(combat, '');
          advanceSpellGlyphTime(combat, restSeconds);
          advanceTargetMarkTime(combat, action.type === 'shortRest' ? 3600 : 28800);
          advanceSpellTempHp(combat, action.type === 'shortRest' ? 3600 : 28800);
          if (combat.spellTempHp?.some(entry => entry.castId === combat.concentrationCastId && entry.seconds === 0)) setConcentration(combat, '');
          advanceCreationTime(combat, action.type === 'shortRest' ? 3600 : 28800);
          advanceClericTime(combat, action.type === 'shortRest' ? 3600 : 28800);
          if (action.type === 'longRest') combat.classState.cleric.intervention.waitForRest = false;
          const creation = combat.classState.bard.creation;
          creation.bursts = [];
          const social = combat.classState.bard.social;
          advanceBardSocialTime(social, action.type === 'shortRest' ? 3600 : 28800);
          if (action.type === 'longRest') social.shadows = [];
          combat.classState.bard = { ...emptyBardState(), social, creation, hitDiceHealed: combat.classState.bard.hitDiceHealed };
          combat.selfEffects = combat.selfEffects.filter((effect) => !effect.expiry);
        }
        state = reconcileSpellTempHp(combat, state);
        syncDefensiveField(combat, state, action.type === 'longRest' ? 'long-rest' : undefined);
        state = resolveBardRest(character, before, state, combat, action, rollActionDie);
        if (action.type === 'shortRest') state = resolveSorcererRest(character, state, combat);
        if(action.type==='shortRest'&&action.arcaneRecovery)state=resolveArcaneRecovery(character,state,combat,action.arcaneRecovery,action.requestId!);
        if((action.type==='shortRest'||action.type==='longRest'||action.type==='spendHitDie')&&action.requestId)combat.classState.requests=[...combat.classState.requests,action.requestId].slice(-64);
        syncDruidRuntime(combat, state);
        state = reconcileDruidLife(character, combat, state);
        recordHitDiceHistory(combat, before, state, action, randomUUID());
        recordDruidRuntime(combat, before, state, action, randomUUID());
        closeAbilityCheckWindows(combat);
        closeGeniusSaveWindows(combat);
        combat.classState.sorcerer.createdSlots = state.createdSpellSlots ?? combat.classState.sorcerer.createdSlots;
        applyConditionConsequences({ ...character, current_hp: state.currentHp, life_status: state.lifeStatus }, combat);
        db.run('UPDATE characters SET combat_state_json = ? WHERE id = ?', [JSON.stringify(combat), characterId]);
      }
      persistRuntimeState(db, characterId, state);
    } else {
      applyNonRuntimeAction(db, character, action);
      if (['addInventory', 'updateInventory', 'removeInventory'].includes(action.type)) persistEquipmentAvailability(db, characterId);
    }
    const settledCombat = queryOne(db, 'SELECT combat_state_json FROM characters WHERE id=?', [characterId])?.combat_state_json as string | null;
    if (settledCombat) {
      const combat = readCombatState(settledCombat);
      const psionicReplacement=action.type==='resolveClassAction'&&['psionic-replace','clockwork-replace','clockwork-manifestation'].includes(action.selection.ability);
      if(!psionicReplacement&&combat.classState.sorcerer.clockwork?.pending.length){combat.classState.sorcerer.clockwork.pending=[];db.run('UPDATE characters SET combat_state_json=? WHERE id=?',[JSON.stringify(combat),characterId]);}
      if(!psionicReplacement&&combat.classState.sorcerer.psionic?.pending.length){combat.classState.sorcerer.psionic.pending=[];db.run('UPDATE characters SET combat_state_json=? WHERE id=?',[JSON.stringify(combat),characterId]);}
      if (!psionicReplacement && combat.classState.sorcerer.learning?.pendingLevels.length) {
        combat.classState.sorcerer.learning.pendingLevels = [];
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?',[JSON.stringify(combat),characterId]);
      }
      if (action.type !== 'resolveClassAction') {
        closeGuardianWindows(combat,'other-activity');
        if(combat.classState.sorcerer.surge)combat.classState.sorcerer.surge.window=undefined;
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?',[JSON.stringify(combat),characterId]);
      }
      if (combat.classState.artificer.arcaneArmor.current || combat.tempHpSource) {
        const settledCharacter = loadCharacterRecord(db, characterId);
        if (settledCharacter) {
          reconcileArcaneArmor(settledCharacter, combat);
          const hp = reconcileDefensiveField(settledCharacter, combat, runtimeStateFromRecord(settledCharacter));
          if (hp.tempHp !== settledCharacter.temp_hp) persistRuntimeState(db, characterId, hp);
        }
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), characterId]);
      }
      if (combat.classState.artificer.rituals.some(ritual => ritual.status === 'casting')) {
        const settledCharacter = loadCharacterRecord(db, characterId);
        if (settledCharacter) reconcileArtificerRitual(settledCharacter, combat, artificerRitualRules());
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), characterId]);
      }
      if (combat.classState.artificer.cantrips?.pendingLevels.length && !(action.type === 'resolveClassAction' && action.selection.ability === 'learn-artificer-cantrips')) {
        combat.classState.artificer.cantrips.pendingLevels = [];
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), characterId]);
      }
      const modelActivity = ['shortRest', 'longRest'].includes(action.type) || (action.type === 'resolveClassAction' && ['armor-model', 'prepare-artificer-spells', 'learn-artificer-cantrips', 'infuse-item'].includes(action.selection.ability));
      if (!modelActivity && combat.classState.artificer.arcaneArmor.restId) {
        combat.classState.artificer.arcaneArmor.restId = null;
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), characterId]);
      }
      const preparationActivity = action.type === 'longRest' || (action.type === 'resolveClassAction' && ['infuse-item', 'prepare-artificer-spells', 'learn-artificer-cantrips'].includes(action.selection.ability));
      if (!preparationActivity && combat.classState.artificer.preparation.open) {
        combat.classState.artificer.preparation.open = false;
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), characterId]);
      }
      if (combat.classState.artificer.infusions.learning?.pendingLevel && !(action.type === 'resolveClassAction' && action.selection.ability === 'learn-artificer-cantrips')) {
        combat.classState.artificer.infusions.learning.pendingLevel = null;
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(combat), characterId]);
      }
    }
    captureStoredReincarnationDeath(db,characterId,character,action.type==='resolveClassAction'?action.selection.ability:action.type);
    db.run('UPDATE characters SET revision = revision + 1, updated_at = ? WHERE id = ?', [new Date().toISOString(), characterId]);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    if (error instanceof ClassCombatConflictError) throw new CharacterConflictError(error.message);
    if (error instanceof CharacterActionError) throw error;
    if (error instanceof CharacterRuntimeError) {
      throw new CharacterActionError(error.message);
    }
    throw new CharacterActionError(error instanceof Error ? error.message : 'Character action failed');
  }
}

export function updateCharacterRecord(
  db: Database,
  characterId: number,
  payload: CharacterPayload,
  expected: { revision?: number; buildRevision?: number; repairSorcererLearning?: boolean } = {},
) {
  const assignments: string[] = [];
  const values: unknown[] = [];
  for (const field of CHARACTER_MAIN_FIELDS) {
    if (Object.hasOwn(payload, field)) {
      assignments.push(`${field} = ?`);
      values.push(payload[field] ?? null);
    }
  }

  db.run('BEGIN');
  try {
    persistArtificerPreparation(db, characterId);
    const current = queryOne(db, 'SELECT revision, build_revision, combat_state_json FROM characters WHERE id = ?', [characterId]);
    const previousCharacter = loadCharacterRecord(db, characterId, false);
    const reincarnation=readCombatState(current?.combat_state_json as string|null).classState.sorcerer.surge?.reincarnation;
    if(reincarnation&&pendingReincarnation(reincarnation))throw new CharacterActionError('Resolve immediate Reincarnate before editing');
    if(readCombatState(current?.combat_state_json as string|null).classState.sorcerer.surge?.polymorphs?.some(r=>r.outcome==='pending-save'))throw new CharacterActionError('Resolve the pending Polymorph saving throw before editing the character');
    if ((expected.revision !== undefined && expected.revision !== current?.revision)
      || (expected.buildRevision !== undefined && expected.buildRevision !== current?.build_revision)) {
      throw new CharacterConflictError('Character changed; reload or merge before saving');
    }
    if (assignments.length > 0) {
      assignments.push('updated_at = ?');
      values.push(new Date().toISOString(), characterId);
      db.run(
        `UPDATE characters SET ${assignments.join(', ')} WHERE id = ?`,
        values,
      );
    }
    if (Object.hasOwn(payload, 'combat_state_json')) {
      const before = readCombatState(current?.combat_state_json as string | null);
      const edited = readCombatState(payload.combat_state_json as string | null);
      edited.classState.artificer=structuredClone(before.classState.artificer);
      edited.classState.sorcerer.tempestuousWindow=structuredClone(before.classState.sorcerer.tempestuousWindow);
      edited.classState.sorcerer.stormGuide=structuredClone(before.classState.sorcerer.stormGuide);
      edited.classState.sorcerer.speech=structuredClone(before.classState.sorcerer.speech);
      edited.classState.sorcerer.surge=structuredClone(before.classState.sorcerer.surge);
      edited.classState.movement=structuredClone(before.classState.movement);
      edited.classState.longstrider=structuredClone(before.classState.longstrider);
      edited.classState.haste=structuredClone(before.classState.haste);
      edited.classState.bard.grants=structuredClone(before.classState.bard.grants);
      edited.classState.bard.infectious=structuredClone(before.classState.bard.infectious);
      preserveSelfConfusionEvidence(before,edited);
      edited.classState.sorcerer.tides=structuredClone(before.classState.sorcerer.tides);
      edited.classState.sorcerer.bombardmentTurn=before.classState.sorcerer.bombardmentTurn;
      for(const session of edited.classState.spellRolls)for(const instance of session.instances){
        if(!instance.damage)continue;
        const original=before.classState.spellRolls.find(v=>v.cast.id===session.cast.id)?.instances.find(v=>v.damage?.id===instance.damage?.id)?.damage;
        instance.damage.rolledTurn=original?.rolledTurn;
        instance.damage.bombardment=structuredClone(original?.bombardment);
        if(original?.bombardment)instance.damage=structuredClone(original);
      }

      edited.classState.sorcerer.bendLuck=structuredClone(before.classState.sorcerer.bendLuck);
      edited.classState.sorcerer.stormFury=structuredClone(before.classState.sorcerer.stormFury);
      edited.classState.sorcerer.umbral=structuredClone(before.classState.sorcerer.umbral);
      edited.classState.sorcerer.shadowWalk=structuredClone(before.classState.sorcerer.shadowWalk);
      edited.classState.sorcerer.hounds=structuredClone(before.classState.sorcerer.hounds);
      edited.classState.sorcerer.cavalcade=structuredClone(before.classState.sorcerer.cavalcade);
      edited.classState.sorcerer.trance=structuredClone(before.classState.sorcerer.trance);
      edited.history=edited.history.flatMap(record=>{
        const original=before.history.find(r=>r.id===record.id);
        if(original?.incomingAttack)return [structuredClone(original)];
        return record.incomingAttack?[]:[record];
      });
      edited.classState.sorcerer.balance=structuredClone(before.classState.sorcerer.balance);
      edited.classState.sorcerer.bastion=structuredClone(before.classState.sorcerer.bastion);
      edited.classState.sorcerer.implosion=structuredClone(before.classState.sorcerer.implosion);
      edited.classState.sorcerer.flesh=structuredClone(before.classState.sorcerer.flesh);
      edited.classState.sorcerer.grave=structuredClone(before.classState.sorcerer.grave);
      edited.classState.sorcerer.shadowDarkness=structuredClone(before.classState.sorcerer.shadowDarkness);
      edited.classState.sorcerer.windSoul=structuredClone(before.classState.sorcerer.windSoul);
      edited.classState.sorcerer.presence=structuredClone(before.classState.sorcerer.presence);
      edited.classState.sorcerer.dragonWings=structuredClone(before.classState.sorcerer.dragonWings);
      edited.classState.sorcerer.clockworkManifest=before.classState.sorcerer.clockworkManifest;
      edited.classState.sorcerer.clockwork=structuredClone(before.classState.sorcerer.clockwork);
      edited.classState.sorcerer.psionic=structuredClone(before.classState.sorcerer.psionic);
      edited.classState.sorcerer.adeptLearning=structuredClone(before.classState.sorcerer.adeptLearning);
      edited.classState.sorcerer.learning=structuredClone(before.classState.sorcerer.learning);
      edited.classState.sorcerer.alliedHealing=structuredClone(before.classState.sorcerer.alliedHealing);
      edited.classState.sorcerer.healing=structuredClone(before.classState.sorcerer.healing);
      edited.classState.sorcerer.healingUsedTurn=before.classState.sorcerer.healingUsedTurn;
      edited.classState.sorcerer.deathSave=structuredClone(before.classState.sorcerer.deathSave);
      preserveCustomAttacks(before, edited);
      if (before.tempHpSource) edited.tempHpSource = {...before.tempHpSource}; else delete edited.tempHpSource;
      edited.spellTempHp = structuredClone(before.spellTempHp);
      edited.classState.wizardRituals=structuredClone(before.classState.wizardRituals);
      edited.classState.wizard=structuredClone(before.classState.wizard);
      edited.classState.wizardSpells=structuredClone(before.classState.wizardSpells);
      edited.classState.foeSlayerWindows = structuredClone(before.classState.foeSlayerWindows);
      const slayerRollIds = new Set(before.classState.foeSlayerWindows.flatMap(window => [window.roll.id, window.adjustmentId]));
      edited.history = edited.history.flatMap(record => {
        const original = before.history.find(row => row.id === record.id);
        if (slayerRollIds.has(record.id) || original?.foeSlayer) {
          const frozen = original ?? before.classState.foeSlayerWindows.find(window => window.roll.id === record.id)?.roll;
          return frozen ? [structuredClone(frozen)] : [];
        }
        record.foeSlayer = undefined;
        return [record];
      });
      edited.classState.rangerEnemies = structuredClone(before.classState.rangerEnemies);
      edited.classState.favoredFoe = structuredClone(before.classState.favoredFoe);
      if (before.initiative) edited.initiative = structuredClone(before.initiative); else delete edited.initiative;
      const encounter = currentInitiative(edited);
      if (before.turnMode === 'tracked' && edited.turnMode === 'manual' && encounter) {
        closeInitiative(edited, { ability: 'close-initiative-encounter', encounterId: encounter.id, combatEnded: true });
      }
      if (before.classState.artificer.arcaneArmor.guardian?.reactionSpent) edited.classState.reactionUsed = true;
      if (isSurprised(edited)) edited.classState.reactionUsed = true;
      edited.classState.usedThisTurn = [...edited.classState.usedThisTurn.filter(id => ![FAVORED_FOE,FOE_SLAYER,DEFENSIVE_FIELD,CLASS_BONUS_SPENT,WINDING_PATH].includes(id)), ...before.classState.usedThisTurn.filter(id => [FAVORED_FOE,FOE_SLAYER,DEFENSIVE_FIELD,CLASS_BONUS_SPENT,WINDING_PATH].includes(id))];
      for (const record of edited.history) record.favoredFoe = structuredClone(before.history.find(original => original.id === record.id)?.favoredFoe);
      if ([DEFENSIVE_FIELD, WINDING_PATH].some(id => before.classState.usedThisTurn.includes(id))) edited.classState.attacks.bonusUsed = true;
      preserveMarkAttackEvidence(before, edited);
      preserveDimensionDoorEvidence(before,edited);
      preserveSpellPresetEvidence(before, edited);
      preserveFoeSlayerSpellEvidence(before, edited);
      preserveWizardSpellEvidence(before, edited);
      preserveSpellDomainEvidence(before, edited);
      preserveAffinityEvidence(before,edited);
      for(const cast of edited.classState.spellCasts)cast.shadowDarkness=before.classState.spellCasts.find(c=>c.id===cast.id)?.shadowDarkness;
      for(const cast of edited.classState.spellCasts)cast.heartStorm=structuredClone(before.classState.spellCasts.find(c=>c.id===cast.id)?.heartStorm);
      for(const cast of edited.classState.spellCasts)cast.tempestuous=structuredClone(before.classState.spellCasts.find(c=>c.id===cast.id)?.tempestuous);
      preserveGeniusEvidence(before, edited);
      preserveConcentrationChecks(before, edited);
      edited.classState.targetMark = before.classState.targetMark;
      edited.concentrationCastId = before.concentrationCastId;
      edited.concentrationElapsedSeconds = before.concentrationElapsedSeconds;
      if (edited.concentration !== before.concentration) setConcentration(edited, edited.concentration);
      if (!combatStateSchema.safeParse(edited).success) throw new CharacterActionError('The edit would exceed protected combat history limits; close old records before retrying');
      db.run('UPDATE characters SET combat_state_json = ? WHERE id = ?', [JSON.stringify(edited), characterId]);
    }
    replaceRelations(db, characterId, payload);
    persistSorcererLearning(db, characterId, getDnd5eDb(), previousCharacter, expected.repairSorcererLearning);
    if (!expected.repairSorcererLearning && ['input_json', '_classes', '_features', '_rule_choices', 'class_id', 'level'].some(field => Object.hasOwn(payload, field))) persistInfusionLearning(db, characterId, getDnd5eDb(), previousCharacter);
    const ritualCharacter=loadCharacterRecord(db,characterId);
    if (ritualCharacter) {
      const ritualCombat = readCombatState(ritualCharacter.combat_state_json);
      reconcileArcaneArmor(ritualCharacter, ritualCombat);
      closeGuardianWindows(ritualCombat,'character-edited');
      if(ritualCombat.classState.sorcerer.surge)ritualCombat.classState.sorcerer.surge.window=undefined;
      const hpBefore = runtimeStateFromRecord(ritualCharacter);
      // A changed manual amount is a new source; full-sheet saves of an unchanged amount preserve provenance.
      if (Object.hasOwn(payload, 'temp_hp') && payload.temp_hp !== previousCharacter?.temp_hp) {delete hpBefore.tempHpSource; syncDefensiveField(ritualCombat, hpBefore, 'manual-edit');}
      reconcileConcentrationLife(projectDruidCharacter(ritualCharacter), ritualCombat);
      const hpAfter = reconcileDefensiveField(ritualCharacter, ritualCombat, reconcileSpellTempHp(ritualCombat, hpBefore));
      if (hpAfter.tempHp !== ritualCharacter.temp_hp) persistRuntimeState(db, characterId, hpAfter);
      const hadRitual = !!activeRitual(ritualCombat);
      if (hadRitual) {reconcileWizardRitualOwnership(ritualCharacter, ritualCombat, artificerRitualRules()); reconcileArtificerRitual(ritualCharacter, ritualCombat, artificerRitualRules());}
      const changesRollContext = ['level', 'class_id', '_classes', '_features', '_rule_choices', 'ability_scores_json', 'custom_ability_scores_json', 'current_hp', 'life_status', 'skill_prof_json', 'saving_throw_prof_json'].some(field => Object.hasOwn(payload, field));
      if (changesRollContext) {
        ritualCombat.classState.abilityChecks.forEach(check => { check.geniusOpen = false; });
        closeGeniusSaveWindows(ritualCombat);
      }
      if (hadRitual || changesRollContext || ritualCharacter.combat_state_json !== JSON.stringify(ritualCombat)) db.run('UPDATE characters SET combat_state_json = ? WHERE id = ?', [JSON.stringify(ritualCombat), characterId]);
    }
    persistArtificerPreparation(db, characterId);
    persistConstructionResources(db, characterId);
    persistEquipmentAvailability(db, characterId);
    const buildChanged = ['input_json', '_classes', '_level_choices', '_rule_choices', '_features', '_spells', 'ability_scores_json', 'custom_ability_scores_json', 'race_id', 'subrace_id', 'class_id', 'subclass_id', 'background_id', 'level'].some((field) => Object.hasOwn(payload, field));
    db.run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + ? WHERE id = ?', [buildChanged ? 1 : 0, characterId]);
    if(previousCharacter)captureStoredReincarnationDeath(db,characterId,previousCharacter,'character-edit');
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

export function repairSorcererLearningRecord(db: Database, characterId: number, repair: SorcererLearningRepair) {
  const character = loadCharacterRecord(db, characterId, false);
  const rules = getDnd5eDb();
  if (!character || !rules) throw new CharacterActionError('Character or rules unavailable');
  if (character.revision !== repair.expectedRevision) throw new CharacterConflictError('Character changed; review again');
  if (!readCombatState(character.combat_state_json).classState.sorcerer.learning?.review.length) {
    throw new SorcererLearningError('角色当前没有可修复的术士记录 / This character has no Sorcerer record to repair');
  }
  const payload: CharacterPayload = {};
  try {
    payload._spells = planSorcererLearningRepair(character, rules, repair.selections);
  } catch (error) {
    if (error instanceof CharacterRuntimeError) throw new SorcererLearningError(error.message);
    throw error;
  }
  const input = parseJson<{ selectedSpells?: string[] } | null>(character.input_json, null);
  if (input && Array.isArray(input.selectedSpells)) {
    const retained = input.selectedSpells.filter(id => !Object.hasOwn(repair.selections, id) || repair.selections[id] !== null);
    if (retained.length !== input.selectedSpells.length) payload.input_json = JSON.stringify({ ...input, selectedSpells: retained });
  }
  updateCharacterRecord(db, characterId, payload, { revision: repair.expectedRevision, repairSorcererLearning: true });
}

export function repairInfusionLearningRecord(db: Database, characterId: number, repair: InfusionRepair) {
  db.run('BEGIN');
  try {
    const character = loadCharacterRecord(db, characterId, false), rules = getDnd5eDb();
    if (!character || !rules) throw new InfusionReviewError('角色或规则库不可用 / Character or rules unavailable');
    const before = readCombatState(character.combat_state_json);
    if (before.classState.requests.includes(repair.requestId)) { db.run('COMMIT'); return; }
    if (character.revision !== repair.expectedRevision) throw new CharacterConflictError('Character changed; review again');
    const plan = planInfusionRepair(character, rules, repair.keep);
    if (repair.endedIds.length !== plan.preview.ended.length || new Set(repair.endedIds).size !== repair.endedIds.length
      || plan.preview.ended.some(item => !repair.endedIds.includes(item.id))) throw new InfusionReviewError('失效物品预览已变化，请重新核对 / Affected items changed; review again');
    replaceRelations(db, characterId, {_features: plan.features, _rule_choices: plan.ruleChoices});
    db.run('UPDATE characters SET input_json=? WHERE id=?', [plan.inputJson ?? null, characterId]);
    if (!before.classState.artificer.infusions.learning) {
      const repaired = loadCharacterRecord(db, characterId, false)!;
      if (ownsInfusions(repaired)) {
        const retained = infusionKnowledge(repaired, rules), level = classLevel(repaired, 'artificer');
        const parents = new Set(retained.map(row => row.key.split('|')[0]));
        // A partial repair cannot turn previously learned, legal knowledge into
        // fresh learning slots. Remember removed options in spare ledger slots.
        const remembered = infusionKnowledge(character, rules).filter(row => row.minLevel <= level && !parents.has(row.key.split('|')[0]));
        before.classState.artificer.infusions.learning = initialInfusionLearning(level, [...retained, ...remembered]);
        db.run('UPDATE characters SET combat_state_json=? WHERE id=?', [JSON.stringify(before), characterId]);
      }
    }
    persistInfusionLearning(db, characterId, rules, character);
    persistArtificerPreparation(db, characterId);
    persistConstructionResources(db, characterId);
    persistEquipmentAvailability(db, characterId);
    const combat = readCombatState(queryOne(db, 'SELECT combat_state_json FROM characters WHERE id=?', [characterId])?.combat_state_json as string | null);
    combat.classState.requests = [...combat.classState.requests, repair.requestId].slice(-64);
    combat.classState.events = [{id: randomUUID(), at: new Date().toISOString(), name: '注法记录修复', nameEn: 'Infusion record repaired',
      summary: `保留 ${repair.keep.length} 项知识选择；移除：${plan.preview.removed.map(row => row.name).join('、') || '无'}；结束物品：${plan.preview.ended.map(row => row.name).join('、') || '无'}`.slice(0, 500),
      summaryEn: `Retained ${repair.keep.length} knowledge selections; removed: ${plan.preview.removed.map(row => row.nameEn).join(', ') || 'none'}; ended items: ${plan.preview.ended.map(row => row.nameEn).join(', ') || 'none'}`.slice(0, 500)}, ...combat.classState.events].slice(0, 20);
    db.run('UPDATE characters SET combat_state_json=?,revision=revision+1,build_revision=build_revision+1,updated_at=? WHERE id=?', [JSON.stringify(combat), new Date().toISOString(), characterId]);
    db.run('COMMIT');
  } catch (error) { db.run('ROLLBACK'); throw error; }
}

export function loadCharacterRecord(
  db: Database,
  characterId: number,
  enrich = true,
): CharacterRecord | null {
  const row = queryOne(db, 'SELECT * FROM characters WHERE id = ?', [characterId]);
  if (!row) return null;
  const character = row as unknown as CharacterRecord;

  character.classes = queryAll(
    db,
    'SELECT * FROM character_classes WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['classes'];
  character.levelChoices = queryAll(
    db,
    `SELECT * FROM character_level_choices
     WHERE character_id = ? ORDER BY level, id`,
    [characterId],
  ) as unknown as CharacterRecord['levelChoices'];
  character.features = queryAll(
    db,
    `SELECT * FROM character_features
     WHERE character_id = ? ORDER BY level_gained, id`,
    [characterId],
  ) as unknown as CharacterRecord['features'];
  character.ruleChoices = queryAll(
    db,
    `SELECT * FROM character_rule_choices
     WHERE character_id = ? ORDER BY level, choice_id, id`,
    [characterId],
  ) as unknown as CharacterRecord['ruleChoices'];
  character.spells = queryAll(
    db,
    'SELECT * FROM character_spells WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['spells'];
  grantShadowDarkness(character);
  grantPsionicSpells(character);
  grantClockworkSpells(character);
  character.inventory = queryAll(
    db,
    'SELECT * FROM character_inventory WHERE character_id = ? ORDER BY id',
    [characterId],
  ) as unknown as CharacterRecord['inventory'];

  if (ownsFavoredFoe(character)) character.features = character.features.filter(feature => !FAVORED_ENEMY_FEATURES.includes(feature.feature_id ?? ''));
  const abilities = { ...parseJson<Record<string, number>>(character.ability_scores_json, {}), ...parseJson<Record<string, number>>(character.custom_ability_scores_json, {}) };
  character.feature_resources_json = JSON.stringify(reconcileFeatureResources(
    character.classes.length ? character.classes : character.class_id ? [{ class_id: character.class_id, level: character.level }] : [],
    character.features.flatMap((feature) => feature.feature_id && !feature.is_custom && (feature.feature_id !== FAVORED_FOE || ownsFavoredFoe(character)) ? [feature.feature_id] : []),
    { cha: Math.floor(((abilities.cha ?? 10) - 10) / 2), wis: Math.floor(((abilities.wis ?? 10) - 10) / 2), proficiencyBonus: parseJson<Record<string, number>>(character.custom_overrides_json, {}).proficiencyBonus ?? character.custom_proficiency_bonus ?? 2 + Math.floor((character.level - 1) / 4) },
    parseJson<Record<string, CharacterResourceState>>(character.feature_resources_json, {}),
    hasMetamagicAdept(character),
  ));

  const ruleDb = getDnd5eDb();
  if (ruleDb) {
    const diceClasses = character.classes.flatMap((cls) => {
      const data = queryOne(ruleDb, 'SELECT hit_die FROM classes WHERE id = ?', [cls.class_id]);
      if (!data) return [];
      cls.hit_die = Number(data.hit_die);
      return [{ id: cls.class_id, level: cls.level, hitDie: cls.hit_die }];
    });
    if (diceClasses.length === character.classes.length && diceClasses.length) {
      const previous = parseJson<HitDicePools | null>(character.hit_dice_pools_json, null);
      const pools = reconcileHitDicePools(diceClasses, previous, character.hit_dice_used);
      if (previous && Object.keys(previous).length) {
        const unassigned = Math.max(0, character.hit_dice_used - Object.values(previous).reduce((sum, pool) => sum + pool.used, 0));
        character.hit_dice_used = unassigned + Object.values(pools).reduce((sum, pool) => sum + pool.used, 0);
      }
      character.hit_dice_pools_json = JSON.stringify(pools);
    }
  }
  if (!enrich) return character;
  if (character.race_id) {
    const race = queryOne(ruleDb, 'SELECT name_en, name_zh FROM races WHERE id = ?', [character.race_id]);
    if (race) {
      character.race_name_en = String(race.name_en ?? '');
      character.race_name_zh = race.name_zh ? String(race.name_zh) : null;
    }
  }
  if (character.subrace_id) {
    const subrace = queryOne(ruleDb, 'SELECT name_en, name_zh FROM subraces WHERE id = ?', [character.subrace_id]);
    if (subrace) {
      character.subrace_name_en = String(subrace.name_en ?? '');
      character.subrace_name_zh = subrace.name_zh ? String(subrace.name_zh) : null;
    }
  }
  if (character.background_id) {
    const background = queryOne(ruleDb, 'SELECT name_en, name_zh FROM backgrounds WHERE id = ?', [character.background_id]);
    if (background) {
      character.background_name_en = String(background.name_en ?? '');
      character.background_name_zh = background.name_zh ? String(background.name_zh) : null;
    }
  }
  for (const cls of character.classes) {
    const classRule = queryOne(ruleDb, 'SELECT name_en, name_zh FROM classes WHERE id = ?', [cls.class_id]);
    if (classRule) {
      cls.class_name_en = String(classRule.name_en ?? '');
      cls.class_name_zh = classRule.name_zh ? String(classRule.name_zh) : null;
    }
    if (cls.subclass_id) {
      const subclassRule = queryOne(ruleDb, 'SELECT name_en, name_zh FROM subclasses WHERE id = ?', [cls.subclass_id]);
      if (subclassRule) {
        cls.subclass_name_en = String(subclassRule.name_en ?? '');
        cls.subclass_name_zh = subclassRule.name_zh ? String(subclassRule.name_zh) : null;
      }
    }
  }
  for (const feature of character.features) {
    if (!feature.feature_id || feature.is_custom === 1) continue;
    const rule = queryOne(ruleDb, `
      SELECT name_en, name_zh, description_en, description_zh, source
      FROM class_features WHERE id = ?
      UNION ALL
      SELECT name_en, name_zh, description_en, description_zh, source
      FROM feats WHERE id = ?
      LIMIT 1
    `, [feature.feature_id, feature.feature_id]);
    if (rule) Object.assign(feature, rule);
  }
  if (readCombatState(character.combat_state_json).classState.sorcerer.learning?.review.length) {
    for (const { spell, sources } of sorcererSpellReview(character, ruleDb)) spell.sorcerer_review_sources = sources;
  }
  for (const spell of character.spells) {
    const rule = queryOne(ruleDb, `
      SELECT name_en, name_zh, source, level, school_id, casting_time, range,
             components, material, duration, concentration, ritual, desc_zh, desc_en, higher_level_zh, higher_level_en, dc_json, damage_json
      FROM spells WHERE id = ?
    `, [spell.spell_id]);
    if (rule) Object.assign(spell, rule);
    spell.listed_classes = queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id = ? ORDER BY class_id', [spell.spell_id]).map((row) => String(row.class_id));
  }
  for (const item of character.inventory) {
    if (!item.equipment_id) continue;
    const rule = equipmentRule(ruleDb, item.equipment_id);
    if (rule) Object.assign(item, Object.fromEntries(Object.entries(rule).filter(([key]) => key !== 'id')));
  }
  const foeCombat = readCombatState(character.combat_state_json);
  if (foeCombat.classState.favoredFoe) { reconcileFavoredFoe(character, foeCombat); character.combat_state_json = JSON.stringify(foeCombat); }
  return character;
}

export function toPortablePayload(character: CharacterRecord): CharacterPayload {
  const payload = Object.fromEntries(
    CHARACTER_MAIN_FIELDS
      .filter((field) => Object.hasOwn(character, field))
      .map((field) => [field, character[field]]),
  ) as CharacterPayload;
  payload._classes = character.classes.map((row) => ({
    class_id: row.class_id,
    subclass_id: row.subclass_id,
    level: row.level,
    hit_die_rolls: row.hit_die_rolls,
    spellcasting_ability: row.spellcasting_ability,
  }));
  payload._level_choices = character.levelChoices.map((row) => ({
    class_id: row.class_id,
    level: row.level,
    choice_type: row.choice_type,
    ability_scores_json: row.ability_scores_json,
    feat_id: row.feat_id,
    notes: row.notes,
  }));
  payload._features = character.features.map((row) => ({
    feature_id: row.feature_id,
    name: row.name,
    description: row.description,
    source_type: row.source_type,
    is_custom: row.is_custom,
    level_gained: row.level_gained,
  }));
  payload._rule_choices = character.ruleChoices.map((row) => ({
    choice_id: row.choice_id,
    option_type: row.option_type,
    option_id: row.option_id,
    owner_type: row.owner_type,
    owner_id: row.owner_id,
    class_id: row.class_id,
    level: row.level,
    name: row.name,
    metadata_json: row.metadata_json,
  }));
  payload._spells = character.spells.map((row) => ({
    spell_id: row.spell_id,
    is_prepared: row.is_prepared,
    is_always_prepared: row.is_always_prepared,
    casting_origin: row.casting_origin,
    spellcasting_source: row.spellcasting_source,
    grant_owner_type: row.grant_owner_type,
    grant_owner_id: row.grant_owner_id,
  }));
  payload._inventory = character.inventory.map((row, index) => ({
    instance_id: inventoryItemKey(row, index),
    equipment_id: row.equipment_id,
    custom_name: row.custom_name,
    custom_weight: row.custom_weight,
    item_details_json: row.item_details_json,
    quantity: row.quantity,
    is_equipped: row.is_equipped,
    notes: row.notes,
  }));
  return payload;
}

export function makeExportDocument(character: CharacterRecord): CharacterExportDocument {
  return {
    format: CHARACTER_EXPORT_FORMAT,
    version: CHARACTER_DATA_VERSION,
    exportedAt: new Date().toISOString(),
    character: toPortablePayload(character),
  };
}

/** Capture only the final persisted transition, including edits and nested-form overflow. */
function captureStoredReincarnationDeath(db:Database,characterId:number,before:CharacterRecord,cause:string){
 const prior=readCombatState(before.combat_state_json).classState.sorcerer.surge?.reincarnation;
 if(!prior?.windows.some(window=>window.seconds>0&&(window.repeat==='within-minute'||window.triggered===0)))return;
 const after=loadCharacterRecord(db,characterId,false);if(!after)return;
 const combat=readCombatState(after.combat_state_json),state=combat.classState.sorcerer.surge?.reincarnation;if(!state)return;
 const next=captureReincarnationDeath(state,runtimeStateFromRecord(before),runtimeStateFromRecord(after),{id:randomUUID(),at:new Date().toISOString(),turn:combat.classState.turn,cause,originalBody:{raceId:after.race_id??'',subraceId:after.subrace_id??null},humanoid:null});
 if(JSON.stringify(next)===JSON.stringify(state))return;
 combat.classState.sorcerer.surge!.reincarnation=next;
 if(!combatStateSchema.safeParse(combat).success)throw new CharacterActionError('Invalid Reincarnate death record');
 db.run('UPDATE characters SET combat_state_json=? WHERE id=?',[JSON.stringify(combat),characterId]);
}

/** Apply the frozen body and server-derived ancestry patch in one transaction. */
export function applyReincarnationRecord(db:Database,characterId:number,action:ReincarnationAction,plan?:ReincarnationPlan){
 db.run('BEGIN');
 try{
  const character=loadCharacterRecord(db,characterId,false);if(!character)throw new CharacterActionError('Character not found');
  const combat=readCombatState(character.combat_state_json),state=combat.classState.sorcerer.surge?.reincarnation;
  if(combat.classState.requests.includes(action.requestId)){db.run('COMMIT');return;}
  if(action.expectedRevision!==character.revision)throw new CharacterConflictError('Character changed; reload before Reincarnate');
  if(!state||pendingReincarnation(state)?.id!==action.eventId)throw new CharacterActionError('This immediate Reincarnate event is unavailable');
  if(action.type==='soul')combat.classState.sorcerer.surge!.reincarnation=chooseReincarnationBody(state,action.eventId,action.choice,()=>rollActionDie(100));
  else{
   if(!plan||plan.characterId!==characterId||plan.revision!==character.revision||plan.eventId!==action.eventId)throw new CharacterConflictError('Reincarnate derivation is stale');
   if(!plan.ready)throw new CharacterActionError('Complete source review, required racial choices and feat prerequisites before returning');
   const revived=finishReincarnation(state,action.eventId,runtimeStateFromRecord(character),{...plan.body,maxHp:plan.maxHp,constitutionModifier:plan.constitutionModifier,hitPoints:action.hitPoints,hpRuling:action.hpRuling});
   const fields=CHARACTER_MAIN_FIELDS.filter(field=>Object.hasOwn(plan.patch,field));
   db.run(`UPDATE characters SET ${fields.map(field=>`${field}=?`).join(',')} WHERE id=?`,[...fields.map(field=>plan.patch[field]??null),characterId]);
   replaceRelations(db,characterId,plan.patch);persistRuntimeState(db,characterId,revived.runtime);
   combat.classState.sorcerer.surge!.reincarnation=revived.state;
   applyConditionConsequences({...character,current_hp:revived.runtime.currentHp,life_status:'alive'},combat);
   db.run('UPDATE characters SET build_revision=build_revision+1 WHERE id=?',[characterId]);
  }
  combat.classState.requests=[...combat.classState.requests,action.requestId].slice(-64);
  if(!combatStateSchema.safeParse(combat).success)throw new CharacterActionError('Invalid Reincarnate record');
  db.run('UPDATE characters SET combat_state_json=?,revision=revision+1,updated_at=? WHERE id=?',[JSON.stringify(combat),new Date().toISOString(),characterId]);
  db.run('COMMIT');
 }catch(error){db.run('ROLLBACK');if(error instanceof CharacterRuntimeError)throw new CharacterActionError(error.message);throw error;}
}
