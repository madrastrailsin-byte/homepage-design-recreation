import styles from './PricingWorkspace.module.css'

export function Check({ name, label, checked, onChange }: {
  name?: string; label?: string; checked: boolean; onChange: (checked: boolean) => void
}) {
  const box = <input className={styles.check} type="checkbox" aria-label={name} checked={checked}
    onChange={event => onChange(event.target.checked)} />
  return label ? <label className={styles.checkLabel}>{box}{label}</label> : box
}

export function Field({ label, name, value, onChange, numeric = false, placeholder }: {
  label?: string; name?: string; value: string; onChange: (value: string) => void; numeric?: boolean; placeholder?: string
}) {
  const input = <input className={styles.control} aria-label={name} inputMode={numeric ? 'decimal' : undefined}
    value={value} placeholder={placeholder}
    onChange={event => {
      const next = event.target.value
      if (!numeric || /^\d*(?:\.\d{0,2})?$/.test(next)) onChange(next)
    }}
    onBlur={event => {
      const next = event.target.value
      if (numeric && next.endsWith('.')) onChange(next.slice(0, -1))
      else if (numeric && next.startsWith('.')) onChange(`0${next}`)
    }} />
  return label ? <label className={styles.field}>{label}{input}</label> : input
}
