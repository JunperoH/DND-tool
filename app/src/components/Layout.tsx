import { Outlet, Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export default function Layout() {
  const { t, i18n } = useTranslation()
  const location = useLocation()

  const toggleLang = () => {
    i18n.changeLanguage(i18n.language === 'zh' ? 'en' : 'zh')
  }

  const navLinks = [
    { to: '/', label: t('nav.home') },
    { to: '/characters', label: t('nav.characters') },
    { to: '/characters/new', label: t('nav.create') },
  ]

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100">
      {/* Header */}
      <header className="bg-gray-800 border-b border-dnd-border shadow-lg">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          {/* Logo + nav */}
          <div className="flex items-center gap-6">
            <Link to="/" className="text-lg font-bold text-brand-400 hover:text-brand-500 transition-colors">
              {t('app.title')}
            </Link>
            <nav className="flex gap-1">
              {navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`px-3 py-1.5 rounded text-sm transition-colors ${
                    location.pathname === link.to
                      ? 'bg-brand-600/20 text-brand-400'
                      : 'text-gray-400 hover:text-gray-200 hover:bg-gray-700'
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Language toggle */}
          <button
            onClick={toggleLang}
            className="px-2.5 py-1 rounded text-xs border border-gray-600 text-gray-400 hover:text-gray-200 hover:border-gray-400 transition-colors"
          >
            {i18n.language === 'zh' ? 'EN' : '中文'}
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-6xl mx-auto px-4 py-6">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-dnd-border text-center text-xs text-gray-600 py-4 mt-auto">
        D&D 5e Character Builder &middot; SRD 5.1 + PHB Chinese
      </footer>
    </div>
  )
}
