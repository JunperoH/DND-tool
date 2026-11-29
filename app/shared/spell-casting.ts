import {requiresVisibleSpellTargets} from './spell-visible-targets.js';
import {dimensionDoorChoice} from './dimension-door-state.js';
import {activeConditions} from './conditions.js';
import {mistyStepChoice} from './misty-step-state.js';
import {recordLocalTeleport} from './planar-teleport.js';
import {spendSpellAction} from './spell-action.js';
import {startMirrorImage} from './surge-mirror-state.js';
import {endSurgeInvisibility} from './wild-surge-state.js';
import { hasSpellDamage } from './spell-damage-source.js';
import {spendMetamagicPoints} from './metamagic-points.js';
import {isClockworkSpell} from './clockwork-spells.js';
import {psionicMaterials,hasPsionicSorcery,psionicEffectiveSpell,resolvePsionicMaterials} from './psionic-sorcery.js';
import {isPsionicSpell} from './psionic-spells.js';
import {openSurge} from './wild-surge.js';
import {hasShadowDarkness} from './shadow-magic.js';
import {heartStormChoice} from './heart-storm-state.js';
import {resolveHeartStorm} from './heart-storm.js';
import {tempestuousChoiceSchema} from './tempestuous-state.js';
import {applyTempestuousMagic,tempestuousIssue} from './tempestuous-magic.js';
import {openSpellHealing} from './spell-healing.js';
import { artificerRitualCastFocus } from './artificer-rituals.js';
import { knowsArtificerCantrip } from './artificer-cantrips.js';
import { isArtificerPrepared } from './artificer-preparation.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import { artificerFocusSchema } from './artificer-focus-state.js';
import { resolveArtificerFocus, withArtificerMaterialComponent } from './artificer-focus.js';
import { wizardCastingSchema } from './wizard-spell-state.js';
import { planWizardCast, isWizardPrepared } from './wizard-spells.js';
import { setConcentration } from './concentration.js';
import { markTargetChoiceSchema } from './target-mark-state.js';
import { createTargetMark } from './target-marks.js';
import { armorSpellIssue } from './armor-rules.js';
import { wildShapeSpellIssue } from './druid-spells.js';
import { z } from 'zod';
import { spellTargetsChoiceSchema } from './spell-save-state.js';
import { openSpellSaves } from './spell-saves.js';
import { openSpellRolls } from './spell-rolls.js';
import { spellDamageConversionSchema } from './spell-transmutation-state.js';
import { spellTwinChoiceSchema } from './spell-twin-choice.js';
import { spellCastingSaveDC, spellSavingThrow } from './spell-save-rules.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import type { SpellData } from '../src/engine/types.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatAbilityModifier, combatPactLevel, isRaging } from './combat-character.js';
import { isDivineMagicGrant, castingSources, isMagicalSecret, isUnpreparedSpell, unavailableArtificerCantrip } from './spell-source.js';
import { replacementStrike, triggerSpellWeapon } from './attack-actions.js';
import { recordSpellTiming } from './spell-timing.js';
import { spendReaction } from './incoming-damage.js';
import { SPELL_SLOT_POOLS, spellPoolName } from './spell-slots.js';
import { SORCERY_POINTS } from './sorcerer-combat.js';
import { CAST_METAMAGIC, spellCastRecordSchema } from './spell-cast-state.js';
import { castMetamagicProfiles, metamagicErrors, prepareCastMetamagic } from './spell-metamagic.js';
import { tempHpCastChoiceSchema } from './temp-hp-state.js';
import { planSpellTempHp, reconcileSpellTempHp } from './spell-temp-hp.js';
import { symbolInscriptionSchema } from './spell-symbol.js';
import { glyphInscriptionSchema } from './spell-glyph-state.js';
import { prepareStoredGlyph, spendStoredGlyphSlot } from './spell-glyph.js';
import { rememberSpellCast } from './spell-cast-history.js';
import { startSpellSummon } from './spell-summons.js';
import { startSpellWard } from './spell-wards.js';
import { startSpellFaithfulHound } from './spell-faithful-hound.js';
import { faithfulHoundSetupSchema, faithfulHoundSpellId } from './spell-faithful-hound-options.js';

