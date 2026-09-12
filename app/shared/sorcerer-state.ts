import {adeptLearningSchema} from './adept-advancement.js';
import {cavalcadeState} from './clockwork-cavalcade-state.js';
import {tranceState} from './trance-order-state.js';
import {balanceState} from './restore-balance-state.js';
import {bastionState} from './bastion-law-state.js';
import {implosionState} from './warping-implosion-state.js';
import {fleshState} from './revelation-flesh-state.js';
import {psionicLearningSchema} from './psionic-learning-state.js';
import {speechState} from './telepathic-speech-state.js';
import {surgeState} from './wild-surge-state.js';
import {tidesState} from './tides-chaos.js';
import {bendLuckRecords} from './bend-luck-state.js';
import {shadowWalkState,umbralState} from './shadow-transform-state.js';
import {houndState} from './hound-state.js';
import {graveState} from './strength-grave-state.js';
import {windSoulState} from './wind-soul-state.js';
import {furyRecords} from './storm-fury-state.js';
import {presenceStateSchema} from './draconic-presence-state.js';
import {affinityResistanceSchema} from './elemental-affinity-state.js';
import {alliedHealingSchema} from './allied-healing-state.js';
import {spellHealingSchema} from './spell-healing-state.js';
import {favoredDeathSaveSchema} from './sorcerer-death-state.js';
import { z } from 'zod';
import { sorcererLearningSchema } from './sorcerer-learning-state.js';
import { createdSpellSlotsSchema } from './spell-slots.js';

export const sorcererStateSchema = z.object({ createdSlots: createdSpellSlotsSchema, cavalcade:cavalcadeState.optional(), trance:tranceState.optional(), bastion:bastionState.optional(), balance:balanceState.optional(), implosion:implosionState.optional(), flesh:fleshState.optional(), psionic:psionicLearningSchema.optional(), clockwork:psionicLearningSchema.optional(), clockworkManifest:z.number().int().min(1).max(6).optional(), speech:speechState.optional(), surge:surgeState.optional(), tides:tidesState.optional(), bombardmentTurn:z.number().int().optional(), bendLuck:bendLuckRecords.optional(), shadowWalk:shadowWalkState.optional(),umbral:umbralState.optional(), hounds:houndState.optional(), grave:graveState.optional(), shadowDarkness:z.object({castId:z.string().uuid(),remainingSeconds:z.number().int().min(0).max(1200)}).optional(), windSoul:windSoulState.optional(), stormFury:furyRecords.optional(), stormGuide:z.object({rain:z.boolean(),wind:z.object({direction:z.string().min(1).max(100),ownEnds:z.number().int().min(1).max(2)}).nullable()}).optional(), tempestuousWindow:z.object({castId:z.string().uuid(),turn:z.number().int().positive()}).optional(), presence:presenceStateSchema.optional(), affinityResistance:affinityResistanceSchema.optional(),
  alliedHealing:alliedHealingSchema, healing:spellHealingSchema, healingUsedTurn:z.number().int().nullable().default(null),
  adeptLearning:adeptLearningSchema, learning: sorcererLearningSchema, deathSave:favoredDeathSaveSchema,
  dragonWings:z.object({at:z.string().datetime(),armorKeys:z.array(z.string()).max(30),clothing:z.enum(['adapted','damage-accepted'])}).optional(),
  wings: z.object({ appearance: z.enum(['eagle', 'bat', 'dragonfly', 'spectral']), at: z.string() }).nullable().default(null),
});
export const emptySorcererState = () => sorcererStateSchema.parse({});
