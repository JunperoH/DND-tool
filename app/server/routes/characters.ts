import {getDimensionDoorMigrationReview} from '../dimension-door-migration.js';
import { activeArtificerCantrips } from '../../shared/artificer-cantrips.js';
import { artificerAlwaysPrepared, artificerPreparedList } from '../../shared/artificer-preparation.js';
import { Router } from 'express';
import {
  getCharactersDb,
  getDnd5eDb,
  queryAll,
  queryOne,
  saveCharactersDb,
} from '../db.js';
import {
  createCharacterRecord,
  applyCharacterAction,
  CharacterActionError,
  CharacterConflictError,
  InfusionLearningError,
  SorcererLearningError,
  loadCharacterRecord,
  normalizeArmor,
  repairSorcererLearningRecord,
  makeExportDocument,
  toPortablePayload,
  updateCharacterRecord,
} from '../character-store.js';
import { sorcererLearningRepairSchema } from '../../shared/sorcerer-learning-state.js';
import {
  characterExportDocumentSchema,
  characterActionSchema,
  characterPayloadSchema,
} from '../../shared/character-schema.js';
import type { CharacterPatchDocument, CharacterRecord } from '../../shared/character-document.js';
import { copiedCharacterName, restoredCharacterName, withCharacterName } from '../../shared/character-name.js';
import { combatSlots } from '../../src/lib/combat-costs.js';
import { characterLifeStatus } from '../../shared/character-runtime.js';
import { pendingConcentrationCheck } from '../../shared/concentration-checks.js';
import { withCharacterDerivation,SqlRuleDataProvider } from '../character-derivation.js';
import {prepareReincarnationPlan} from '../reincarnation-plan.js';
import {prepareReincarnationBasis} from '../reincarnation-basis.js';
import {applyReincarnationRecord} from '../character-store.js';
import {reincarnationAction,reincarnationPreviewInput} from '../../shared/reincarnation-action.js';
import {CharacterRuntimeError} from '../../shared/character-runtime.js';
import {readCombatState} from '../../shared/combat.js';
import {pendingReincarnation} from '../../shared/reincarnation.js';
import {reincarnationRaceChoices} from '../../shared/reincarnation-build.js';
import { getWildShapeForms } from '../wild-shape-catalog.js';
import { wildShapeLimits, wildShapeFormIssues } from '../../shared/wild-shape-forms.js';
import { getInfusionReview, planInfusionRepair, InfusionReviewError } from '../infusion-review.js';
import { infusionReviewSelectionSchema, infusionRepairSchema } from '../../shared/infusion-review.js';
import { repairInfusionLearningRecord } from '../character-store.js';
import { equipmentRule } from '../equipment-rules.js';
import { equipmentSlot } from '../../shared/equipment-slot.js';
import { CHARACTER_DOCUMENT_TOO_LARGE, MAX_CHARACTER_DOCUMENT_BYTES } from '../request-json.js';

const router = Router();

// Read-only projection using the same derivation as a saved character.
router.get('/:id/inventory/:itemId/preview', async (req, res) => {
  const id = characterId(req.params.id), itemId = Number(req.params.itemId);
  const character = id === null ? null : loadCharacterRecord(getCharactersDb(), id);
  const item = character?.inventory.find(entry => entry.id === itemId);
  if (!character || !item) { res.status(404).json({ error: 'Inventory item not found' }); return; }
  const equipmentId = String(req.query.equipmentId ?? '');
  const rule = equipmentId ? equipmentRule(getDnd5eDb(), equipmentId) : null;
  if (equipmentId && !rule) { res.status(400).json({ error: 'Equipment not found' }); return; }
  const slot = item.is_equipped ? equipmentSlot(rule) : null;
  const removed = character.inventory.filter(entry => entry.id !== itemId && entry.is_equipped && slot && equipmentSlot(entry) === slot);
  character.inventory = character.inventory.map(entry => entry.id === itemId ? {
    ...entry, equipment_id: equipmentId || null, category: rule?.category, subcategory: rule?.subcategory,
    armor_class: rule?.armor_class, dex_bonus_max: rule?.dex_bonus_max, str_minimum: rule?.str_minimum,
    stealth_disadvantage: rule?.stealth_disadvantage,
  } : removed.some(other => other.id === entry.id) ? { ...entry, is_equipped: 0 } : entry);
  const projected = await withCharacterDerivation(character);
  res.json({ revision: character.revision, armorClass: projected?.derived?.snapshot.armorClass ?? null,
    automaticArmorClass: projected?.derived?.defaults.armorClass ?? null,
    unequipped: removed.map(entry => ({ id: entry.id, name: entry.custom_name || entry.name_zh || entry.name_en || '' })) });
});

