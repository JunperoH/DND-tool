import { BookOpen } from 'lucide-react'
import type { CharacterRecord } from '../../../shared/character-document'
import { FeatureRules } from './FeatureRules'
import { useState } from 'react'

export function FeatureQuickReference({ features, zh }: { features: CharacterRecord['features']; zh: boolean }) {
  const [selected, setSelected] = useState<number | null>(null)
  if (!features.length) return null
  const name = (feature: CharacterRecord['features'][number]) =>
    (zh ? feature.name_zh : feature.name_en) || feature.name || feature.feature_id
  const featureButtons = features.map((feature, index) => <div key={feature.feature_id ?? index}>
    <button className="v3-small-button" type="button" aria-expanded={selected === index}
      onClick={() => setSelected(selected === index ? null : index)}>{name(feature)}</button>
    {selected === index && <div className="v3-reference-body"><FeatureRules feature={feature} zh={zh} /></div>}
  </div>)
  return <section className="v3-dock-card" aria-label={zh ? '特性速查' : 'Feature reference'}>
    <h2><BookOpen size={16} aria-hidden="true" />{zh ? '特性速查' : 'Feature reference'}</h2>
    <div data-testid="feature-quick-reference">
      <div className="v3-feature-quick-links">{featureButtons.slice(0, 4)}</div>
      {features.length > 4 && <details>
        <summary className="v3-disclosure">{zh ? `更多特性 · ${features.length - 4}` : `More features · ${features.length - 4}`}</summary>
        <div className="v3-feature-quick-links">{featureButtons.slice(4)}</div>
      </details>}
    </div>
  </section>
}
