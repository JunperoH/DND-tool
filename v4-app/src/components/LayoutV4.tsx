import { Suspense } from 'react'
import { Compass, Moon, ScrollText, Sun, UserRoundPlus } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@v4/context/ThemeContext'

export default function LayoutV4() {
  const { t, i18n } = useTranslation()
  const { pathname } = useLocation()
  const { theme, toggleTheme } = useTheme()
  const isZh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh')

  // On the character sheet (/characters/:id), CharacterSheetV4 renders a unified single-row contextual header
  // so the player never suffers double-stacked sticky bars.
  const isCharacterSheet = /^\/characters\/\d+\/?$/.test(pathname)

  const navLinks = [
    { to: '/', label: t('nav.home'), icon: Compass, active: pathname === '/' },
    { to: '/characters', label: t('nav.characters'), icon: ScrollText, active: pathname.startsWith('/characters') && pathname !== '/characters/new' },
    { to: '/characters/new', label: t('nav.create'), icon: UserRoundPlus, active: pathname === '/characters/new' },
  ]

  if (isCharacterSheet) {
    return (
      <div className="v4-sheet-shell">
        <Suspense
          key={pathname}
          fallback={
            <div className="mx-auto my-12 w-full max-w-4xl px-4">
              <div className="v4-panel p-10 text-center text-muted-foreground" role="status">
                {t('common.loading')}
              </div>
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="v4-topbar">
        <div className="v4-topbar-inner">
          <Link to="/" className="v4-brand">
            <span className="v4-brand-crest" aria-hidden="true">
              <img src="/ledger-icon.png" width={22} height={22} alt="" />
            </span>
            <span>{t('app.title')}</span>
            <span className="v4-brand-tag">v4</span>
          </Link>

          <nav className="v4-nav hidden md:flex" aria-label={isZh ? '主导航' : 'Primary navigation'}>
            {navLinks.map(({ to, label, icon: Icon, active }) => (
              <Link key={to} to={to} aria-current={active ? 'page' : undefined} className="v4-nav-link">
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="v4-btn v4-btn--ghost v4-btn--icon"
              aria-label={theme === 'dark' ? (isZh ? '切换羊皮浅色主题' : 'Switch to parchment light theme') : (isZh ? '切换黑曜暗色主题' : 'Switch to obsidian dark theme')}
              title={theme === 'dark' ? (isZh ? '羊皮浅色' : 'Parchment light') : (isZh ? '黑曜暗色' : 'Obsidian dark')}
            >
              {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => void i18n.changeLanguage(isZh ? 'en' : 'zh')}
              aria-label={isZh ? 'Switch to English' : '切换为中文'}
              className="v4-btn v4-btn--sm v4-mono"
            >
              {isZh ? 'EN' : '中文'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-[calc(5.2rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-12">
        <Suspense
          key={pathname}
          fallback={
            <div className="v4-panel p-10 text-center text-muted-foreground" role="status">
              {t('common.loading')}
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      <footer className="hidden border-t border-border py-4 text-center text-xs text-muted-foreground md:block">
        D&amp;D 5e · SRD 5.1 + PHB · Tabletop Console v4
      </footer>

      <nav className="v4-mobile-nav md:hidden" aria-label={isZh ? '移动端导航' : 'Mobile navigation'}>
        {navLinks.map(({ to, label, icon: Icon, active }) => (
          <Link key={to} to={to} aria-current={active ? 'page' : undefined}>
            <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  )
}