// Legacy relation endpoints must not alter the body while immediate return is unresolved.
router.use('/:id',(req,res,next)=>{
 if(req.method==='GET'||req.method==='HEAD'||req.path==='/actions'||req.path==='/copy'||req.path.startsWith('/reincarnation')||(req.method==='DELETE'&&req.path==='/')){next();return;}
 const id=characterId(req.params.id),raw=id===null?null:queryOne(getCharactersDb(),'SELECT combat_state_json FROM characters WHERE id=?',[id]);
 const state=readCombatState(raw?.combat_state_json as string|null).classState.sorcerer.surge?.reincarnation;
 if(state&&pendingReincarnation(state)){res.status(400).json({error:'Resolve immediate Reincarnate before editing'});return;}
 next();
});

router.get('/:id/reincarnation/sources',async(req,res)=>{
 const id=characterId(req.params.id),character=id===null?null:loadCharacterRecord(getCharactersDb(),id,false);
 if(!character){res.status(404).json({error:'Character not found'});return;}
 try{const source=await prepareReincarnationBasis(character,new SqlRuleDataProvider(getDnd5eDb()));res.json({revision:source.revision,known:source.known,uncertain:source.uncertain,removedSpells:source.removedSpells,sharedSpells:source.sharedSpells,ready:source.ready});}
 catch(error){res.status(400).json({error:error instanceof Error?error.message:'Source review failed'});}
});
router.post('/:id/reincarnation/preview',async(req,res)=>{
 const id=characterId(req.params.id),character=id===null?null:loadCharacterRecord(getCharactersDb(),id,false),parsed=reincarnationPreviewInput.safeParse(req.body);
 if(!character){res.status(404).json({error:'Character not found'});return;}
 if(!parsed.success){res.status(400).json({error:'Invalid Reincarnate preview'});return;}
 try{const plan=await prepareReincarnationPlan(character,new SqlRuleDataProvider(getDnd5eDb()),parsed.data);res.json({revision:plan.revision,eventId:plan.eventId,ready:plan.ready,source:plan.source,featIssues:plan.featIssues,missing:plan.missing,groups:plan.groups,snapshot:plan.snapshot,body:plan.body,maxHp:plan.maxHp});}
 catch(error){res.status(400).json({error:error instanceof Error?error.message:'Reincarnate preview failed'});}
});
router.post('/:id/reincarnation',async(req,res)=>{
 const id=characterId(req.params.id),character=id===null?null:loadCharacterRecord(getCharactersDb(),id,false),parsed=reincarnationAction.safeParse(req.body);
 if(!character){res.status(404).json({error:'Character not found'});return;}
 if(!parsed.success){res.status(400).json({error:'Invalid Reincarnate action',details:parsed.error.issues});return;}
 try{
  const action=parsed.data;
  // Replays must not require a pending body that the original successful request already consumed.
  const replay=readCombatState(character.combat_state_json).classState.requests.includes(action.requestId);
  if(!replay&&action.type==='soul'&&action.choice.returns&&action.choice.body.kind==='dm'){
   try{await reincarnationRaceChoices(action.choice.body.body,new SqlRuleDataProvider(getDnd5eDb()));}
   catch(error){throw new CharacterActionError(error instanceof Error?error.message:'Choose an available new body');}
  }
  const plan=action.type==='finish'&&!replay?await prepareReincarnationPlan(character,new SqlRuleDataProvider(getDnd5eDb()),action):undefined;
  applyReincarnationRecord(getCharactersDb(),character.id,action,plan);res.json(await saveAndLoad(character.id));
 }catch(error){res.status(error instanceof CharacterConflictError?409:error instanceof CharacterActionError||error instanceof CharacterRuntimeError?400:500).json({error:error instanceof Error?error.message:'Reincarnate failed'});}
});

const infusionErrorDetails = (error: unknown) => error instanceof SorcererLearningError ? {code:'invalid-sorcerer-learning',messages:error.messages} : error instanceof InfusionLearningError || error instanceof InfusionReviewError
  ? { code: 'invalid-infusion-learning', messages: error.messages } : {};

