import type { ReactNode } from 'react'
import styles from './interaction.module.css'

export default function TeamTemplate({ children }: { children: ReactNode }) {
  return <div className={styles.workspace}>{children}</div>
}
