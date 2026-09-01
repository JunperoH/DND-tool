import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'

const Home = lazy(() => import('./pages/Home'))
const Characters = lazy(() => import('./pages/Characters'))
const CharacterView = lazy(() => import('./pages/CharacterView'))
const CreateCharacter = lazy(() => import('./pages/CreateCharacter'))

export default function App() {
  return (
    <Suspense
      fallback={(
        <div className="flex min-h-48 items-center justify-center text-muted-foreground">
          加载中...
        </div>
      )}
    >
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="characters" element={<Characters />} />
          <Route path="characters/new" element={<CreateCharacter />} />
          <Route path="characters/:id/edit" element={<CreateCharacter />} />
          <Route path="characters/:id" element={<CharacterView />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
