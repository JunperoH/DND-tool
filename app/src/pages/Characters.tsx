import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileUp, ScrollText, Search, Shield, UserRoundPlus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CharacterListStatus } from '@/components/CharacterListStatus'
import { api, RuleValidationError, type CharacterExportDocument } from '@/lib/api'
import { loadCharacterList, type CharacterSummary } from '@/lib/character-list'
import { matchesCharacterSearch } from '@/lib/character-search'

function readableId(value: string | null) {
  return value?.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}

export default function Characters() {
  const { t, i18n } = useTranslation()
  const language = i18n.language.startsWith('zh') ? 'zh' : 'en'
  const navigate = useNavigate()
  const importInput = useRef<HTMLInputElement>(null)
  const importing = useRef(false)
  const [characters, setCharacters] = useState<CharacterSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [importPending, setImportPending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    loadCharacterList(controller.signal)
      .then(data => { if (!controller.signal.aborted) setCharacters(data) })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [attempt])

  async function handleImport(file: File | undefined) {
    if (!file || importing.current) return
    importing.current = true
    setImportPending(true)
    setError(null)
    try {
      const document = JSON.parse(await file.text()) as CharacterExportDocument
      const character = await api.importCharacter(document)
      navigate(`/characters/${character.id}`)
    } catch (error) {
      setError(error instanceof RuleValidationError ? error.message : 'charactersPage.importError')
    } finally {
      importing.current = false
      setImportPending(false)
      if (importInput.current) importInput.current.value = ''
    }
  }

  const visible = characters.filter(character => matchesCharacterSearch(query, character.name, character.player_name,
    character.race_id, character.class_id, readableId(character.race_id), readableId(character.class_id),
    character.raceName?.zh, character.raceName?.en, ...(character.classNames ?? []).flatMap(name => [name.zh, name.en])))

  return (
    <div className="tabletop-library mx-auto max-w-5xl space-y-5">
      <header className="tabletop-heading flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-3 text-3xl font-bold"><ScrollText className="text-brass" size={23} aria-hidden="true" />{t('nav.characters')}</h1>
        <div className="flex flex-wrap gap-2">
          <input ref={importInput} type="file" accept=".json,application/json" hidden onChange={event => void handleImport(event.target.files?.[0])} />
          <button type="button" className="forge-button px-4" aria-busy={importPending} disabled={importPending} onClick={() => importInput.current?.click()}>
            <FileUp size={16} aria-hidden="true" />
            {t('charactersPage.importJson')}
          </button>
          <Link to="/characters/new" className="forge-button forge-button--primary px-4">
            <UserRoundPlus size={16} aria-hidden="true" />
            {t('nav.create')}
          </Link>
        </div>
      </header>

      {error && <p role="alert" className="border border-danger-edge bg-danger-surface p-3 text-sm text-destructive">
        {error.startsWith('charactersPage.') ? t(error) : error}
      </p>}

      {loading ? (
        <p role="status" className="material-panel p-5 text-muted-foreground">{t('common.loading')}</p>
      ) : loadFailed ? (
        <div className="material-panel space-y-3 p-5">
          <p role="alert" className="text-destructive">{t('charactersPage.loadError')}</p>
          <button type="button" className="forge-button px-4" onClick={() => { setLoading(true); setLoadFailed(false); setAttempt(attempt + 1) }}>{t('charactersPage.retry')}</button>
        </div>
      ) : characters.length === 0 ? (
        <section className="material-panel flex flex-col items-center justify-center px-6 py-12 text-center">
          <span className="sigil" aria-hidden="true"><ScrollText size={21} /></span>
          <h2 className="mt-3 text-xl font-bold">{t('charactersPage.emptyTitle')}</h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">{t('charactersPage.emptyDesc')}</p>
        </section>
      ) : (
        <>
          <label className="tabletop-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" placeholder={t('charactersPage.search')} aria-label={t('charactersPage.search')}
              value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          {visible.length === 0 && <p role="status" className="py-5 text-center text-muted-foreground">{t('charactersPage.noMatches')}</p>}
          <ul className="grid gap-3 sm:grid-cols-2">
            {visible.map(character => {
              const race = character.raceName?.[language] ?? readableId(character.race_id);
              const classes = character.classNames?.map(name => name[language]).join(' / ') || readableId(character.class_id);
              const detail = [race, classes, character.player_name].filter(Boolean).join(' · ');
              return <li key={character.id} className="min-w-0">
                <Link to={`/characters/${character.id}`} className="tabletop-character-link">
                  <span className="sigil relative" aria-hidden="true">
                    <Shield size={27} strokeWidth={1.1} />
                    <span className="absolute text-xs font-semibold tabular-nums">{character.level}</span>
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h2 className="break-words text-lg font-bold">{character.name}</h2>
                    <p className="text-sm text-muted-foreground">{detail || t('character.level') + ' ' + character.level}</p>
                    <CharacterListStatus status={character.status} />
                  </div>
                  <ArrowRight size={17} className="shrink-0 text-brass" aria-hidden="true" />
                </Link>
              </li>
            })}
          </ul>
        </>
      )}
    </div>
  )
}
