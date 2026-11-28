import { lazy } from 'react'
import { BookOpen } from 'lucide-react'
import { createBrowserRouter, createRoutesFromElements, Link, Route, RouterProvider } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import LayoutV4 from '@v4/components/LayoutV4'

const HomeV4 = lazy(() => import('@v4/pages/HomeV4'))
const CharactersV4 = lazy(() => import('@v4/pages/CharactersV4'))
const CharacterSheetV4 = lazy(() => import('@v4/pages/CharacterSheetV4'))
const CreateCharacterV4 = lazy(() => import('@v4/pages/CreateCharacterV4'))

function NotFoundV4() {
  const { t } = useTranslation()
  return (
    <section className="v4-panel mx-auto flex min-h-72 max-w-xl flex-col items-center justify-center px-6 py-10 text-center">
      <span className="v4-brand-crest mb-3 !size-12"><BookOpen size={20} className="text-brass" /></span>
      <h1 className="text-2xl font-bold">{t('notFound.title')}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t('notFound.description')}</p>
      <Link to="/" className="v4-btn v4-btn--primary mt-5">{t('nav.home')}</Link>
    </section>
  )
}

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route path="/" element={<LayoutV4 />}>
      <Route index element={<HomeV4 />} />
      <Route path="characters" element={<CharactersV4 />} />
      <Route path="characters/new" element={<CreateCharacterV4 key="create" />} />
      <Route path="characters/:id/edit" element={<CreateCharacterV4 key="edit" />} />
      <Route path="characters/:id" element={<CharacterSheetV4 />} />
      <Route path="*" element={<NotFoundV4 />} />
    </Route>,
  ),
)

export default function AppV4() {
  return <RouterProvider router={router} />
}
