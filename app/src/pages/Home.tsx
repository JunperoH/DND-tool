import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export default function Home() {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col items-center justify-center py-16 gap-8">
      {/* Hero */}
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-parchment-100">
          {t('home.welcome')}
        </h1>
        <p className="text-gray-400 text-lg max-w-xl mx-auto">
          {t('home.desc')}
        </p>
      </div>

      {/* Quick actions */}
      <div className="flex gap-4">
        <Link
          to="/characters/new"
          className="px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium transition-colors shadow-lg"
        >
          {t('home.newChar')}
        </Link>
        <Link
          to="/characters"
          className="px-6 py-3 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg font-medium transition-colors"
        >
          {t('home.viewChars')}
        </Link>
      </div>

      {/* Stats / info cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl mt-8">
        <StatCard label="种族 Races" value="9" />
        <StatCard label="职业 Classes" value="12" />
        <StatCard label="法术 Spells" value="319" />
      </div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-dnd-card border border-dnd-border rounded-lg p-4 text-center">
      <div className="text-3xl font-bold text-brand-400">{value}</div>
      <div className="text-sm text-gray-400 mt-1">{label}</div>
    </div>
  )
}
