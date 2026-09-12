import type {SpellRollSession} from '../../shared/spell-roll-state';
import type {CharacterRecord} from '../../shared/character-document';
import type {AffinityChoice,AffinityPart} from '../components/combat/ElementalAffinity';
import {availableSorceryPoints} from '../../shared/spell-metamagic';
export function affinityReady(session:SpellRollSession,parts:AffinityPart[],value:AffinityChoice|undefined,character:CharacterRecord){return !value||!!session.affinitySource&&!session.affinityUsed&&parts.some(p=>p.id===value.partId&&p.type===session.affinitySource!.type)&&(!value.resistance||availableSorceryPoints(character)>0);}
