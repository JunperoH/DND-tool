import { ArrowRight, BookCheck, Calculator, LibraryBig, Route, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import heroImage from '@/assets/adventure-party-hero.png'

const FLOW_ITEMS = [
  ['home.routeRules', 'home.routeRulesDesc'],
  ['home.routeIdentity', 'home.routeIdentityDesc'],
  ['home.routeBuild', 'home.routeBuildDesc'],
  ['home.routeReady', 'home.routeReadyDesc'],
] as const

export default function Home() {
  const { t } = useTranslation()

  return (
    <div className="space-y-7 lg:space-y-9">
      <section className="relative isolate min-h-[36rem] overflow-hidden border border-black/70 bg-[#111] text-white shadow-[0_24px_60px_rgba(24,20,17,0.2)] sm:min-h-[40rem] lg:min-h-[42rem]">
        <img
          src={heroImage}
          alt="四名冒险者望向古城遗迹"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-[66%_center]"
        />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(8,8,8,0.97)_0%,rgba(8,8,8,0.86)_34%,rgba(8,8,8,0.34)_65%,rgba(8,8,8,0.1)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-52 bg-gradient-to-t from-black/80 to-transparent" />
        <div className="absolute inset-x-0 top-0 h-1 bg-primary" />

        <div className="flex min-h-[36rem] max-w-3xl flex-col justify-center px-6 py-14 sm:min-h-[40rem] sm:px-10 lg:min-h-[42rem] lg:px-14">
          <p className="mb-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#d4bb90]">
            <span className="h-px w-9 bg-[#d4bb90]" />
            {t('home.eyebrow')}
          </p>
          <h1 className="max-w-2xl text-4xl font-semibold leading-[1.08] tracking-[-0.035em] text-white sm:text-6xl lg:text-7xl">
            {t('home.welcome')}
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-white/76 sm:text-lg">
            {t('home.desc')}
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/characters/new"
              className="group inline-flex min-h-12 items-center justify-center gap-2 border border-primary bg-primary px-6 text-sm font-semibold text-white shadow-[4px_4px_0_rgba(0,0,0,0.36)] transition-[background-color,transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:bg-brand-700 hover:shadow-[5px_5px_0_rgba(0,0,0,0.42)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black active:translate-y-0 active:shadow-none"
            >
              {t('home.newChar')}
              <ArrowRight className="size-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/characters"
              className="inline-flex min-h-12 items-center justify-center border border-white/45 bg-black/22 px-6 text-sm font-semibold text-white backdrop-blur-sm transition-[background-color,border-color,transform] duration-150 ease-out hover:-translate-y-0.5 hover:border-white/80 hover:bg-black/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black active:translate-y-0"
            >
              {t('home.viewChars')}
            </Link>
          </div>

          <p className="mt-6 flex items-center gap-2 text-sm text-white/66">
            <ShieldCheck className="size-4 text-[#d4bb90]" strokeWidth={1.8} />
            {t('home.localFirst')}
          </p>
        </div>

        <div className="absolute bottom-0 right-0 hidden border-l border-t border-white/15 bg-black/50 px-5 py-3 text-right text-xs text-white/60 backdrop-blur-md sm:block">
          <p className="font-semibold uppercase tracking-[0.16em] text-white/80">D&D 5E</p>
          <p>中文规则 · 本地数据</p>
        </div>
      </section>

      <section
        className="grid divide-y divide-white/10 border border-black bg-[#1b1b1a] text-white sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        aria-label={t('home.capabilities')}
      >
        <Fact icon={Route} value="11" label={t('home.factSteps')} />
        <Fact icon={LibraryBig} value="8" label={t('home.factSources')} />
        <Fact icon={Calculator} value="AUTO" label={t('home.factRules')} />
      </section>

      <section className="relative overflow-hidden border border-border bg-card shadow-[0_14px_38px_rgba(38,31,25,0.08)]">
        <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
        <div className="grid gap-8 px-6 py-9 sm:px-9 lg:grid-cols-[0.72fr_1.28fr] lg:gap-12 lg:px-12 lg:py-12">
          <div>
            <span className="flex size-11 items-center justify-center border border-[#b49259]/45 bg-[#eee5d5] text-[#6b5130]">
              <BookCheck className="size-5" strokeWidth={1.8} />
            </span>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              {t('home.routeLabel')}
            </p>
            <h2 className="mt-2 max-w-md text-3xl font-semibold leading-tight tracking-[-0.025em] text-foreground sm:text-4xl">
              {t('home.routeTitle')}
            </h2>
            <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground">
              从规则边界开始，逐步完成身份、能力与装备。每一步只处理当下最重要的选择。
            </p>
          </div>

          <ol className="grid border-l border-t border-border sm:grid-cols-2">
            {FLOW_ITEMS.map(([title, desc], index) => (
              <li key={title} className="relative border-b border-r border-border bg-background/55 px-5 py-6 sm:min-h-40 sm:px-6">
                <span className="text-xs font-semibold tabular-nums tracking-[0.16em] text-primary">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="mt-5 text-lg font-semibold text-foreground">{t(title)}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{t(desc)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}

function Fact({
  icon: Icon,
  value,
  label,
}: {
  icon: typeof Route
  value: string
  label: string
}) {
  return (
    <div className="flex items-center gap-4 px-5 py-5 sm:px-6">
      <span className="flex size-10 shrink-0 items-center justify-center border border-white/15 bg-white/5 text-[#d4bb90]">
        <Icon className="size-5" strokeWidth={1.8} />
      </span>
      <div className="min-w-0">
        <p className="text-xl font-semibold tracking-tight tabular-nums text-white">{value}</p>
        <p className="text-sm text-white/62">{label}</p>
      </div>
    </div>
  )
}