export const spellCastSelectionSchema = z.object({
  symbol: symbolInscriptionSchema.optional(),
  glyph: glyphInscriptionSchema.optional(),
  faithfulHound:faithfulHoundSetupSchema.optional(),
  teleport:mistyStepChoice.optional(),
  dimensionDoor:dimensionDoorChoice.optional(),
  actionSource:z.enum(['normal','surge']).optional(),
  wildActionId:z.string().uuid().optional(),
  psionicSorcery:z.literal(true).optional(), psionicMaterials:psionicMaterials.optional(), shadowDarkness:z.literal(true).optional(), heartStorm:heartStormChoice.optional(), tempestuous:tempestuousChoiceSchema.optional(),
  ability: z.literal('cast-spell'), spellId: z.string().min(1).max(160),
  presetId: z.string().min(1).max(160).optional(),
  wizardCasting: wizardCastingSchema.optional(),
  artificerFocus: artificerFocusSchema.optional(),
  pool: z.enum(SPELL_SLOT_POOLS).optional(), slotLevel: z.number().int().min(1).max(9).optional(),
  castingClass: z.string().min(1).max(40).optional(), metamagic: z.enum(CAST_METAMAGIC).optional(),
  extendedMode: z.literal('lasting').optional(), targets: spellTargetsChoiceSchema.optional(),
  damageConversion: spellDamageConversionSchema.optional(),
  twin: spellTwinChoiceSchema.optional(),
  targetMark: markTargetChoiceSchema.optional(),
  temporaryHp: tempHpCastChoiceSchema.optional(),
  attackReplacement: z.object({ sequenceId: z.string().uuid(), index: z.number().int().min(0).max(3) }).optional(),
});
type Selection = z.infer<typeof spellCastSelectionSchema>;
type Rules = { spell: (id: string) => SpellData | null; spellClasses?: (id: string) => string[] };
const properties = (spell: SpellData) => ({ castingTime: spell.casting_time ?? '', range: spell.range ?? '', duration: spell.duration ?? '',
  components: spell.components ?? null, material: spell.material ?? null, concentration: !!spell.concentration });

