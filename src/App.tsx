import { lazy, Suspense, useState } from 'react'
import { LoginPage } from './components/LoginPage'
import type { DecryptedGuest } from './types'

const ShowPage = lazy(() => import('./components/ShowPage'))

function App() {
  const [appState, setAppState] = useState<'login' | 'show'>('login')
  const [guest, setGuest] = useState<DecryptedGuest | null>(null)
  const [audioCtx, setAudioCtx] = useState<AudioContext | null>(null)
  const [loginStarNDC, setLoginStarNDC] = useState<{ x: number; y: number }>({ x: 0, y: 0 })

  function handleGuestFound(g: DecryptedGuest, ctx: AudioContext, starNDC: { x: number; y: number }) {
    setLoginStarNDC(starNDC)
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
        <ShowPage guest={guest} audioCtx={audioCtx} onDone={handleShowDone} loginStarNDC={loginStarNDC} />
      </Suspense>
    )
  }

  return <LoginPage onGuestFound={handleGuestFound} state="idle" />
}

export default App