// A read-only selection preview; every eventual transformation must validate the same rules again.
router.get('/:id/wild-shape-forms', (req, res) => {
  const id = characterId(req.params.id);
  const character = id === null ? null : loadCharacterRecord(getCharactersDb(), id, false);
  if (!character) { res.status(404).json({ error: 'Character not found' }); return; }
  const limits = wildShapeLimits(character);
  res.json({ revision: character.revision, limits, forms: getWildShapeForms(getDnd5eDb()).map(form => ({
    form, issues: wildShapeFormIssues(character, form), seenConfirmationRequired: form.type === 'beast',
    uses: limits.unlimited ? 0 : form.type === 'elemental' ? 2 : 1,
  })) });
});

function characterId(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function saveAndLoad(id: number) {
  saveCharactersDb();
  return withCharacterDerivation(loadCharacterRecord(getCharactersDb(), id));
}

router.post('/:id/sorcerer-learning/repair', async (req, res) => {
  const id = characterId(req.params.id);
  if (id === null || !queryOne(getCharactersDb(), 'SELECT id FROM characters WHERE id=?', [id])) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  const parsed = sorcererLearningRepairSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Sorcerer learning repair' });
    return;
  }
  try {
    repairSorcererLearningRecord(getCharactersDb(), id, parsed.data);
    res.json(await saveAndLoad(id));
  } catch (error) {
    res.status(error instanceof CharacterConflictError ? 409 : error instanceof CharacterActionError ? 400 : 500)
      .json({ error: error instanceof Error ? error.message : 'Repair failed', ...infusionErrorDetails(error) });
  }
});

router.get('/:id/dimension-door-migration/:castId',(req,res)=>{
 const id=characterId(req.params.id);if(id===null){res.status(400).json({error:'Invalid character'});return;}
 try{res.json(getDimensionDoorMigrationReview(getCharactersDb(),id,req.params.castId));}catch(error){res.status(400).json({error:error instanceof Error?error.message:'Migration review unavailable'});}
});

router.get('/:id/infusion-review', (req, res) => {
  const id = characterId(req.params.id), rules = getDnd5eDb();
  const character = id === null ? null : loadCharacterRecord(getCharactersDb(), id, false);
  if (!character) { res.status(404).json({error: 'Character not found'}); return; }
  if (!rules) { res.status(503).json({error: 'Rules unavailable'}); return; }
  res.json(getInfusionReview(character, rules));
});

router.post('/:id/infusion-review/:operation', async (req, res) => {
  const id = characterId(req.params.id), rules = getDnd5eDb(), preview = req.params.operation === 'preview';
  if (!preview && req.params.operation !== 'confirm') { res.sendStatus(404); return; }
  const character = id === null ? null : loadCharacterRecord(getCharactersDb(), id, false);
  if (!character) { res.status(404).json({error: 'Character not found'}); return; }
  if (!rules) { res.status(503).json({error: 'Rules unavailable'}); return; }
  try {
    if (preview) {
      const parsed = infusionReviewSelectionSchema.safeParse(req.body);
      if (!parsed.success) { res.status(400).json({error: 'Invalid review selection'}); return; }
      if (parsed.data.expectedRevision !== character.revision) throw new CharacterConflictError('Character changed; review again');
      res.json(planInfusionRepair(character, rules, parsed.data.keep).preview);
    } else {
      const parsed = infusionRepairSchema.safeParse(req.body);
      if (!parsed.success) { res.status(400).json({error: 'Invalid repair confirmation'}); return; }
      repairInfusionLearningRecord(getCharactersDb(), character.id, parsed.data);
      res.json(await saveAndLoad(character.id));
    }
  } catch (error) {
    res.status(error instanceof CharacterConflictError ? 409 : error instanceof InfusionReviewError || error instanceof CharacterActionError ? 400 : 500)
      .json({error: error instanceof Error ? error.message : 'Repair failed', ...infusionErrorDetails(error)});
  }
});

