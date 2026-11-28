import { lazy } from 'react'
import { BookOpen } from 'lucide-react'
import { createBrowserRouter, createRoutesFromElements, Link, Route, RouterProvider } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Layout from './components/Layout'

const Home = lazy(() => import('./pages/Home'))
const Characters = lazy(() => import('./pages/Characters'))
const CharacterView = lazy(() => import('./pages/CharacterView'))
const CreateCharacter = lazy(() => import('./pages/CreateCharacter'))

function NotFound() {
  const { t } = useTranslation()

  return (
    <section className="material-panel engraved-frame flex min-h-72 flex-col items-center justify-center px-6 py-10 text-center">
      <span className="sigil" aria-hidden="true"><BookOpen size={19} /></span>
      <h1 className="mt-4 text-3xl font-bold">{t('notFound.title')}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t('notFound.description')}</p>
      <Link to="/" className="forge-button mt-5 px-4">{t('nav.home')}</Link>
    </section>
  )
}

const router = createBrowserRouter(createRoutesFromElements(
  <Route path="/" element={<Layout />}>
    <Route index element={<Home />} />
    <Route path="characters" element={<Characters />} />
    <Route path="characters/new" element={<CreateCharacter key="create" />} />
    <Route path="characters/:id/edit" element={<CreateCharacter key="edit" />} />
    <Route path="characters/:id" element={<CharacterView />} />
    <Route path="*" element={<NotFound />} />
  </Route>,
))

export default function App() {
  return <RouterProvider router={router} />
}
