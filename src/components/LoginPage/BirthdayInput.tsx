import { useRef } from 'react'
import styles from './LoginPage.module.css'

interface BirthdayInputProps {
  onChange: (dd: string, mm: string, yyyy: string) => void
  disabled?: boolean
}

export function BirthdayInput({ onChange, disabled }: BirthdayInputProps) {
  const ddRef = useRef<HTMLInputElement>(null)
  const mmRef = useRef<HTMLInputElement>(null)
  const yyyyRef = useRef<HTMLInputElement>(null)

  function getValues() {
    return {
      dd: ddRef.current?.value ?? '',
      mm: mmRef.current?.value ?? '',
      yyyy: yyyyRef.current?.value ?? '',
    }
  }

  function handleDdChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.replace(/\D/g, '').slice(0, 2)
    e.target.value = val
    const { mm, yyyy } = getValues()
    onChange(val, mm, yyyy)
    if (val.length === 2) {
      mmRef.current?.focus()
    }
  }

  function handleMmChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.replace(/\D/g, '').slice(0, 2)
    e.target.value = val
    const { dd, yyyy } = getValues()
    onChange(dd, val, yyyy)
    if (val.length === 2) {
      yyyyRef.current?.focus()
    }
  }

  function handleYyyyChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value.replace(/\D/g, '').slice(0, 4)
    e.target.value = val
    const { dd, mm } = getValues()
    onChange(dd, mm, val)
  }

  return (
    <div className={styles.birthdayRow}>
      <input
        ref={ddRef}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        aria-label="Day"
        placeholder="DD"
        disabled={disabled}
        onChange={handleDdChange}
        className={styles.birthdayField}
      />
      <span className={styles.separator}>/</span>
      <input
        ref={mmRef}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        aria-label="Month"
        placeholder="MM"
        disabled={disabled}
        onChange={handleMmChange}
        className={styles.birthdayField}
      />
      <span className={styles.separator}>/</span>
      <input
        ref={yyyyRef}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={4}
        aria-label="Year"
        placeholder="YYYY"
        disabled={disabled}
        onChange={handleYyyyChange}
        className={`${styles.birthdayField} ${styles.birthdayFieldYear}`}
      />
    </div>
  )
}