// GET /api/characters — list all characters
router.get('/', (req, res) => {
  const includeStatus = req.query.view === 'status';
  const characters = queryAll(getCharactersDb(), `
    SELECT id, name, player_name, race_id, class_id, level,
           background_id, rule_version, data_version, created_at, updated_at
           ${includeStatus ? `, max_hp, current_hp, temp_hp, life_status, death_save_failures,
                             spell_slots_total_json, spell_slots_used_json, computed_snapshot_json,
                             pact_slots_used, combat_state_json` : ''}
    FROM characters ORDER BY updated_at DESC
  `);
  if (!includeStatus) {
    res.json(characters);
    return;
  }
  const ruleNames = (table: 'races' | 'classes') => new Map(
    queryAll(getDnd5eDb(), `SELECT id, name_zh, name_en FROM ${table}`).map(row => [
      String(row.id), { zh: String(row.name_zh ?? row.name_en ?? row.id), en: String(row.name_en ?? row.id) },
    ]),
  );
  const races = ruleNames('races');
  const classes = ruleNames('classes');
  const classIds = new Map<number, string[]>();
  for (const row of queryAll(getCharactersDb(), 'SELECT character_id, class_id FROM character_classes ORDER BY id')) {
    const id = Number(row.character_id);
    const ids = classIds.get(id) ?? [];
    ids.push(String(row.class_id));
    classIds.set(id, ids);
  }
  // Ranks keep the desktop roster's name ordering consistent with the browser's locale collation.
  const nameRanks = (locale: string) => {
    const { compare } = new Intl.Collator(locale);
    const ordered = [...characters].sort((a, b) => compare(String(a.name), String(b.name)));
    return new Map(ordered.map((row, index) => [Number(row.id), index]));
  };
  const nameRanksZh = nameRanks('zh-CN');
  const nameRanksEn = nameRanks('en');
  res.json(characters.map(row => {
    const { max_hp, current_hp, temp_hp, life_status, death_save_failures, spell_slots_total_json,
      spell_slots_used_json, computed_snapshot_json, pact_slots_used, combat_state_json, ...summary } =
      row as unknown as CharacterRecord;
    const combat = readCombatState(combat_state_json);
    const form = life_status === 'dead' ? null : combat.classState.polymorph ?? combat.classState.druid.shape;
    const maxHp = form?.form.maxHp ?? max_hp;
    const hp = form?.currentHp ?? current_hp ?? maxHp ?? 0;
    const savedClassIds = classIds.get(summary.id) ?? (summary.class_id ? [summary.class_id] : []);
    return {
      ...summary,
      raceName: summary.race_id ? races.get(summary.race_id) : undefined,
      classNames: [...new Set(savedClassIds)].map(id => ({ id, ...(classes.get(id) ?? { zh: id, en: id }) })),
      nameOrder: { zh: nameRanksZh.get(summary.id), en: nameRanksEn.get(summary.id) },
      status: {
        hp, maxHp, tempHp: temp_hp,
        life: characterLifeStatus(hp, form ? 0 : death_save_failures, form ? 'alive' : life_status),
        concentrationDc: pendingConcentrationCheck(combat)?.dc ?? null,
        slots: combatSlots({ spell_slots_total_json, spell_slots_used_json, computed_snapshot_json, pact_slots_used, combat_state_json }, 1, combat),
      },
    };
  }));
});

// POST /api/characters/import — import a portable JSON document
router.post('/import', async (req, res) => {
  const parsedDocument = characterExportDocumentSchema.safeParse(req.body);
  if (!parsedDocument.success) {
    res.status(400).json({
      error: 'Unsupported character export document',
      details: parsedDocument.error.issues,
    });
    return;
  }
  const parsed = characterPayloadSchema.safeParse(parsedDocument.data.character);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
    return;
  }
  try {
    const id = createCharacterRecord(getCharactersDb(), parsed.data as CharacterPatchDocument);
    res.status(201).json(await saveAndLoad(id));
  } catch (error) {
    res.status(error instanceof CharacterActionError ? 400 : 500).json({ error: error instanceof Error ? error.message : 'Import failed', ...infusionErrorDetails(error) });
  }
});

// GET /api/characters/:id/export — export a portable, versioned JSON document
router.get('/:id/export', (req, res) => {
  const id = characterId(req.params.id);
  const character = id === null
    ? null
    : loadCharacterRecord(getCharactersDb(), id, false);
  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  const document = makeExportDocument(character);
  const name = restoredCharacterName(character.name);
  if (name !== character.name) document.character = withCharacterName(document.character, name);
  const contents = JSON.stringify(document);
  if (Buffer.byteLength(contents) > MAX_CHARACTER_DOCUMENT_BYTES) {
    res.status(413).json({error: CHARACTER_DOCUMENT_TOO_LARGE});
    return;
  }
  res.type('application/json').send(contents);
});

// POST /api/characters/:id/copy — duplicate the complete character document
router.post('/:id/copy', async (req, res) => {
  const id = characterId(req.params.id);
  const source = id === null
    ? null
    : loadCharacterRecord(getCharactersDb(), id, false);
  if (!source) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const payload = withCharacterName(toPortablePayload(source), copiedCharacterName(source.name));
  try {
    const newId = createCharacterRecord(getCharactersDb(), payload);
    res.status(201).json(await saveAndLoad(newId));
  } catch (error) {
    res.status(error instanceof CharacterActionError ? 400 : 500).json({ error: error instanceof Error ? error.message : 'Copy failed', ...infusionErrorDetails(error) });
  }
});

