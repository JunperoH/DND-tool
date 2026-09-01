import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, type CharacterExportDocument } from '@/lib/api'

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
  const navigate = useNavigate()
  const importInput = useRef<HTMLInputElement>(null)
  const [characters, setCharacters] = useState<CharacterSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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

  const handleCopy = async (id: number) => {
    setError(null)
    try {
      const copy = await api.copyCharacter(id)
      navigate(`/characters/${copy.id}`)
    } catch {
      setError('复制角色失败')
    }
  }

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const document = JSON.parse(await file.text()) as CharacterExportDocument
      const character = await api.importCharacter(document)
      navigate(`/characters/${character.id}`)
    } catch {
      setError('导入失败：请选择由本应用导出的有效角色 JSON 文件')
    } finally {
      if (importInput.current) importInput.current.value = ''
    }
  }

  if (loading) {
    return <div className="text-center py-8 text-gray-400">{t('common.loading')}</div>
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-parchment-100">{t('nav.characters')}</h1>
        <div className="flex gap-2">
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => handleImport(event.target.files?.[0])}
          />
          <button
            className="rounded-lg border border-dnd-border px-4 py-2 text-sm transition-colors hover:bg-muted"
            onClick={() => importInput.current?.click()}
          >
            导入 JSON
          </button>
          <Link
            to="/characters/new"
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm transition-colors"
          >
            + {t('nav.create')}
          </Link>
        </div>
      </div>

      {error && <p className="mb-4 rounded border border-red-800/50 p-3 text-sm text-red-400">{error}</p>}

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
                <Link
                  to={`/characters/${char.id}/edit`}
                  className="rounded border border-dnd-border px-2 py-1 text-xs hover:bg-muted"
                >
                  编辑 / 升级
                </Link>
                <button
                  onClick={() => handleCopy(char.id)}
                  className="rounded border border-dnd-border px-2 py-1 text-xs hover:bg-muted"
                >
                  复制
                </button>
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
