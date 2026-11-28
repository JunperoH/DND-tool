import { useEffect, useState } from 'react'
import { ArrowRight, Compass, ScrollText, UserRoundPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CharacterListStatus } from '@/components/CharacterListStatus'
import { lastOpenedCharacter, loadCharacterList, type CharacterSummary } from '@/lib/character-list'

export default function Home() {
  const { t } = useTranslation()
  const [recent, setRecent] = useState<CharacterSummary | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void loadCharacterList(controller.signal).then(characters => {
      if (controller.signal.aborted) return
      const lastId = lastOpenedCharacter()
      setRecent(characters.find(character => character.id === lastId) ?? characters[0] ?? null)
    }).catch(() => { /* The main entry links remain available. */ })
    return () => controller.abort()
  }, [])

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {recent && <Link to={`/characters/${recent.id}`} className="tabletop-character-link">
        <span className="sigil" aria-hidden="true"><ScrollText size={17} /></span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium text-brass">{t('home.resume')}</p>
          <p className="break-words text-lg font-bold">{recent.name} <small className="ml-1 text-xs text-muted-foreground">{t('character.level')} {recent.level}</small></p>
          <CharacterListStatus status={recent.status} />
        </div>
        <ArrowRight size={18} className="shrink-0 text-brass" aria-hidden="true" />
      </Link>}

      <section className="home-hero tabletop-home engraved-frame">
        <div className="home-hero-copy">
          <p className="eyebrow mb-3"><Compass size={17} aria-hidden="true" />D&D 5e</p>
          <h1>{t('home.tabletopTitle')}</h1>
          <p className="mt-3 max-w-md text-muted-foreground">{t('home.tabletopDescription')}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to="/characters" className="forge-button forge-button--primary px-4">
              <ScrollText size={17} aria-hidden="true" />{t('home.viewChars')}
            </Link>
            <Link to="/characters/new" className="forge-button px-4">
              <UserRoundPlus size={17} aria-hidden="true" />{t('nav.create')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
