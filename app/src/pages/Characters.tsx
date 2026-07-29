import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

interface CharacterSummary {
  id: number
  name: string
  player_name: string | null
  race_id: string | null
  class_id: string | null
  level: number
  background_id: string | null
  created_at: string
  updated_at: string
}

export default function Characters() {
  const { t } = useTranslation()
  const [characters, setCharacters] = useState<CharacterSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/characters')
      .then((res) => res.json())
      .then((data) => {
        setCharacters(data)
        setLoading(false)
      })
      .catch((err) => {
        console.error('Failed to load characters:', err)
        setLoading(false)
      })
  }, [])

  const handleDelete = async (id: number) => {
    if (!confirm('确定要删除这个角色吗？')) return
    try {
      await fetch(`/api/characters/${id}`, { method: 'DELETE' })
      setCharacters((prev) => prev.filter((c) => c.id !== id))
    } catch (err) {
      console.error('Failed to delete:', err)
    }
  }

  if (loading) {
    return <div className="text-center py-8 text-gray-400">{t('common.loading')}</div>
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-parchment-100">{t('nav.characters')}</h1>
        <Link
          to="/characters/new"
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm transition-colors"
        >
          + {t('nav.create')}
        </Link>
      </div>

      {characters.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          <p className="text-lg mb-4">{t('common.empty')}</p>
          <Link
            to="/characters/new"
            className="text-brand-400 hover:text-brand-500 underline"
          >
            {t('home.newChar')}
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {characters.map((char) => (
            <div
              key={char.id}
              className="bg-dnd-card border border-dnd-border rounded-lg p-4 hover:border-brand-600/50 transition-colors"
            >
              <Link to={`/characters/${char.id}`} className="block">
                <h3 className="text-lg font-semibold text-parchment-100 mb-1">
                  {char.name}
                </h3>
                <div className="text-sm text-gray-400 space-y-0.5">
                  <p>
                    {char.race_id || '—'} · {char.class_id || '—'} Lv.{char.level}
                  </p>
                  {char.player_name && (
                    <p className="text-gray-500">{char.player_name}</p>
                  )}
                </div>
              </Link>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => handleDelete(char.id)}
                  className="px-2 py-1 text-xs text-red-400 hover:text-red-300 border border-red-800/50 rounded hover:bg-red-900/20 transition-colors"
                >
                  {t('actions.delete')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
