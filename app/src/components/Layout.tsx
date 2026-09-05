import { Compass, Dices, ScrollText, UserRoundPlus } from 'lucide-react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export default function Layout() {
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const isZh = i18n.language.startsWith('zh')

  const toggleLang = () => {
    void i18n.changeLanguage(isZh ? 'en' : 'zh')
  }

  const navLinks = [
    { to: '/', label: t('nav.home'), icon: Compass },
    { to: '/characters', label: t('nav.characters'), icon: ScrollText },
    { to: '/characters/new', label: t('nav.create'), icon: UserRoundPlus },
  ]

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/'
    if (to === '/characters/new') return location.pathname === to
    return location.pathname.startsWith('/characters')
      && location.pathname !== '/characters/new'
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 border-t-4 border-t-primary border-b border-[#3b3935] bg-dnd-dark text-[#f4f0e8] shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
        <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-7">
            <Link
              to="/"
              className="group flex min-h-11 min-w-0 items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e15a65] focus-visible:ring-offset-2 focus-visible:ring-offset-dnd-dark"
            >
              <span className="flex size-10 shrink-0 items-center justify-center border border-[#6c665b] bg-[#292824] text-[#d8bd8b] shadow-[inset_0_0_0_2px_#171717] transition-transform duration-150 ease-out group-hover:-translate-y-0.5 group-active:scale-[0.98]">
                <Dices className="size-5" strokeWidth={1.8} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold tracking-[-0.01em] text-[#fffdfa] sm:text-base">
                  {t('app.title')}
                </span>
                <span className="hidden text-xs text-[#aaa49a] lg:block">
                  {t('app.subtitle')}
                </span>
              </span>
            </Link>

            <nav className="hidden items-center gap-1 md:flex" aria-label={isZh ? '主导航' : 'Primary navigation'}>
              {navLinks.map((link) => {
                const active = isActive(link.to)
                const Icon = link.icon
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex min-h-11 items-center gap-2 px-3 text-sm font-semibold transition-[background-color,color,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e15a65] focus-visible:ring-offset-2 focus-visible:ring-offset-dnd-dark active:scale-[0.98] ${
                      active
                        ? 'bg-[#292824] text-white after:absolute after:inset-x-3 after:-bottom-3 after:h-0.5 after:bg-primary'
                        : 'text-[#bdb7ad] hover:-translate-y-0.5 hover:bg-[#292824] hover:text-white'
                    }`}
                  >
                    <Icon className="size-4" strokeWidth={1.8} />
                    {link.label}
                  </Link>
                )
              })}
            </nav>
          </div>

          <button
            type="button"
            onClick={toggleLang}
            aria-label={isZh ? 'Switch to English' : '切换为中文'}
            className="min-h-11 min-w-11 border border-[#5c584f] bg-[#242320] px-3 text-xs font-bold text-[#d8bd8b] transition-[background-color,color,border-color,transform] duration-150 ease-out hover:-translate-y-0.5 hover:border-[#d8bd8b] hover:bg-[#312f2b] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e15a65] focus-visible:ring-offset-2 focus-visible:ring-offset-dnd-dark active:scale-[0.98]"
          >
            {isZh ? 'EN' : '中文'}
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-28 sm:px-6 md:pb-10 lg:py-8">
        <Outlet />
      </main>

      <footer className="mt-auto hidden border-t-4 border-t-primary bg-dnd-dark py-5 text-center text-xs text-[#aaa49a] md:block">
        D&D 5e Character Builder · SRD 5.1 + PHB Chinese
      </footer>

      <nav
        className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-3 border-t border-[#4b4943] bg-dnd-dark px-2 pb-[env(safe-area-inset-bottom)] text-[#f4f0e8] shadow-[0_-8px_24px_rgba(0,0,0,0.2)] md:hidden"
        aria-label={isZh ? '移动端主导航' : 'Mobile navigation'}
      >
        {navLinks.map((link) => {
          const active = isActive(link.to)
          const Icon = link.icon
          return (
            <Link
              key={link.to}
              to={link.to}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-16 flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#e15a65] active:bg-[#292824] ${
                active ? 'text-white' : 'text-[#aaa49a] hover:text-white'
              }`}
            >
              <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} />
              <span>{link.label}</span>
              {active && <span className="absolute inset-x-6 top-0 h-0.5 bg-primary" />}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