/** The caller owns the transaction: payment, timing, concentration and receipt commit together. */
export function resolveSpellCast(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, selection: Selection, requestId: string, die: (sides: number) => number, rules?: Rules, ritual?: SpellCastRecord['ritual']) {
  if(combat.classState.polymorph||current.polymorph)throw new CharacterRuntimeError('Polymorph prevents spellcasting');
  const armorIssue = armorSpellIssue(character);
  if (armorIssue) throw new CharacterRuntimeError(armorIssue);
  if (isRaging(character, combat)) throw new CharacterRuntimeError('Cannot cast spells while raging');
  const known = character.spells.find((entry) => entry.spell_id === selection.spellId), original = rules?.spell(selection.spellId);
  if (!known || !original || (known.casting_origin === 'feature' && original.level > 0 && !isMagicalSecret(character, known.spell_id) && !isDivineMagicGrant(character, known.spell_id) && !isPsionicSpell(character,known.spell_id)&&!isClockworkSpell(character,known.spell_id) && !(known.spell_id==='darkness'&&hasShadowDarkness(character)) && !((!selection.castingClass || selection.castingClass === 'artificer') && isArtificerPrepared(character, original.id, combat, rules)))) throw new CharacterRuntimeError('Choose a known spell with a regular casting source');
  if (original.id === 'symbol' && (!selection.symbol || selection.targets)) throw new CharacterRuntimeError('Choose the glyph effect, location and trigger when inscribing Symbol. Record targets after it activates');
  if (selection.symbol && original.id !== 'symbol') throw new CharacterRuntimeError('Only Symbol has a symbol inscription');
  if (original.id === 'glyph-of-warding' && (!selection.glyph || selection.targets)) throw new CharacterRuntimeError('Choose the Glyph of Warding inscription and resolve targets at its trigger');
  if (selection.glyph && original.id !== 'glyph-of-warding') throw new CharacterRuntimeError('Only Glyph of Warding can inscribe these runes or store this spell');
  if (original.id === faithfulHoundSpellId && (!selection.faithfulHound || activeConditions(character,combat).has('blinded')))
    throw new CharacterRuntimeError('Confirm the password and a visible unoccupied position within range for Faithful Hound');
  if (selection.faithfulHound && original.id !== faithfulHoundSpellId) throw new CharacterRuntimeError('Only Faithful Hound uses this placement and password');
  if (selection.glyph && combat.classState.spellGlyphs.length >= 40) throw new CharacterRuntimeError('Close older glyph records before inscribing another');
  const storedGlyph = selection.glyph && prepareStoredGlyph(character, combat, selection.glyph, selection.slotLevel ?? original.level, rules);
  const dealsDamage = hasSpellDamage(original) && (!selection.symbol || selection.symbol.effect === 'death');
  const preset = selection.presetId ? combat.presets.find(preset => preset.id === selection.presetId) : undefined;
  if (selection.presetId && (!preset || preset.sourceType !== 'spell' || preset.sourceId !== original.id)) throw new CharacterRuntimeError('Choose an existing preset for this spell');
  if (preset && !dealsDamage) throw new CharacterRuntimeError(selection.symbol
    ? 'This Symbol effect has no damage roll to attach the preset to'
    : 'This spell preset needs an implemented effect record');
  if (preset && storedGlyph) throw new CharacterRuntimeError('A spell-storing glyph has no damage dice of its own');
  if (preset && original.id === faithfulHoundSpellId) throw new CharacterRuntimeError('Use the Faithful Hound spell to resolve its independent bite');
  const presetSnapshot = preset ? { id: preset.id, name: preset.name, parts: preset.parts.map(part => ({ ...part,
    resolvedBonus: part.bonus + (part.ability === 'none' ? 0 : combatAbilityModifier(character, part.ability)),
  })) } : undefined;
  const sources = castingSources(character, {...known, level: original.level}, rules?.spellClasses?.(original.id) ?? known.listed_classes);
  if (unavailableArtificerCantrip(character, {...known, level: original.level, listed_classes: rules?.spellClasses?.(original.id) ?? known.listed_classes})) throw new CharacterRuntimeError('Learn this cantrip through the artificer class before casting it');
  if (!sources.length && known.spellcasting_source?.trim().toLowerCase() === 'artificer') throw new CharacterRuntimeError('This artificer spell no longer has an available casting class');
  if (!sources.length && (known.spellcasting_source?.toLowerCase() === 'sorcerer' || character.classes.some(cls => cls.class_id === 'sorcerer' && cls.subclass_id === 'divine-soul')))
    throw new CharacterRuntimeError('This spell needs an available casting class');
  if (selection.castingClass && !sources.includes(selection.castingClass)) throw new CharacterRuntimeError('Choose an available casting class for this spell');
  if (sources.length > 1 && !selection.castingClass) throw new CharacterRuntimeError('Choose which class is casting this spell');
  if(selection.shadowDarkness && (original.id!=='darkness'||!hasShadowDarkness(character)||selection.pool||selection.wizardCasting||ritual||selection.slotLevel!==2||selection.castingClass&&selection.castingClass!=='sorcerer'))throw new CharacterRuntimeError('幽暗之瞳需要真实暗影术士3级，以2术法点施放2环黑暗术 / Eyes of the Dark requires Shadow Magic level 3 and casts Darkness at level 2 for 2 sorcery points');
  if(selection.psionicSorcery&&(original.level<1||!hasPsionicSorcery(character,original.id)||selection.pool||selection.wizardCasting||selection.shadowDarkness||ritual||selection.slotLevel!==original.level||selection.castingClass&&selection.castingClass!=='sorcerer'))throw new CharacterRuntimeError('Psionic Sorcery requires a current psionic grant, Aberrant Mind level 6, and its base spell level');
  if(selection.psionicMaterials&&!selection.psionicSorcery)throw new CharacterRuntimeError('Choose Psionic Sorcery to provide its consumed materials');
  const psionicItems=selection.psionicSorcery?resolvePsionicMaterials(character,original,selection.psionicMaterials):[];
  const castingClass = selection.psionicSorcery||selection.shadowDarkness?'sorcerer':selection.castingClass ?? (sources.length === 1 ? sources[0] : null);
  const runeStats = selection.glyph?.kind === 'runes' ? spellCastingSaveDC(character, castingClass) : undefined;
  if (runeStats === null) throw new CharacterRuntimeError('Choose a casting class for the glyph’s saving throw');
  if (castingClass === 'artificer' && original.level === 0 && !knowsArtificerCantrip(character, original.id, combat, rules)) throw new CharacterRuntimeError('This cantrip is not currently known through the artificer class');
  if (selection.artificerFocus && castingClass !== 'artificer') throw new CharacterRuntimeError('Artificer focus evidence requires artificer casting');
  const focus = castingClass === 'artificer' ? ritual?.source === 'artificer' ? artificerRitualCastFocus(character, combat, ritual.castingId, original.id, requestId) : resolveArtificerFocus(character, combat, original, selection.artificerFocus) : undefined;
  const shapeIssue = wildShapeSpellIssue(character, original, castingClass);
  if (shapeIssue) throw new CharacterRuntimeError(shapeIssue);
  if ((!ritual || ritual.source === 'artificer') && (castingClass === 'artificer' && original.level > 0 ? !isArtificerPrepared(character, original.id, combat, rules) : castingClass==='wizard'&&original.level>0 ? !isWizardPrepared(character,original.id,castingClass,combat,rules) : isUnpreparedSpell({ ...known, level: original.level }, castingClass))) throw new CharacterRuntimeError('This spell is not prepared');
  const { spell, cost, error, damageConversion, twinTargets } = prepareCastMetamagic(character, selection.psionicSorcery?psionicEffectiveSpell(original):focus ? withArtificerMaterialComponent(original) : original, selection.metamagic, { castLevel: original.level ? selection.slotLevel ?? original.level : 0, twin: selection.twin, extendedMode: selection.extendedMode, targets: selection.targets, damageConversion: selection.damageConversion });
  if (error) throw new CharacterRuntimeError(metamagicErrors[error][1]);
  if (selection.attackReplacement) replacementStrike(character, combat, selection.attackReplacement.sequenceId, selection.attackReplacement.index, spell, requestId);
  spendSpellAction(combat,spell.casting_time??'',selection,requestId,!!ritual||!!selection.attackReplacement);
  if(!ritual)recordSpellTiming(combat, spell.level, spell.casting_time ?? '');
  let runtime = current;
  if (/^1 reaction\b/i.test(spell.casting_time ?? '')) spendReaction(character, runtime, combat);
  const wizardCasting=selection.wizardCasting?planWizardCast(character,combat,spell.id,selection.wizardCasting,castingClass,selection.slotLevel,rules):undefined;
  if(selection.psionicSorcery){
    runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:original.level});
  } else if(selection.shadowDarkness){
    runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:2});
  } else if(wizardCasting){
    if(selection.pool)throw new CharacterRuntimeError('Choose feature casting or a spell slot, not both');
    if(wizardCasting.mode==='signature')combat.classState.wizardSpells.signatureUsed.push(spell.id);
  } else if (ritual) {
    if(selection.pool||selection.wizardCasting||selection.metamagic||selection.slotLevel!==spell.level||castingClass!==ritual.source)throw new CharacterRuntimeError('Invalid ritual payment');
  } else if (spell.level > 0) {
    if (!selection.pool || !selection.slotLevel || selection.slotLevel < spell.level) throw new CharacterRuntimeError('Choose a spell slot of sufficient level');
    if (selection.pool === 'pact') {
      if (combatPactLevel(character) !== selection.slotLevel) throw new CharacterRuntimeError('Pact slot level does not match');
      runtime = applyCharacterRuntimeAction(runtime, { type: 'spendSpellSlot', pool: 'pact' });
    } else runtime = applyCharacterRuntimeAction(runtime, { type: 'spendSpellSlot', pool: selection.pool, level: selection.slotLevel });
  } else if (selection.pool || selection.slotLevel) throw new CharacterRuntimeError('Cantrips do not consume spell slots');
  if (storedGlyph) runtime = spendStoredGlyphSlot(runtime, storedGlyph);
  if (cost) runtime = spendMetamagicPoints(runtime,cost);
  if (spell.concentration) setConcentration(combat, spell.id, requestId);
  if(selection.shadowDarkness)combat.classState.sorcerer.shadowDarkness={castId:requestId,remainingSeconds:selection.metamagic==='extended'?1200:600};
  const heartStorm=resolveHeartStorm(character,original,damageConversion,selection.heartStorm);
  const tempestuous=applyTempestuousMagic(character,combat,spell.level,spell.casting_time??'',selection.tempestuous);
  triggerSpellWeapon(character, combat, spell, castingClass === 'bard', requestId);
  const name = spell.name_zh || spell.name_en, nameEn = spell.name_en;
  const nextDamage=combat.classState.sorcerer.surge?.nextDamage;
  const surgeDamageId=nextDamage&&nextDamage.seconds>0&&dealsDamage&&!storedGlyph?nextDamage.sourceId:undefined;
  const nextSave=combat.classState.sorcerer.surge?.nextSave;
  const surgeSaveId=nextSave&&nextSave.seconds>0&&!storedGlyph&&spellSavingThrow(original)?nextSave.sourceId:undefined;
  if(original.id==='dimension-door'&&combat.classState.sorcerer.surge?.planarPosition&&!selection.dimensionDoor)throw new CharacterRuntimeError('Confirm the Dimension Door destination on your current plane');
  if(selection.dimensionDoor&&original.id!=='dimension-door')throw new CharacterRuntimeError('This landing choice is only for Dimension Door');
  if(selection.teleport&&original.id!=='misty-step')throw new CharacterRuntimeError('This landing choice is only for Misty Step');
  if(original.id==='misty-step'&&combat.classState.sorcerer.surge?.planarPosition&&!selection.teleport)throw new CharacterRuntimeError('Confirm the Misty Step destination on your current plane');
  if(selection.teleport&&activeConditions(character,combat).has('blinded'))throw new CharacterRuntimeError('You must see the Misty Step destination');
  const teleport=selection.teleport?{...selection.teleport,plane:recordLocalTeleport(combat,selection.teleport.to,requestId,selection.teleport.destinationPlane)}:undefined;
  const receipt = spellCastRecordSchema.parse({teleport, actionSource:!ritual&&!selection.attackReplacement&&!selection.wildActionId&&/^1 action$/i.test((spell.casting_time??'').trim())?selection.actionSource??'normal':undefined,wildActionId:selection.wildActionId,id: requestId, at: new Date().toISOString(), turn: combat.classState.turn,
    surgeDamageId, surgeSaveId, psionicSorcery:selection.psionicSorcery, psionicMaterials:selection.psionicSorcery?psionicItems:undefined, shadowDarkness:selection.shadowDarkness, heartStorm, tempestuous, ritual, wizardCasting, artificerFocus: focus?.receipt, preset: presetSnapshot, spellId: spell.id, name, nameEn, castingClass, availableSources: sources,
    baseLevel: spell.level, castLevel: spell.level ? selection.slotLevel : 0, pool: selection.pool ?? null,
    guardianNatureForm: original.id === 'guardian-of-nature' ? selection.temporaryHp?.form : undefined,
    prismaticSpray: original.id === 'prismatic-spray' ? true : undefined,
    symbol: selection.symbol,
    glyphRuneType: selection.glyph?.kind === 'runes' ? selection.glyph.damageType : undefined,
    glyphCaster: runeStats && {...runeStats, level: character.level, modifier: combatAbilityModifier(character, runeStats.castingAbility)},
    metamagic: selection.metamagic ?? null, twinTargets: twinTargets ?? null, visualTargets:selection.targets?.targets.map(target=>({name:target.name,visual:target.visual??target.surgeSight?.visual})), twinVisual:selection.twin?selection.twin.targets.map((_,index)=>selection.twin?.visual?.[index]??selection.twin?.surgeSight?.[index]?.visual??null):undefined, twinSightSources:selection.twin?.surgeSight?.map(sight=>sight?.sourceId??null), extendedMode: selection.extendedMode ?? null, damageConversion: damageConversion ?? null, sorceryPoints: cost+(selection.psionicSorcery?original.level:selection.shadowDarkness?2:0), original: properties(original), effective: { ...properties(spell), ...(ritual ? { castingTime: `${ritual.seconds} seconds` } : {}) } });
  runtime = planSpellTempHp(character, combat, reconcileSpellTempHp(combat, runtime), receipt, selection.temporaryHp, die);
  if(surgeDamageId&&nextDamage)nextDamage.seconds=0;
  if(surgeSaveId&&nextSave)nextSave.seconds=0;
  openSurge(character,combat,receipt);
  if (selection.targetMark) createTargetMark(character, combat, receipt, selection.targetMark);
  if (twinTargets) {
    if (combat.classState.spellTwins.length >= 40) throw new CharacterRuntimeError('Close older Twinned Spell target records first');
    combat.classState.spellTwins.push({ cast: receipt, targets: twinTargets.map(name => ({ name, applied: false, note: '' })) });
  }
  const saveTargets = twinTargets && (spellSavingThrow(original)||requiresVisibleSpellTargets(original)) ? { targets: twinTargets.map((name,index) => ({ name, metamagic: false, visual:selection.twin?.visual?.[index]??undefined, surgeSight:selection.twin?.surgeSight?.[index]??undefined })), eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: selection.twin?.respectsCharmed ?? false } : selection.targets;
  if (selection.glyph) {
    receipt.rollsOpened = true;
    combat.classState.spellGlyphs.push({cast: receipt, inscription: selection.glyph, savedSpell: storedGlyph, state: {phase: 'inscribed'}});
  } else {
    if (!startSpellWard(character, combat, original, receipt, saveTargets) &&
        !startSpellFaithfulHound(character,combat,receipt,selection.faithfulHound)) {
      if (!startSpellSummon(character, combat, receipt, die, saveTargets)) openSpellSaves(character, combat, original, receipt, saveTargets);
      openSpellRolls(character, combat, original, receipt);
    }
    openSpellHealing(character,combat,receipt);
  }
  if(original.id==='mirror-image')startMirrorImage(combat,receipt);
  if (preset && !selection.glyph && !combat.classState.spellRolls.some(session => session.cast.id === receipt.id)) throw new CharacterRuntimeError('This preset needs an available spell casting ability');
  rememberSpellCast(character, combat, receipt);
  combat.classState.sorcerer.tempestuousWindow=!tempestuous&&!tempestuousIssue(character,combat,spell.level,spell.casting_time??'')?{castId:receipt.id,turn:combat.classState.turn}:undefined;
  const meta = selection.metamagic ? castMetamagicProfiles[selection.metamagic] : null;
  let summary = `已施放${name}${selection.psionicSorcery?`，灵能术法消耗${original.level}术法点；免除言语、姿势及非消耗材料`:selection.shadowDarkness?'，幽暗之瞳消耗2术法点；仅能看穿本次法术的黑暗':ritual?`，${ritual.source === 'artificer' ? '奇械师' : '法师'}仪式免法术位`:wizardCasting ? `，${wizardCasting.mode==='mastery'?'法术精通':'招牌法术'}免法术位` : spell.level ? `，消耗${spellPoolName(selection.pool!, true)} ${selection.slotLevel} 环位` : ''}${meta ? `；${meta.name}，消耗 ${cost} 术法点` : ''}${spell.concentration ? '，开始专注' : ''}`;
  let summaryEn = `Cast ${nameEn}${selection.psionicSorcery?`; Psionic Sorcery spent ${original.level} SP; no verbal, somatic or non-consumed material components`:selection.shadowDarkness?'; Eyes of the Dark spent 2 sorcery points; see through only this spell’s darkness':ritual?`; ${ritual.source} ritual without a slot`:wizardCasting ? `; ${wizardCasting.mode==='mastery'?'Spell Mastery':'Signature Spells'} without a slot` : spell.level ? `; spent ${selection.pool} level ${selection.slotLevel} slot` : ''}${meta ? `; ${meta.nameEn}, spent ${cost} sorcery points` : ''}${spell.concentration ? '; concentration started' : ''}`;
  if(heartStorm){summary+=`；风暴之心 ${heartStorm.damageType}：${heartStorm.targets.map(t=>`${t.name} ${t.damage}`).join('，')}`;summaryEn+=`; Heart of the Storm ${heartStorm.damageType}: ${heartStorm.targets.map(t=>`${t.name} ${t.damage}`).join(', ')}`;}
  if(tempestuous){summary+=`；暴风魔法：紧接施法${tempestuous.timing==='before'?'前':'后'}飞行${tempestuous.feet}尺，${tempestuous.route}；消耗附赠动作，不引发借机攻击`;summaryEn+=`; Tempestuous Magic: fly ${tempestuous.feet} ft immediately ${tempestuous.timing} casting, ${tempestuous.route}; bonus action, no opportunity attacks`;}
  if (preset) { summary += `；预设 ${preset.name}`; summaryEn += `; preset ${preset.name}`; }
  if (storedGlyph) {
    summary += `；已消耗 ${storedGlyph.slotLevel} 环${spellPoolName(storedGlyph.pool, true)}法术位储存${storedGlyph.name}，等待触发`;
    summaryEn += `; spent another ${storedGlyph.pool} level ${storedGlyph.slotLevel} slot to store ${storedGlyph.nameEn} until triggered`;
  }
  if (selection.targetMark) { summary += `；标记 ${selection.targetMark.target}`; summaryEn += `; marked ${selection.targetMark.target}`; }
  const temporaryHp = combat.spellTempHp?.find(entry => entry.castId === receipt.id);
  if (temporaryHp?.status === 'applied') {
    summary += `；获得 ${temporaryHp.amount} 点临时生命`;
    summaryEn += `; gained ${temporaryHp.amount} temporary hit points`;
  } else if (temporaryHp?.status === 'choose') {
    summary += `；可用 ${temporaryHp.amount} 点临时生命替换当前值`;
    summaryEn += `; choose whether to replace your current temporary hit points with ${temporaryHp.amount}`;
  }
  if (focus) {summary += `；${focus.receipt.kind === 'arcane-armor' ? '穿戴法器' : '手持法器'} ${focus.receipt.name}`; summaryEn += `; ${focus.receipt.kind === 'arcane-armor' ? 'worn' : 'held'} focus ${focus.receipt.nameEn}`;
    if (focus.receipt.materials) {summary += focus.receipt.materials.consumed ? '；已消耗所选材料' : '；保留有价材料'; summaryEn += focus.receipt.materials.consumed ? '; selected materials consumed' : '; priced materials retained';}}
  endSurgeInvisibility(combat,'spell');
  return { runtime, name, nameEn, summary, summaryEn, inventoryConsumption: selection.psionicSorcery?psionicItems.map(({itemKey,quantity})=>({itemKey,quantity})):focus?.consumption };
}
