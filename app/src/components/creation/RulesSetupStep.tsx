import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEarlyStepLocale } from './early-step-locale';
import { BookMarked, Check, LockKeyhole } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
  scag2015: { shortName: 'SCAG', year: '2015', summary: '子职、亚种和背景' },
  egw2020: { shortName: 'EGW', year: '2020', summary: '子职、种族和时空魔法' },
  scc2021: { shortName: 'SCC', year: '2021', summary: '学院背景、专长与法术' },
  dmg2014: { shortName: 'DMG', year: '2014', summary: '死亡领域与破誓者' },
};

export default function RulesSetupStep() {
  const { tx } = useEarlyStepLocale();
  const { t } = useTranslation();
  const [pendingSources, setPendingSources] = useState<ExpansionRuleSource[] | null>(null);
  const sourceTrigger = useRef<HTMLButtonElement | null>(null);
  const enabledSources = useWizardStore((state) =>
    state.enabledExpansionSources);
  const enabledSet = new Set(enabledSources);
  const editing = useWizardStore(state => state.editingBuildRevision !== null);

  const applySources = (next: ExpansionRuleSource[], trigger: HTMLButtonElement) => {
    const current = useWizardStore.getState();
    const removingSource = current.enabledExpansionSources.some(source => !next.includes(source));
    if (editing && removingSource) return;
    const hasCharacterSelections = Boolean(
      current.raceId
      || current.classes.length > 0
      || current.backgroundId
      || current.selectedSpells.length > 0
      || current.levelChoices.length > 0
      || Object.keys(current.featureChoices).length > 0
      || current.inventory.length > 0,
    );
    if (removingSource && hasCharacterSelections) {
      sourceTrigger.current = trigger;
      setPendingSources(next);
      return;
    }
    useWizardStore.getState().setEnabledExpansionSources(next);
  };

  const toggleSource = (source: ExpansionRuleSource, trigger: HTMLButtonElement) => {
    const next = enabledSet.has(source)
      ? enabledSources.filter((item) => item !== source)
      : [...enabledSources, source];
    applySources(next, trigger);
  };

  return (
    <div className="space-y-7">
      <Dialog open={pendingSources !== null} onOpenChange={(open) => { if (!open) setPendingSources(null); }}>
        <DialogContent showCloseButton={false} finalFocus={sourceTrigger}>
          <DialogHeader>
            <DialogTitle>{tx("规则设定")}</DialogTitle>
            <DialogDescription>{tx("修改规则来源会清空已经填写的建卡内容，以免角色继续引用已停用的规则。是否继续？")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t('actions.cancel')}</DialogClose>
            <Button variant="destructive" onClick={() => {
              if (!pendingSources) return;
              const current = useWizardStore.getState();
              current.reset();
              current.setEnabledExpansionSources(pendingSources);
              setPendingSources(null);
            }}>{t('common.confirm')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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

      <div className="material-panel flex items-center p-5">
        <div className="flex items-center gap-3">
          <div className="sigil size-11">
            <LockKeyhole className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{tx("玩家手册 2014")}</p>
              <Badge variant="outline" className="border-frame bg-recess text-brass">PHB</Badge>
              <Badge>{tx("固定启用")}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{tx("十二个基础职业、核心种族、背景、专长与法术规则")}</p>
          </div>
        </div>
      </div>

      {editing && <p className="text-sm text-muted-foreground">{t('wizardDraft.editSources')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{tx("可选扩展模组")}</h3>
        <div className="flex gap-2">
          {!editing && <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={(event) => applySources([], event.currentTarget)}
          >{tx("仅核心规则")}</Button>}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={(event) => applySources([...EXPANSION_RULE_SOURCES], event.currentTarget)}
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
              disabled={editing && enabled}
              onClick={(event) => toggleSource(source, event.currentTarget)}
              className={[
                'group relative flex min-h-20 items-start gap-3 overflow-hidden border p-3 text-left transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out enabled:hover:-translate-y-0.5 active:scale-[0.99] sm:min-h-24 sm:p-4',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                enabled
                  ? 'border-primary/65 bg-accent shadow-[inset_4px_0_0_0_var(--color-primary),0_6px_16px_rgba(59,39,28,0.06)]'
                  : 'border-border bg-background/70 hover:border-foreground/30 hover:bg-muted/35',
              ].join(' ')}
            >
              <span className={[
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border transition-colors',
                enabled
                  ? 'border-primary bg-primary text-primary-foreground'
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
