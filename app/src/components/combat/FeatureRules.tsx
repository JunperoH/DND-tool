import type { CharacterRecord } from '../../../shared/character-document'
import { parseFeatureDescription, type FeatureDescriptionBlock } from '@/lib/feature-description'

export function FeatureRules({ feature, zh }: { feature: CharacterRecord['features'][number]; zh: boolean }) {
  const description = zh ? feature.description_zh || feature.description || feature.description_en
    : feature.description_en || feature.description || feature.description_zh
  if (!description) return <p>{zh ? '这项特性没有附带规则说明。' : 'No rules text is available for this feature.'}</p>
  return <FeatureDescriptionContent description={description} featureId={feature.feature_id ?? ''} locale={zh ? 'zh' : 'en'}
    caption={(zh ? feature.name_zh : feature.name_en) || feature.name} />
}

export function FeatureDescriptionContent({ description, featureId, locale, caption }: {
  description: string; featureId: string; locale: 'zh' | 'en'; caption: string
}) {
  return <FeatureDescriptionBlocks blocks={parseFeatureDescription(description, featureId, locale)} caption={caption} />
}

export function FeatureDescriptionBlocks({ blocks, caption }: { blocks: FeatureDescriptionBlock[]; caption: string }) {
  return <div className="space-y-3 text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{blocks.map((block, index) =>
    block.kind === 'paragraph' ? <p key={index} className="whitespace-pre-line">{block.text}</p>
      : <div key={index} className="overflow-x-auto border border-border bg-background/45"><table data-testid="feature-rules-table"
        className={block.headers.length > 3 ? 'min-w-[40rem] w-full border-collapse text-left' : 'w-full border-collapse text-left'}>
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-foreground/[0.04] text-foreground"><tr>{block.headers.map((header, cell) => <th key={cell} scope="col" className="border-b border-border px-3 py-2 text-xs font-semibold">{header}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) =>
          <td key={cellIndex} className={cellIndex === 0 ? 'border-b border-border whitespace-nowrap px-3 py-2 align-top font-semibold text-foreground' :
            'border-b border-border px-3 py-2 align-top'}>{cell}</td>)}</tr>)}</tbody>
      </table></div>)}</div>
}
