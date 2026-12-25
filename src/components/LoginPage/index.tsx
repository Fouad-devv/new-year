import { useEffect, useRef, useState } from 'react'
import { lookupGuest } from '../../crypto/lookup'
import { isValidDate } from '../../utils/dates'
import { COPY } from '../../config'
import type { DecryptedGuest } from '../../types'
import { BirthdayInput } from './BirthdayInput'
import { StarGlow } from './StarGlow'
import { Snow } from './Snow'
import styles from './LoginPage.module.css'

interface LoginPageProps {
  onGuestFound: (guest: DecryptedGuest, audioCtx: AudioContext, starNDC: { x: number; y: number }) => void
  state: 'idle' | 'looking' | 'error'
}

export function LoginPage({ onGuestFound, state }: LoginPageProps) {
  const [name, setName] = useState('')
  const [localState, setLocalState] = useState<'idle' | 'looking' | 'error'>('idle')
  const [flickering, setFlickering] = useState(false)

  const ddRef = useRef('')
  const mmRef = useRef('')
  const yyyyRef = useRef('')
  const audioCtxRef = useRef<AudioContext | null>(null)
  const starRef = useRef<HTMLDivElement>(null)

  // Use prop state to drive flicker when parent signals error
  const effectiveState = localState !== 'idle' ? localState : state

  // Trigger flicker whenever effectiveState transitions to 'error'
  const prevEffectiveRef = useRef(effectiveState)
  useEffect(() => {
    if (effectiveState === 'error' && prevEffectiveRef.current !== 'error') {
      setFlickering(true)
    }
    prevEffectiveRef.current = effectiveState
  }, [effectiveState])

  const isLooking = effectiveState === 'looking'
  const isError = effectiveState === 'error'

  function handleBirthdayChange(dd: string, mm: string, yyyy: string) {
    ddRef.current = dd
    mmRef.current = mm
    yyyyRef.current = yyyy
  }

  function handleSubmit() {
    if (isLooking) return

    // 1. Create/resume AudioContext SYNCHRONOUSLY — before any await
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext()
    }
    // Always resume — a new context can start suspended on Safari
    void audioCtxRef.current.resume()

    // 2. Parse birthday fields
    const dd = parseInt(ddRef.current, 10)
    const mm = parseInt(mmRef.current, 10)
    const yyyy = parseInt(yyyyRef.current, 10)

    // 3. Validate date
    if (!isValidDate(dd, mm, yyyy)) {
      setLocalState('error')
      return
    }

    // 4. Format birthday as YYYY-MM-DD
    const birthday = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`

    // 5. Set looking state and do async lookup
    setLocalState('looking')
    lookupGuest(name, birthday).then(guest => {
      if (guest) {
        const rect = starRef.current?.getBoundingClientRect()
        const starNDC = rect ? {
          x: (rect.left + rect.width / 2) / window.innerWidth * 2 - 1,
          y: -((rect.top + rect.height / 2) / window.innerHeight * 2 - 1),
        } : { x: 0, y: 0 }
        onGuestFound(guest, audioCtxRef.current!, starNDC)
      } else {
        setLocalState('error')
      }
    }).catch((err: unknown) => {
      console.error(err)
      setLocalState('error')
    })
  }

  return (
    <div className={styles.root}>
      <a href="#main-form" className={styles.skipLink}>Skip to form</a>
      <Snow />
      <div className={styles.formWrapper}>
        <StarGlow
          ref={starRef}
          flicker={flickering}
          onFlickerDone={() => setFlickering(false)}
        />
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
        <div
          id="main-form"
          className={styles.form}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit() }}
        >
          <h1 className={styles.title}>{COPY.loginTitle}</h1>
          <p className={styles.subtitle}>{COPY.loginSubtitle}</p>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="login-name">
              Name
            </label>
            <input
              id="login-name"
              type="text"
              className={styles.nameInput}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              autoComplete="given-name"
              disabled={isLooking}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label}>
              Birthday
            </label>
            <BirthdayInput onChange={handleBirthdayChange} disabled={isLooking} />
          </div>

          <button
            type="button"
            className={styles.submitBtn}
            onClick={handleSubmit}
            disabled={isLooking}
          >
            {COPY.loginButton}
          </button>

          {isLooking && (
            <p className={styles.lookingText}>{COPY.loginLooking}</p>
          )}

          {isError && !isLooking && (
            <span role="alert" className={styles.errorText}>
              {COPY.loginError}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
