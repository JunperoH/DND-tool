import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Copy,
  Download,
  FileUp,
  HeartPulse,
  Pencil,
  ScrollText,
  Search,
  Shield,
  ShieldAlert,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, RuleValidationError, type CharacterExportDocument } from '@/lib/api'
import { loadCharacterList, type CharacterSummary } from '@/lib/character-list'
import { matchesCharacterSearch } from '@/lib/character-search'
import { useToast } from '@v4/context/ToastContext'

type SortKey = 'recent' | 'level' | 'name'

function readableId(value: string | null) {
  return value?.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}

export default function CharactersV4() {
  const { t, i18n } = useTranslation()
  const { pushToast } = useToast()
  const isZh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh')
  const lang = isZh ? 'zh' : 'en'
  const navigate = useNavigate()
  const importInput = useRef<HTMLInputElement>(null)
  const importing = useRef(false)

  const [characters, setCharacters] = useState<CharacterSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('recent')
  const [classFilter, setClassFilter] = useState('all')
  const [importPending, setImportPending] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)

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
    try {
      const document = JSON.parse(await file.text()) as CharacterExportDocument
      const character = await api.importCharacter(document)
      pushToast({ title: isZh ? `已导入角色：${character.name}` : `Imported ${character.name}`, tone: 'success' })
      navigate(`/characters/${character.id}`)
    } catch (error) {
      pushToast({
        title: error instanceof RuleValidationError ? error.message : t('charactersPage.importError'),
        tone: 'danger',
      })
    } finally {
      importing.current = false
      setImportPending(false)
      if (importInput.current) importInput.current.value = ''
    }
  }

  async function handleQuickCopy(character: CharacterSummary) {
    if (busyId !== null) return
    setBusyId(character.id)
    try {
      const copy = await api.copyCharacter(character.id)
      pushToast({ title: isZh ? `已复制角色：${copy.name}` : `Copied as ${copy.name}`, tone: 'success' })
      setAttempt(a => a + 1)
    } catch {
      pushToast({ title: t('charactersPage.copyError'), tone: 'danger' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleQuickExport(character: CharacterSummary) {
    try {
      const doc = await api.exportCharacter(character.id)
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${character.name.replace(/[\\/:*?"<>|]/g, '_')}.dnd5e.json`
      a.click()
      URL.revokeObjectURL(url)
      pushToast({ title: isZh ? `已导出 ${character.name}.dnd5e.json` : `Exported ${character.name}.dnd5e.json`, tone: 'info' })
    } catch {
      pushToast({ title: t('charView.exportFailed'), tone: 'danger' })
    }
  }

  const classOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of characters) {
      if (c.classNames?.length) {
        c.classNames.forEach((entry, idx) => {
          const key = entry.id ?? (idx === 0 && c.class_id ? c.class_id : entry.en.toLowerCase())
          if (!map.has(key)) map.set(key, entry[lang])
        })
      } else if (c.class_id) {
        map.set(c.class_id, readableId(c.class_id) ?? c.class_id)
      }
    }
    return [...map.entries()]
  }, [characters, lang])

  const visible = useMemo(() => {
    const filtered = characters.filter(character => {
      const matchesQuery = matchesCharacterSearch(
        query,
        character.name,
        character.player_name,
        character.race_id,
        character.class_id,
        readableId(character.race_id),
        readableId(character.class_id),
        character.raceName?.zh,
        character.raceName?.en,
        ...(character.classNames ?? []).flatMap(n => [n.id, readableId(n.id ?? null), n.zh, n.en]),
      )
      if (!matchesQuery) return false
      if (classFilter === 'all') return true
      return character.classNames?.length
        ? character.classNames.some((entry, index) =>
          (entry.id ?? (index === 0 && character.class_id ? character.class_id : entry.en.toLowerCase())) === classFilter,
        )
        : character.class_id === classFilter
    })

    const rankByName = filtered.every(character => character.nameOrder?.[lang] != null)
    const compareNames = (a: CharacterSummary, b: CharacterSummary) => rankByName
      ? a.nameOrder![lang] - b.nameOrder![lang]
      : a.name.localeCompare(b.name, isZh ? 'zh-CN' : 'en')
    if (sortBy === 'level') return [...filtered].sort((a, b) => b.level - a.level || compareNames(a, b))
    if (sortBy === 'name') return [...filtered].sort(compareNames)
    return filtered
  }, [characters, query, classFilter, sortBy, isZh, lang])

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="v4-panel flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="flex items-center gap-2.5">
            <ScrollText className="text-brass" size={22} aria-hidden="true" />
            <h1 className="text-2xl font-bold text-foreground">{t('nav.characters')}</h1>
            {!loading && <span className="v4-pill v4-mono">{characters.length}</span>}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t('charactersPage.description')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={e => void handleImport(e.target.files?.[0])}
          />
          <button
            type="button"
            className="v4-btn"
            aria-busy={importPending}
            disabled={importPending}
            onClick={() => importInput.current?.click()}
          >
            <FileUp size={15} aria-hidden="true" />
            {t('charactersPage.importJson')}
          </button>
          <Link to="/characters/new" className="v4-btn v4-btn--primary">
            <UserRoundPlus size={15} aria-hidden="true" />
            {t('nav.create')}
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="v4-panel h-40 animate-pulse p-5" />
          ))}
        </div>
      ) : loadFailed ? (
        <div className="v4-panel space-y-3 p-6 text-center">
          <p role="alert" className="text-sm text-destructive">{t('charactersPage.loadError')}</p>
          <button
            type="button"
            className="v4-btn"
            onClick={() => { setLoading(true); setLoadFailed(false); setAttempt(a => a + 1) }}
          >
            {t('charactersPage.retry')}
          </button>
        </div>
      ) : characters.length === 0 ? (
        <section className="v4-panel flex flex-col items-center justify-center px-6 py-14 text-center">
          <span className="v4-brand-crest mb-3 !size-12"><ScrollText size={22} className="text-brass" /></span>
          <h2 className="text-xl font-bold">{t('charactersPage.emptyTitle')}</h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">{t('charactersPage.emptyDesc')}</p>
          <Link to="/characters/new" className="v4-btn v4-btn--primary mt-5">
            <UserRoundPlus size={15} />
            {t('nav.create')}
          </Link>
        </section>
      ) : (
        <>
          {/* Search + Sort + Class Filter Bar */}
          <div className="v4-panel space-y-3 p-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <label className="v4-search-box flex-1">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  placeholder={t('charactersPage.search')}
                  aria-label={t('charactersPage.search')}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
                {query && (
                  <button type="button" onClick={() => setQuery('')} aria-label={isZh ? '清除' : 'Clear'}>
                    <X size={14} />
                  </button>
                )}
              </label>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">{isZh ? '排序' : 'Sort'}</span>
                <select
                  aria-label={isZh ? '角色排序方式' : 'Sort characters'}
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as SortKey)}
                  className="min-h-9 rounded-md border border-input bg-recess px-2.5 text-xs font-semibold text-foreground"
                >
                  <option value="recent">{isZh ? '最近更新' : 'Recently updated'}</option>
                  <option value="level">{isZh ? '等级从高到低' : 'Level (high → low)'}</option>
                  <option value="name">{isZh ? '按姓名排序' : 'Name (A → Z)'}</option>
                </select>
              </div>
            </div>

            {classOptions.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={isZh ? '按职业筛选' : 'Filter by class'}>
                <button type="button" className="v4-chip" aria-pressed={classFilter === 'all'} onClick={() => setClassFilter('all')}>
                  {isZh ? '全部职业' : 'All classes'}
                  <small>{characters.length}</small>
                </button>
                {classOptions.map(([id, label]) => (
                  <button key={id} type="button" className="v4-chip" aria-pressed={classFilter === id} onClick={() => setClassFilter(id)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visible.length === 0 ? (
            <p role="status" className="v4-panel py-10 text-center text-sm text-muted-foreground">
              {t('charactersPage.noMatches')}
            </p>
          ) : (
            <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map(character => {
                const race = character.raceName?.[lang] ?? readableId(character.race_id)
                const classes = character.classNames?.map(n => n[lang]).join(' / ') || readableId(character.class_id)
                const status = character.status
                const ratio = status?.maxHp ? Math.min(1, Math.max(0, status.hp / status.maxHp)) : 1
                const hpState = ratio <= 0.25 ? 'critical' : ratio <= 0.5 ? 'bloodied' : 'healthy'

                return (
                  <li key={character.id} className="v4-roster-card">
                    <Link to={`/characters/${character.id}#tab=combat`} className="flex flex-1 flex-col gap-3 p-4">
                      <div className="flex items-start gap-3">
                        <span className="relative inline-grid size-11 shrink-0 place-items-center rounded-lg border border-frame bg-recess text-brass">
                          <Shield size={26} strokeWidth={1.3} aria-hidden="true" />
                          <span className="v4-mono absolute text-xs font-bold">{character.level}</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="truncate text-lg font-bold text-foreground">{character.name}</h2>
                          <p className="truncate text-xs text-muted-foreground">
                            {[race, classes].filter(Boolean).join(' · ') || `${t('character.level')} ${character.level}`}
                          </p>
                          {character.player_name && (
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">
                              {t('charView.player')}: {character.player_name}
                            </p>
                          )}
                        </div>
                        <ArrowRight size={16} className="mt-1 shrink-0 text-brass" aria-hidden="true" />
                      </div>

                      {status && (
                        <div className="mt-auto space-y-1.5 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5">
                              <HeartPulse size={13} className={hpState === 'critical' ? 'text-destructive' : 'text-success'} />
                              <strong className="v4-mono text-foreground">{status.hp} / {status.maxHp ?? '—'}</strong>
                              {status.tempHp > 0 && <span className="v4-mono text-arcane">+{status.tempHp}</span>}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {status.life !== 'alive' && (
                                <span className="v4-pill v4-pill--danger !py-0">{t(`charView.life.${status.life}`)}</span>
                              )}
                              {status.concentrationDc !== null && (
                                <span className="v4-pill v4-pill--amber !py-0">
                                  <ShieldAlert size={11} /> DC {status.concentrationDc}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="v4-hp-track">
                            <div className="v4-hp-fill" data-state={hpState} style={{ width: `${Math.round(ratio * 100)}%` }} />
                          </div>
                        </div>
                      )}
                    </Link>

                    {/* Quick Action Bar */}
                    <div className="flex items-center justify-between gap-1 border-t border-border bg-recess/65 px-3 py-2">
                      <Link to={`/characters/${character.id}#tab=combat`} className="v4-btn v4-btn--primary v4-btn--sm">
                        {isZh ? '进入控制台' : 'Open'}
                      </Link>
                      <div className="flex items-center gap-1">
                        <Link
                          to={`/characters/${character.id}/edit?step=class`}
                          className="v4-btn v4-btn--ghost v4-btn--sm !px-2"
                          title={t('charactersPage.edit')}
                          aria-label={`${t('charactersPage.edit')} ${character.name}`}
                        >
                          <Pencil size={13} />
                        </Link>
                        <button
                          type="button"
                          disabled={busyId === character.id}
                          onClick={() => void handleQuickCopy(character)}
                          className="v4-btn v4-btn--ghost v4-btn--sm !px-2"
                          title={t('charactersPage.copy')}
                          aria-label={`${t('charactersPage.copy')} ${character.name}`}
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickExport(character)}
                          className="v4-btn v4-btn--ghost v4-btn--sm !px-2"
                          title={t('actions.export')}
                          aria-label={`${t('actions.export')} ${character.name}`}
                        >
                          <Download size={13} />
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