// GET /api/characters/:id — one character with all related data
router.get('/:id', async (req, res) => {
  const id = characterId(req.params.id);
  const character = id === null ? null : loadCharacterRecord(getCharactersDb(), id);
  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  res.json(await withCharacterDerivation(character));
});

// POST /api/characters — create a complete character
router.post('/', async (req, res) => {
  const parsed = characterPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
    return;
  }
  try {
    const id = createCharacterRecord(getCharactersDb(), parsed.data as CharacterPatchDocument);
    res.status(201).json(await saveAndLoad(id));
  } catch (error) {
    res.status(error instanceof CharacterActionError ? 400 : 500).json({ error: error instanceof Error ? error.message : 'Create failed', ...infusionErrorDetails(error) });
  }
});

// PUT /api/characters/:id — patch fields or atomically replace a full build
router.put('/:id', async (req, res) => {
  const id = characterId(req.params.id);
  if (id === null || !queryOne(getCharactersDb(), 'SELECT id FROM characters WHERE id = ?', [id])) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  const parsed = characterPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });
    return;
  }
  if (Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: 'No valid fields to update' });
    return;
  }
  try {
    const revision = req.header('If-Match');
    const build = req.header('If-Unmodified-Build');
    if ([revision, build].some((value) => value !== undefined && !/^[1-9][0-9]*$/.test(value))) {
      res.status(400).json({ error: 'Invalid revision' }); return;
    }
    updateCharacterRecord(getCharactersDb(), id, parsed.data as CharacterPatchDocument, {
      revision: revision === undefined ? undefined : Number(revision), buildRevision: build === undefined ? undefined : Number(build),
    });
    res.json(await saveAndLoad(id));
  } catch (error) {
    res.status(error instanceof CharacterConflictError ? 409 : error instanceof CharacterActionError ? 400 : 500).json({ code: error instanceof CharacterConflictError ? 'character-conflict' : error instanceof CharacterActionError ? 'invalid-character-state' : 'update-failed', error: error instanceof Error ? error.message : 'Update failed', ...infusionErrorDetails(error) });
  }
});

router.delete('/:id', (req, res) => {
  const id = characterId(req.params.id);
  if (id === null || !queryOne(getCharactersDb(), 'SELECT id FROM characters WHERE id = ?', [id])) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  getCharactersDb().run('DELETE FROM characters WHERE id = ?', [id]);
  saveCharactersDb();
  res.json({ success: true, message: 'Character deleted' });
});

// POST /api/characters/:id/actions — the transactional runtime command boundary
router.post('/:id/actions', async (req, res) => {
  const id = characterId(req.params.id);
  if (id === null || !queryOne(getCharactersDb(), 'SELECT id FROM characters WHERE id = ?', [id])) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  const parsed = characterActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid character action', details: parsed.error.issues });
    return;
  }
  try {
    // Derivation may await rule reads, so finish it before entering the SQL
    // transaction and verify its revision again inside that transaction.
    const prepared = ['resolveClassAction', 'spendSpellSlot', 'returnSpellSlot', 'shortRest', 'longRest'].includes(parsed.data.type)
      ? await withCharacterDerivation(loadCharacterRecord(getCharactersDb(), id)) : null;
    applyCharacterAction(getCharactersDb(), id, parsed.data, prepared ? { revision: prepared.revision!, derived: prepared.derived } : undefined);
    res.json(await saveAndLoad(id));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Character action failed';
    res.status(error instanceof CharacterConflictError ? 409 : error instanceof CharacterActionError ? 400 : 500).json({ error: message, ...infusionErrorDetails(error) });
  }
});

// Runtime-oriented sub-resources remain available for later M5 controls.
router.post('/:id/classes', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { class_id, subclass_id, level, hit_die_rolls, spellcasting_ability } = req.body;
  db.run(`
    INSERT INTO character_classes (
      character_id, class_id, subclass_id, level, hit_die_rolls, spellcasting_ability
    ) VALUES (?, ?, ?, ?, ?, ?)
  `, [id, class_id, subclass_id ?? null, level ?? 1, hit_die_rolls ?? null, spellcasting_ability ?? null]);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_classes WHERE id = ?', [rowId]));
});

