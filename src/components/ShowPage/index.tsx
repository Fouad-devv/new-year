import { useEffect, useRef, useState } from 'react'
import { SCENES } from '../../config'
import type { DecryptedGuest, SceneName } from '../../types'
import { LiveRegion } from './LiveRegion'
import { ShowControls } from './ShowControls'
import StarField from '../../three/StarField'
import type { StarFieldHandle } from '../../three/StarField'

function getSceneForElapsed(elapsed: number): SceneName {
  if (elapsed < SCENES.YOUR_DAYS.start) return 'LIGHTS_OUT'
  if (elapsed < SCENES.YOUR_NAME.start) return 'YOUR_DAYS'
  if (elapsed < SCENES.MIDNIGHT.start) return 'YOUR_NAME'
  if (elapsed < SCENES.MESSAGE.start) return 'MIDNIGHT'
  if (elapsed < SCENES.SNOW.start) return 'MESSAGE'
  return 'SNOW'
}

export default function ShowPage({
  guest: _guest,
  audioCtx,
  onDone,
}: {
  guest: DecryptedGuest
  audioCtx: AudioContext
  onDone: () => void
}) {
  const [currentScene, setCurrentScene] = useState<SceneName>('LIGHTS_OUT')
  const [muted, setMuted] = useState(false)
  const [skipping, setSkipping] = useState(false)
  const [liveText, setLiveText] = useState('')

  const rafRef = useRef<number>(0)
  const startOffsetRef = useRef<number>(audioCtx.currentTime)
  const enteredScenesRef = useRef<Set<SceneName>>(new Set())
  const contentRef = useRef<HTMLDivElement>(null)
  const starFieldRef = useRef<StarFieldHandle>(null)

  // Suppress unused warning — refs are intentionally available for child tasks
  void contentRef
  void starFieldRef

  function startLoop() {
    function tick() {
      const elapsed = audioCtx.currentTime - startOffsetRef.current

      const scene = getSceneForElapsed(elapsed)
      setCurrentScene(scene)

      if (!enteredScenesRef.current.has(scene)) {
        enteredScenesRef.current.add(scene)
        // Scene-entry stubs — Tasks 9–10 will add effects via useEffect on currentScene
      }

      if (elapsed >= SCENES.SNOW.end) {
        onDone()
        return
      }

      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  // Mount: start the rAF timeline
  useEffect(() => {
    startOffsetRef.current = audioCtx.currentTime
    startLoop()
    return () => {
      cancelAnimationFrame(rafRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Visibility change: pause/resume
  useEffect(() => {
    function handleVisibility() {
      if (document.hidden) {
        audioCtx.suspend()
        cancelAnimationFrame(rafRef.current)
      } else {
        audioCtx.resume()
        startLoop()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCtx])

  // Scene-entry stubs — Tasks 9–10 extend these with useEffect on currentScene
  useEffect(() => {
    if (currentScene === 'LIGHTS_OUT') {
      setLiveText('The show begins.')
    }
  }, [currentScene])

  useEffect(() => {
    if (currentScene === 'YOUR_DAYS') {
      setLiveText('Your days.')
    }
  }, [currentScene])

  useEffect(() => {
    if (currentScene === 'YOUR_NAME') {
      setLiveText('Your name.')
    }
  }, [currentScene])

  useEffect(() => {
    if (currentScene === 'MIDNIGHT') {
      setLiveText('Midnight.')
    }
  }, [currentScene])

  useEffect(() => {
    if (currentScene === 'MESSAGE') {
      setLiveText('A message for you.')
    }
  }, [currentScene])

  useEffect(() => {
    if (currentScene === 'SNOW') {
      setLiveText('Happy New Year!')
    }
  }, [currentScene])

  function handleSkip() {
    setSkipping(true)
    audioCtx.suspend()
    cancelAnimationFrame(rafRef.current)
    setTimeout(() => onDone(), 500)
  }

  function handleMute() {
    setMuted(m => !m)
    // Actual audio mute will be wired in Task 11 via AudioEngine
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        opacity: skipping ? 0 : 1,
        transition: 'opacity 0.5s',
      }}
    >
      {/* Star field — Task 8 */}
      <StarField ref={starFieldRef} />
      {/* Scene content area — Tasks 8+ fill this */}
      <div
        ref={contentRef}
        style={{ position: 'relative', width: '100%', height: '100dvh' }}
      />
      <ShowControls muted={muted} onMute={handleMute} onSkip={handleSkip} />
      <LiveRegion text={liveText} />
    </div>
  )
}
