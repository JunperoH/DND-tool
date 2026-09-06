import { useEarlyStepLocale } from './early-step-locale';
import { BookMarked, Check, LockKeyhole } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  useWizardStore,
} from '@/stores/character-creation';
import {
  EXPANSION_RULE_SOURCES,
  ruleSourceLabel,
  type ExpansionRuleSource,
} from '@/lib/source-labels';

const SOURCE_DETAILS: Record<ExpansionRuleSource, {
  shortName: string;
  year: string;
  summary: string;
}> = {
  xgte2017: {
    shortName: 'XGtE',
    year: '2017',
    summary: '子职、专长与法术',
  },
  tcoe2020: {
    shortName: 'TCoE',
    year: '2020',
    summary: '奇械师、子职与可选规则',
  },
  mtof2018: {
    shortName: 'MToF',
    year: '2018',
    summary: '亚种、血脉与专长',
  },
  vgm2016: {
    shortName: 'VGM',
    year: '2016',
    summary: '怪物种族与亚种',
  },
  motm2022: {
    shortName: 'MotM',
    year: '2022',
    summary: '多元宇宙可玩种族',
  },
  ftod2021: {
    shortName: 'FToD',
    year: '2021',
    summary: '龙裔、子职、专长与法术',
  },
  gotg2023: {
    shortName: 'GotG',
    year: '2023',
    summary: '巨人主题背景、专长与子职',
  },
};

export default function RulesSetupStep() {
  const { tx } = useEarlyStepLocale();
  const enabledSources = useWizardStore((state) =>
    state.enabledExpansionSources);
  const enabledSet = new Set(enabledSources);

  const applySources = (next: ExpansionRuleSource[]) => {
    const current = useWizardStore.getState();
    const hasCharacterSelections = Boolean(
      current.raceId
      || current.classes.length > 0
      || current.backgroundId
      || current.selectedSpells.length > 0
      || current.levelChoices.length > 0
      || Object.keys(current.featureChoices).length > 0
      || current.inventory.length > 0,
    );
    if (hasCharacterSelections) {
      const confirmed = window.confirm(
        tx('修改规则来源会清空已经填写的建卡内容，以免角色继续引用已停用的规则。是否继续？'),
      );
      if (!confirmed) return;
      current.reset();
    }
    useWizardStore.getState().setEnabledExpansionSources(next);
  };

  const toggleSource = (source: ExpansionRuleSource) => {
    const next = enabledSet.has(source)
      ? enabledSources.filter((item) => item !== source)
      : [...enabledSources, source];
    applySources(next);
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 flex items-center gap-2 text-primary">
            <BookMarked className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-[0.18em]">{tx("建卡起点")}</span>
          </div>
          <h2 className="text-3xl font-semibold tracking-[-0.025em]">{tx("规则设定")}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{tx("玩家手册 2014 始终启用。勾选本次建卡允许使用的扩展模组，后续页面只显示这些来源的内容。")}</p>
        </div>
        <Badge variant="secondary" className="tabular-nums">{tx("已启用")} {enabledSources.length} / {EXPANSION_RULE_SOURCES.length} {tx("本扩展")}</Badge>
      </div>

      <div className="relative overflow-hidden border border-black bg-[#242321] p-5 text-white shadow-[0_8px_22px_rgba(35,29,24,0.1)]">
        <div className="absolute inset-y-0 left-0 w-1 bg-primary" />
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center border border-[#d4bb90]/35 bg-white/5 text-[#d4bb90]">
            <LockKeyhole className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{tx("玩家手册 2014")}</p>
              <Badge variant="outline" className="border-white/55 bg-white/5 text-white">PHB</Badge>
              <Badge>{tx("固定启用")}</Badge>
            </div>
            <p className="mt-1 text-xs text-white/72">{tx("十二个基础职业、核心种族、背景、专长与法术规则")}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{tx("可选扩展模组")}</h3>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => applySources([])}
          >{tx("仅核心规则")}</Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => applySources([...EXPANSION_RULE_SOURCES])}
          >{tx("全部启用")}</Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {EXPANSION_RULE_SOURCES.map((source) => {
          const detail = SOURCE_DETAILS[source];
          const enabled = enabledSet.has(source);
          return (
            <button
              key={source}
              type="button"
              role="checkbox"
              aria-checked={enabled}
              onClick={() => toggleSource(source)}
              className={[
                'group relative flex min-h-20 items-start gap-3 overflow-hidden border p-3 text-left transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out hover:-translate-y-0.5 active:scale-[0.99] sm:min-h-24 sm:p-4',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                enabled
                  ? 'border-primary/65 bg-[#f8f1eb] shadow-[inset_4px_0_0_0_var(--color-primary),0_6px_16px_rgba(59,39,28,0.06)]'
                  : 'border-border bg-background/70 hover:border-foreground/30 hover:bg-muted/35',
              ].join(' ')}
            >
              <span className={[
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border transition-colors',
                enabled
                  ? 'border-primary bg-primary text-white'
                  : 'border-muted-foreground/40 bg-background',
              ].join(' ')}>
                {enabled && <Check className="size-3.5" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold leading-tight">
                    {tx(ruleSourceLabel(source))}
                  </span>
                  <Badge variant="outline">{detail.shortName}</Badge>
                </span>
                <span className="mt-2 block text-xs text-muted-foreground">
                  {detail.year} · {tx(detail.summary)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
