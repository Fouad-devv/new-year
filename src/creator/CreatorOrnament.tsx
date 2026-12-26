import { useEffect, useRef, useState } from 'react'
import './creatorOrnament.css'

interface Props {
  photo: string // e.g. '/creator.webp' (square, about 480 x 480)
  name: string
  message: string
  hidden?: boolean // true during Explore and during the show
}

/** A glass Christmas ornament with the maker's photo. Tap it to see the photo larger. */
export function CreatorOrnament({ photo, name, message, hidden = false }: Props) {
  const [ready, setReady] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (hidden) dialog.current?.close() }, [hidden])

  return (
    <div className={`maker${ready && !hidden ? '' : ' maker-away'}`}>
      <button type="button" className="maker-ball" aria-label={`Made by ${name}. Show photo`} onClick={() => dialog.current?.showModal()}>
        <span className="maker-cap" aria-hidden="true" />
        <span className="maker-glass">
          <img src={photo} alt="" draggable={false} ref={(el) => { if (el?.complete && el.naturalWidth) setReady(true) }} onLoad={() => setReady(true)} onError={() => setReady(false)} />
        </span>
        <span className="maker-label" aria-hidden="true">Made by <b>{name}</b></span>
      </button>
      <dialog ref={dialog} className="maker-card" aria-label={`Made by ${name}`} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <div className="maker-inner">
          <span className="maker-frame"><img src={photo} alt={name} /></span>
          <h2>Made by {name}</h2>
          <p>{message}</p>
          <button type="button" onClick={() => dialog.current?.close()}>Back to the sky</button>
        </div>
      </dialog>
    </div>
  )
}
