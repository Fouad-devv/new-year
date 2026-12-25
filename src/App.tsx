import { lazy, Suspense, useState } from 'react'
import { LoginPage } from './components/LoginPage'
import type { DecryptedGuest } from './types'

const ShowPage = lazy(() => import('./components/ShowPage'))

function App() {
  const [appState, setAppState] = useState<'login' | 'show'>('login')
  const [guest, setGuest] = useState<DecryptedGuest | null>(null)
  const [audioCtx, setAudioCtx] = useState<AudioContext | null>(null)

  function handleGuestFound(g: DecryptedGuest, ctx: AudioContext) {
    setGuest(g)
    setAudioCtx(ctx)
    setAppState('show')
  }

  function handleShowDone() {
    setAppState('login')
    setGuest(null)
    // keep audioCtx alive for reuse
  }

  if (appState === 'show' && guest && audioCtx) {
    return (
      <Suspense fallback={null}>
        <ShowPage guest={guest} audioCtx={audioCtx} onDone={handleShowDone} />
      </Suspense>
    )
  }

  return <LoginPage onGuestFound={handleGuestFound} state="idle" />
}

export default App
