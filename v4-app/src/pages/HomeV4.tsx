import { useEffect, useState } from 'react'
import { ArrowRight, Compass, HeartPulse, ScrollText, ShieldAlert, Sparkles, Swords, UserRoundPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { lastOpenedCharacter, loadCharacterList, type CharacterSummary } from '@/lib/character-list'

function readableId(value: string | null) {
  return value?.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

export default function HomeV4() {
  const { t, i18n } = useTranslation()
  const isZh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh')
  const lang = isZh ? 'zh' : 'en'
  const [characters, setCharacters] = useState<CharacterSummary[]>([])

  useEffect(() => {
    const controller = new AbortController()
    void loadCharacterList(controller.signal)
      .then(list => {
        if (controller.signal.aborted) return
        const lastId = lastOpenedCharacter()
        const sorted = [...list].sort((a, b) => (a.id === lastId ? -1 : b.id === lastId ? 1 : 0))
        setCharacters(sorted.slice(0, 4))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const recentId = lastOpenedCharacter()

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      {/* Hero Showcase */}
      <section className="v4-hero">
        <div className="v4-hero-inner space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#e4bd74]/40 bg-black/45 px-3 py-1 text-xs font-semibold tracking-wider text-[#e4bd74] uppercase backdrop-blur-sm">
            <Compass size={13} aria-hidden="true" />
            D&amp;D 5e · Tabletop Console v4
          </div>
          <h1>{t('home.tabletopTitle')}</h1>
          <p className="max-w-lg text-sm leading-6 text-[#dfd2bc] sm:text-base">
            {t('home.tabletopDescription')}
          </p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link to="/characters" className="v4-btn v4-btn--primary !min-h-11 !px-5">
              <ScrollText size={16} aria-hidden="true" />
              {t('home.viewChars')}
            </Link>
            <Link to="/characters/new" className="v4-btn !min-h-11 !border-[#e4bd74]/40 !bg-black/50 !px-5 !text-[#f4ece0] hover:!bg-black/75">
              <UserRoundPlus size={16} aria-hidden="true" />
              {t('nav.create')}
            </Link>
          </div>
        </div>
      </section>

      {/* Active Adventurers Quick Resume Grid */}
      {characters.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <Swords size={18} className="text-brass" aria-hidden="true" />
              {isZh ? '快速回到跑团桌面' : 'Resume at the Table'}
            </h2>
            <Link to="/characters" className="inline-flex items-center gap-1 text-xs font-semibold text-brass hover:underline">
              {isZh ? '查看全部角色' : 'View full roster'}
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {characters.map(character => {
              const race = character.raceName?.[lang] ?? readableId(character.race_id)
              const classes = character.classNames?.map(n => n[lang]).join(' / ') || readableId(character.class_id)
              const status = character.status
              const ratio = status?.maxHp ? Math.min(1, Math.max(0, status.hp / status.maxHp)) : 1
              const hpState = ratio <= 0.25 ? 'critical' : ratio <= 0.5 ? 'bloodied' : 'healthy'
              const isLast = character.id === recentId

              return (
                <article key={character.id} className="v4-roster-card">
                  <Link to={`/characters/${character.id}#tab=combat`} className="flex flex-1 flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="truncate font-heading text-base font-bold text-foreground">{character.name}</h3>
                          {isLast && <span className="v4-pill v4-pill--brass !py-0 !text-[10px]">{isZh ? '上次' : 'Last'}</span>}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {[race, classes].filter(Boolean).join(' · ') || `Lv.${character.level}`}
                        </p>
                      </div>
                      <span className="v4-pill v4-mono shrink-0">Lv.{character.level}</span>
                    </div>

                    {status && (
                      <div className="mt-auto space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <HeartPulse size={12} className={hpState === 'critical' ? 'text-destructive' : 'text-success'} />
                            <span className="v4-mono font-semibold text-foreground">{status.hp}/{status.maxHp ?? '—'}</span>
                            {status.tempHp > 0 && <span className="v4-mono text-arcane">+{status.tempHp}</span>}
                          </span>
                          {status.concentrationDc !== null && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-warning">
                              <ShieldAlert size={12} /> DC {status.concentrationDc}
                            </span>
                          )}
                        </div>
                        <div className="v4-hp-track">
                          <div className="v4-hp-fill" data-state={hpState} style={{ width: `${Math.round(ratio * 100)}%` }} />
                        </div>
                      </div>
                    )}
                  </Link>
                  <div className="flex items-center justify-between border-t border-border bg-recess/60 px-3.5 py-2 text-xs">
                    <Link to={`/characters/${character.id}#tab=combat`} className="font-semibold text-brass hover:underline">
                      {isZh ? '进入战斗 →' : 'Combat →'}
                    </Link>
                    <Link to={`/characters/${character.id}#tab=abilities`} className="text-muted-foreground hover:text-foreground">
                      {isZh ? '角色档案' : 'Profile'}
                    </Link>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {/* Compact v4 Highlights */}
      <section className="grid gap-3 sm:grid-cols-3">
        {[
          {
            icon: Swords,
            title: isZh ? '零重排战斗工作台' : 'Zero-Reflow Combat Desk',
            desc: isZh ? '紧凑单层顶栏 + 右侧滑出规则/施法抽屉 + 三页签战术停靠栏，首屏专注行动与掷骰。' : 'Compact single header, slide-over rule/cast drawer, and 3-tab tactical dock keep actions front and center.',
          },
          {
            icon: Sparkles,
            title: isZh ? '法术位点阵与即时反馈' : 'Visual Slot Pips & Toasts',
            desc: isZh ? '法术书直观点阵扣位，豁免 1–6 快捷键与全局 Toast 回执让桌面结算零摩擦。' : 'Interactive spell slot pips, 1–6 save hotkeys, and global toast receipts remove tabletop friction.',
          },
          {
            icon: ScrollText,
            title: isZh ? '本地数据 100% 兼容' : '100% Local Data Compatible',
            desc: isZh ? '直连既有本地角色库与规则库，无需修改任何数据库结构，支持暗夜与羊皮双主题。' : 'Connects directly to your existing local SQLite API with zero DB changes and dark/light themes.',
          },
        ].map(item => (
          <div key={item.title} className="v4-panel flex items-start gap-3 p-4">
            <span className="inline-grid size-9 shrink-0 place-items-center rounded-lg border border-frame bg-accent text-brass">
              <item.icon size={17} aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
              <p className="text-xs leading-5 text-muted-foreground">{item.desc}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}
