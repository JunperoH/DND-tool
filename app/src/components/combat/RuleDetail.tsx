import { useEffect, useState } from 'react'
import type { RuleReferenceDetail, RuleReferenceKind } from '../../../shared/rule-reference'
import { api } from '@/lib/api'
import { ruleReferencePresentation } from '@/lib/rule-reference-presentation'
import { FeatureDescriptionBlocks } from './FeatureRules'

type LoadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: RuleReferenceDetail }

export function RuleDetail({ kind, id, zh }: { kind: RuleReferenceKind; id: string; zh: boolean }) {
  const [detail, setDetail] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    api.getRuleReference(kind, id).then(value => {
      if (current) setDetail({ status: 'ready', value })
    }, () => {
      if (current) setDetail({ status: 'error' })
    })
    return () => { current = false }
  }, [kind, id, attempt])
  const l = (cn: string, en: string) => zh ? cn : en
  if (detail.status === 'loading') return <p role="status">{l('正在读取规则…', 'Loading rule…')}</p>
  if (detail.status === 'error') return <div className="space-y-2">
    <p role="alert">{l('这条规则暂时无法加载。', 'This rule could not be loaded.')}</p>
    <button type="button" className="v3-small-button" onClick={() => { setDetail({ status: 'loading' }); setAttempt(attempt + 1) }}>{l('重试', 'Retry')}</button>
  </div>

  const rule = detail.value
  const content = ruleReferencePresentation(rule, zh ? 'zh' : 'en')
  const name = (zh ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || rule.id
  return <div className="space-y-3" data-testid="rule-lookup-detail">
    {content.kind === 'monster' && content.summary.map(line => <p key={line}>{line}</p>)}
    {content.facts.length > 0 && <dl className="v3-rule-facts">{content.facts.map(({ label, value }) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {content.kind === 'monster' ? content.sections.map(({ label, entries }) =>
      <section key={label} className="space-y-1">
        <h4 className="font-semibold">{label}</h4>
        {entries.map(entry => <p key={entry.name} className="whitespace-pre-line"><strong>{entry.name}</strong> {entry.desc}</p>)}
      </section>) : <>
      {content.qualifiers.length > 0 && <p className="v3-rule-qualifiers">{content.qualifiers.join(' · ')}</p>}
      {content.material && <p className="whitespace-pre-line">{l('材料', 'Materials')} · {content.material}</p>}
      {content.blocks.length > 0 ? <FeatureDescriptionBlocks blocks={content.blocks} caption={name} />
        : <p>{l('规则库暂无此条目的正文。', 'The rule library has no description for this entry.')}</p>}
      {content.upcast && <div className="space-y-1">
        <h4 className="font-semibold">{l('升环施法', 'At higher levels')}</h4>
        <p className="whitespace-pre-line">{content.upcast}</p>
      </div>}
    </>}
  </div>
}
