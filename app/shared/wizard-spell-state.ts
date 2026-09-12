import { z } from 'zod';
export const WIZARD_SPELL_FEATURES = { mastery: 'spell-mastery', signature: 'signature-spell' } as const;
export const wizardCastingSchema = z.enum(['mastery', 'signature']);
export type WizardCasting = z.infer<typeof wizardCastingSchema>;
const spellId = z.string().min(1).max(160);
const choice = z.object({ id: z.string().uuid(), spells: z.tuple([spellId, spellId]), at: z.string().datetime() });
export const emptyWizardSpells = () => ({ mastery: null, signature: null, signatureUsed: [], changes: [], prepared: null, rests: 0, preparedRest: -1 });
export const wizardSpellStateSchema = z.object({
 prepared: z.array(spellId).max(30).nullable().default(null), rests:z.number().int().min(0).default(0), preparedRest:z.number().int().min(-1).default(-1),
 mastery: choice.nullable().default(null), signature: choice.nullable().default(null),
 signatureUsed: z.array(spellId).max(2).default([]),
 changes: z.array(choice.extend({ mode: wizardCastingSchema, studiedHours: z.number().int().min(0).max(8) })).max(20).default([]),
}).default(emptyWizardSpells);
export const wizardSpellSelectionSchema = z.object({ ability: z.literal('configure-wizard-spells'), mode: wizardCastingSchema,
 spells: z.tuple([spellId, spellId]), inSpellbook: z.literal(true), studiedEightHours: z.literal(true).optional(),
});
export const wizardPrepareSelectionSchema = z.object({ability:z.literal('prepare-wizard-spells'), spells:z.array(spellId).max(30), expectedRest:z.number().int().min(0), studied:z.literal(true)});
