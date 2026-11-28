import { ManualEffectsControls } from './ManualEffectsControls';
import {MovementControls} from './MovementControls';
import {SurgeReincarnation} from './SurgeReincarnation';
import {SurgeGlow} from './SurgeGlow';
import {SurgePolymorph} from './SurgePolymorph';
import {SurgeVeil} from './SurgeVeil';
import {SurgeFlight} from './SurgeFlight';
import {SurgeAerial} from './SurgeAerial';
import {SurgeAstral} from './SurgeAstral';
import {SurgeCreatures} from './SurgeCreatures';
import {SurgeAreas} from './SurgeAreas';
import {SurgeActions} from './SurgeActions';
import {OrphanSurgeControls} from './WildSurgeControls';
import {SurgePerception} from './SurgePerception';
import {SurgeFireTouch} from './SurgeFireTouch';
import {SurgeAlterationHistory} from './SurgeAlteration';
import {SurgeAppearance} from './SurgeAppearance';
import {SurgeMirror} from './SurgeMirror';
import { OrphanCustomAttacks } from './CustomAttackControls';
import { DruidEquipmentRecords } from './DruidEquipmentControls';
import { DruidRiderResults } from './DruidRiderResults';
import { DruidTargetResults } from './DruidTargetResults';
import { DruidSpecialResults } from './DruidSpecialResults';
import { DruidTraitResults } from './DruidTraitResults';
import { SpellRollResults } from './SpellRollResults';
import { SpellSaveResults } from './SpellSaveResults';
import { ClericBattleResults } from './ClericBattleControls';
import { GraveResults } from './ClericDomainControls';
import { DOMAIN_FEATURES } from '../../../shared/cleric-domain-effects';
import { ClericEffects } from './ClericResults';
import { CreationEffects } from './CreationControls';
import { GlamourEffects } from './GlamourControls';
import { BardSocialEffects } from './BardSocialControls';
import { BardCollegeEffects } from './BardCollegeControls';
import { BardEffectsPanel } from './BardControls';
import { TinkeringObjects } from './TinkeringControls';
import { CombatEffectsPanel } from './BarbarianControls';
import { MonkEffectsPanel } from './MonkControls';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { ReincarnationAction } from '../../../shared/reincarnation-action';

export function AdvancedCombatTools({ character, originalCharacter, zh, busy, onAction, onReincarnation }: {
  character: CharacterRecord; originalCharacter: CharacterRecord; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>;
  onReincarnation: (action: ReincarnationAction) => Promise<boolean>;
}) {
  return <details className="v3-dock-card v3-advanced" data-testid="class-effect-tools">
    <summary className="v3-disclosure">{zh ? '职业效果与待结算记录' : 'Class effects and open records'}</summary>
    <div className="v3-advanced-body space-y-3">
      <DruidEquipmentRecords character={originalCharacter} zh={zh} busy={busy} onAction={onAction} />
      <DruidRiderResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <DruidTargetResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <DruidSpecialResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <DruidTraitResults character={character} zh={zh} busy={busy} onAction={onAction} />
      <OrphanCustomAttacks character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SpellRollResults character={character} orphanOnly zh={zh} busy={busy} onAction={onAction} />
      <SpellSaveResults character={character} orphanOnly zh={zh} busy={busy} onAction={onAction} />
      <SurgeAlterationHistory character={character} zh={zh}/>
      <SurgeActions character={character} zh={zh} busy={busy} onAction={onAction}/>
      <OrphanSurgeControls character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgePerception character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeFireTouch character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAppearance character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeGlow character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeReincarnation character={originalCharacter} zh={zh} busy={busy} onAction={onAction} onReincarnation={onReincarnation}/>
      <SurgePolymorph character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeVeil character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeFlight character={character} zh={zh} busy={busy} onAction={onAction}/>
      <MovementControls character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAerial character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAstral character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeCreatures character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeAreas character={character} zh={zh} busy={busy} onAction={onAction}/>
      <SurgeMirror character={character} zh={zh} busy={busy} onAction={onAction}/>
      <ManualEffectsControls character={character} zh={zh} busy={busy} onAction={onAction} />
      <CombatEffectsPanel character={character} zh={zh} />
      {!character.features.some((feature) => !feature.is_custom && feature.feature_id === DOMAIN_FEATURES['path-to-grave']) && <GraveResults character={character} zh={zh} busy={busy} onAction={onAction} />}
      <ClericEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <CreationEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <GlamourEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <BardSocialEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <BardCollegeEffects character={character} zh={zh} busy={busy} onAction={onAction} />
      <BardEffectsPanel character={character} zh={zh} busy={busy} onAction={onAction} />
      <MonkEffectsPanel character={character} zh={zh} busy={busy} onAction={onAction} />
      <TinkeringObjects character={character} zh={zh} busy={busy} onAction={onAction} />
      <ClericBattleResults character={character} zh={zh} busy={busy} onAction={onAction} />
    </div>
  </details>;
}