router.post('/:id/spells', (req, res) => {
  const db = getCharactersDb(), id = characterId(req.params.id);
  if (id === null) { res.status(400).json({error: 'Invalid character id'}); return; }
  const character = loadCharacterRecord(db, id, false);
  if (!character) {res.status(404).json({error: 'Character not found'}); return;}
  try {
    const payload = characterPayloadSchema.parse({_spells: [...(toPortablePayload(character)._spells ?? []), {
      spell_id: req.body.spell_id, is_prepared: req.body.is_prepared ?? 1, is_always_prepared: req.body.is_always_prepared ?? 0,
    }]});
    updateCharacterRecord(db, id, {_spells: payload._spells?.map(spell => ({...spell, is_prepared: spell.is_prepared ?? 0, is_always_prepared: spell.is_always_prepared ?? 0}))}); saveCharactersDb();
    res.status(201).json(queryOne(db, 'SELECT * FROM character_spells WHERE character_id=? AND spell_id=?', [id,req.body.spell_id]));
  } catch (error) {res.status(400).json({error: error instanceof Error ? error.message : 'Invalid spell'});}
});

router.delete('/:id/spells/:spellId', (req, res) => {
  const db = getCharactersDb(), id = characterId(req.params.id);
  if (id === null) { res.status(400).json({error: 'Invalid character id'}); return; }
  const character = loadCharacterRecord(db, id, false);
  if (!character) {res.status(404).json({error: 'Character not found'}); return;}
  if ([...activeArtificerCantrips(character), ...artificerPreparedList(character), ...artificerAlwaysPrepared(character)].includes(String(req.params.spellId))) {
    res.status(400).json({error: 'Use artificer spell preparation or cantrip learning to change this spell; subclass grants follow their feature'}); return;
  }
  try {
    updateCharacterRecord(db, id, {_spells: toPortablePayload(character)._spells?.filter(spell => spell.spell_id !== req.params.spellId)});
    saveCharactersDb(); res.json({success: true});
  } catch (error) {res.status(400).json({error: error instanceof Error ? error.message : 'Invalid spell edit'});}
});

router.post('/:id/inventory', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { equipment_id, custom_name, quantity, is_equipped, notes } = req.body;
  db.run(`
    INSERT INTO character_inventory (
      character_id, equipment_id, custom_name, quantity, is_equipped, notes
    ) VALUES (?, ?, ?, ?, ?, ?)
  `, [id, equipment_id ?? null, custom_name ?? null, quantity ?? 1, is_equipped ?? 0, notes ?? null]);
  normalizeArmor(db, id);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_inventory WHERE id = ?', [rowId]));
});

router.delete('/:id/inventory/:itemId', (req, res) => {
  const id = characterId(req.params.id);
  const itemId = characterId(req.params.itemId);
  if (id === null || itemId === null) { res.status(400).json({ error: 'Invalid id' }); return; }
  try {
    applyCharacterAction(getCharactersDb(), id, {type: 'removeInventory', itemId});
    saveCharactersDb(); res.json({success: true});
  } catch (error) {res.status(400).json({error: error instanceof Error ? error.message : 'Inventory removal failed'});}

});

router.post('/:id/features', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { feature_id, name, description, source_type, is_custom, level_gained } = req.body;
  db.run(`
    INSERT INTO character_features (
      character_id, feature_id, name, description, source_type, is_custom, level_gained
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [id, feature_id ?? null, name, description ?? null, source_type ?? null, is_custom ?? 0, level_gained ?? null]);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_features WHERE id = ?', [rowId]));
});

router.post('/:id/level-choices', (req, res) => {
  const db = getCharactersDb();
  const id = characterId(req.params.id);
  if (id === null) { res.status(400).json({ error: 'Invalid character id' }); return; }
  const { class_id, level, choice_type, ability_scores_json, feat_id, notes } = req.body;
  db.run(`
    INSERT INTO character_level_choices (
      character_id, class_id, level, choice_type, ability_scores_json, feat_id, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [id, class_id, level, choice_type, ability_scores_json ?? null, feat_id ?? null, notes ?? null]);
  getCharactersDb().run('UPDATE characters SET revision = revision + 1, build_revision = build_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  saveCharactersDb();
  const rowId = queryOne(db, 'SELECT last_insert_rowid() AS id')?.id;
  res.status(201).json(queryOne(db, 'SELECT * FROM character_level_choices WHERE id = ?', [rowId]));
});

export default router;
