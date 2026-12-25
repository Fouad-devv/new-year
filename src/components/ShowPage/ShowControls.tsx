interface ShowControlsProps {
  muted: boolean
  onMute: () => void
  onSkip: () => void
}

const buttonStyle: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  opacity: 0.6,
  background: 'transparent',
  border: '1px solid rgba(255,255,255,0.3)',
  color: '#fff',
  borderRadius: 8,
  fontSize: 14,
  padding: '0 16px',
  cursor: 'pointer',
}

export function ShowControls({ muted, onMute, onSkip }: ShowControlsProps) {
  return (
    <div
      style={{
        position: 'fixed',
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
        right: 16,
        display: 'flex',
        gap: 8,
        zIndex: 100,
      }}
    >
      <button
        aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        onClick={onMute}
        style={buttonStyle}
        onMouseEnter={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '1')}
        onMouseLeave={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '0.6')}
        onFocus={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '1')}
        onBlur={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '0.6')}
      >
        {muted ? 'Unmute' : 'Mute'}
      </button>
      <button
        aria-label="Skip to end"
        onClick={onSkip}
        style={buttonStyle}
        onMouseEnter={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '1')}
        onMouseLeave={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '0.6')}
        onFocus={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '1')}
        onBlur={e => ((e.currentTarget as HTMLButtonElement).style.opacity = '0.6')}
      >
        Skip
      </button>
    </div>
  )
}
