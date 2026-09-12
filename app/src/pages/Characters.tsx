import { useEffect, useRef, useState } from 'react'
import { Copy, FileUp, PencilLine, ScrollText, Shield, Trash2, UserRoundPlus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, RuleValidationError, type CharacterExportDocument } from '@/lib/api'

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

function formatId(value: string | null): string {
  if (!value) return '—'
  return value.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export default function Characters() {
  const { t, i18n } = useTranslation()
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
        setError('charactersPage.loadError')
        setLoading(false)
      })
  }, [t])

  const handleDelete = async (id: number) => {
    if (!confirm(t('charactersPage.deleteConfirm'))) return
    try {
      await fetch(`/api/characters/${id}`, { method: 'DELETE' })
      setCharacters((prev) => prev.filter((c) => c.id !== id))
    } catch (err) {
      console.error('Failed to delete:', err)
      setError('charactersPage.deleteError')
    }
  }

  const handleCopy = async (id: number) => {
    setError(null)
    try {
      const copy = await api.copyCharacter(id)
      navigate(`/characters/${copy.id}`)
    } catch (error) {
      setError(error instanceof RuleValidationError ? error.message : 'charactersPage.copyError')
    }
  }

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const document = JSON.parse(await file.text()) as CharacterExportDocument
      const character = await api.importCharacter(document)
      navigate(`/characters/${character.id}`)
    } catch (error) {
      setError(error instanceof RuleValidationError ? error.message : 'charactersPage.importError')
    } finally {
      if (importInput.current) importInput.current.value = ''
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="relative overflow-hidden border border-black bg-[#1b1b1a] px-5 py-7 text-white shadow-[0_14px_34px_rgba(30,25,21,0.13)] sm:px-8 sm:py-9">
        <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#d4bb90]">{t('charactersPage.eyebrow')}</p>
          <h1 className="text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{t('nav.characters')}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/62 sm:text-base">
            {t('charactersPage.description')}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => handleImport(event.target.files?.[0])}
          />
          <button
            type="button"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border border-white/35 bg-white/5 px-4 text-sm font-semibold text-white transition-[background-color,border-color,transform] duration-150 ease-out hover:-translate-y-0.5 hover:border-white/65 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black active:scale-[0.98]"
            onClick={() => importInput.current?.click()}
          >
            <FileUp className="size-4" strokeWidth={1.8} />
            {t('charactersPage.importJson')}
          </button>
          <Link
            to="/characters/new"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[3px_3px_0_rgba(0,0,0,0.32)] transition-[background-color,transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:bg-brand-700 hover:shadow-[4px_4px_0_rgba(0,0,0,0.4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black active:scale-[0.98]"
          >
            <UserRoundPlus className="size-4" strokeWidth={1.8} />
            {t('nav.create')}
          </Link>
        </div>
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-sm border border-destructive/35 bg-destructive/5 p-3 text-sm text-destructive">
          {error.startsWith('charactersPage.') ? t(error) : error}
        </p>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label={t('common.loading')}>
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-44 animate-pulse rounded-sm border border-border bg-card" />
          ))}
        </div>
      ) : characters.length === 0 ? (
        <section className="relative flex min-h-80 flex-col items-center justify-center overflow-hidden border border-dashed border-border bg-card px-6 py-12 text-center">
          <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
          <span className="flex size-12 items-center justify-center border border-[#b49259]/35 bg-[#eee5d5] text-[#6b5130]">
            <ScrollText className="size-6" strokeWidth={1.7} />
          </span>
          <h2 className="mt-5 text-xl font-semibold">{t('charactersPage.emptyTitle')}</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            {t('charactersPage.emptyDesc')}
          </p>
          <Link
            to="/characters/new"
            className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[3px_3px_0_rgba(33,27,24,0.2)] transition-[background-color,transform] duration-150 ease-out hover:-translate-y-0.5 hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98]"
          >
            <UserRoundPlus className="size-4" />
            {t('home.newChar')}
          </Link>
        </section>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {characters.map((char) => (
            <li key={char.id}>
              <article className="group relative flex h-full flex-col overflow-hidden border border-border bg-card transition-[border-color,box-shadow,transform] duration-150 ease-out hover:-translate-y-0.5 hover:border-foreground/30 hover:shadow-[0_14px_30px_rgba(40,31,24,0.09)]">
                <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
                <Link
                  to={`/characters/${char.id}`}
                  className="min-w-0 flex-1 p-5 pt-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="flex items-start gap-4">
                    <span className="relative flex size-14 shrink-0 items-center justify-center border border-[#b49259]/45 bg-[#eee5d5] text-[#6b5130]">
                      <Shield className="size-8" strokeWidth={1.35} />
                      <span className="absolute text-xs font-bold tabular-nums">{char.level}</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">{t('character.level')} {char.level}</p>
                      <h2 className="mt-1 truncate text-xl font-semibold tracking-[-0.02em] group-hover:text-primary">{char.name}</h2>
                      <p className="mt-2 text-sm text-foreground/78">
                        {formatId(char.race_id)} · {formatId(char.class_id)} · Lv.{char.level}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {char.player_name
                          ? `${t('character.playerName')}: ${char.player_name}`
                          : t('charactersPage.noPlayer')}
                        {' · '}
                        {t('charactersPage.updated')} {new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(char.updated_at))}
                      </p>
                    </div>
                  </div>
                </Link>

                <div className="flex flex-wrap gap-2 border-t border-border bg-muted/30 p-3 sm:justify-end">
                  <Link
                    to={`/characters/${char.id}/edit`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-border bg-card px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"
                  >
                    <PencilLine className="size-4" strokeWidth={1.8} />
                    {t('charactersPage.edit')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleCopy(char.id)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-border bg-card px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"
                  >
                    <Copy className="size-4" strokeWidth={1.8} />
                    {t('charactersPage.copy')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(char.id)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-sm border border-destructive/30 bg-card px-3 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2 active:bg-destructive/15"
                    aria-label={`${t('actions.delete')} ${char.name}`}
                  >
                    <Trash2 className="size-4" strokeWidth={1.8} />
                    <span className="sm:hidden lg:inline">{t('actions.delete')}</span>
                  </button>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
