import { Suspense } from 'react'
import { Compass, ScrollText, UserRoundPlus } from 'lucide-react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export default function Layout() {
  const { t, i18n } = useTranslation()
  const { pathname } = useLocation()
  const isZh = i18n.language.startsWith('zh')

  const navLinks = [
    { to: '/', label: t('nav.home'), icon: Compass, active: pathname === '/' },
    { to: '/characters', label: t('nav.characters'), icon: ScrollText, active: pathname.startsWith('/characters') && pathname !== '/characters/new' },
    { to: '/characters/new', label: t('nav.create'), icon: UserRoundPlus, active: pathname === '/characters/new' },
  ]

  const renderLinks = () => navLinks.map(({ to, label, icon: Icon, active }) => (
    <Link key={to} to={to} aria-current={active ? 'page' : undefined} className="site-nav-link">
      <Icon aria-hidden="true" size={17} strokeWidth={1.7} />
      <span>{label}</span>
    </Link>
  ))

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="site-header">
        <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="site-brand">
            <span className="sigil" aria-hidden="true"><img src="/ledger-icon.png" width={26} height={26} alt="" /></span>
            <span>{t('app.title')}</span>
          </Link>
          <nav className="site-nav hidden md:flex" aria-label={isZh ? '主导航' : 'Primary navigation'}>
            {renderLinks()}
          </nav>
          <button
            type="button"
            onClick={() => void i18n.changeLanguage(isZh ? 'en' : 'zh')}
            aria-label={isZh ? 'Switch to English' : '切换为中文'}
            className="forge-button forge-button--quiet min-w-11 px-2.5"
          >
            {isZh ? 'EN' : '中文'}
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-10 lg:pt-8">
        <Suspense key={pathname} fallback={<p role="status" className="material-panel px-5 py-12 text-center text-muted-foreground">{t('common.loading')}</p>}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="site-footer hidden md:block">
        D&D 5e · SRD 5.1 + PHB
      </footer>

      <nav className="site-mobile-nav md:hidden" aria-label={isZh ? '移动端主导航' : 'Mobile navigation'}>
        {renderLinks()}
      </nav>
    </div>
  )
}
