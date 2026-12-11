import { provisionalAllocations, summarizeAgreedFinance, type AgreedBooking } from './agreedFinance'
import { inr } from './useDashboardFinance'
import styles from './DashboardGlass.module.css'

const money = (paise: number | null) => paise === null ? 'Pending verification' : inr(paise / 100)

export default function AgreedFinanceSummary({ section, bookings }: {
  section: string
  bookings: AgreedBooking[]
}) {
  const total = summarizeAgreedFinance(bookings)
  let description = ''
  let headings: string[]
  let rows: string[][]
  let totals: string[] | undefined

  switch (section) {
    case 'Client Accounts':
      headings = ['Booking', 'Customer', 'Agreed price', 'Recorded collections', 'Outstanding', 'Agreed expenses', 'Tax provision', 'Provisional profit']
      rows = bookings.map(b => [b.booking_reference, b.customer, money(b.agreed_paise), money(b.collected_paise),
        money(Math.max(0, b.agreed_paise - b.collected_paise)), money(b.expense_paise), money(b.provision_paise),
        money(b.agreed_paise - b.expense_paise - b.provision_paise)])
      totals = ['Total', '', money(total.agreed), money(total.collected), money(total.outstanding),
        money(total.expenses), money(total.provision), money(total.profit)]
      break
    case 'Collections':
      headings = ['Booking', 'Customer', 'Agreed price', 'Recorded collections', 'Outstanding']
      rows = bookings.map(b => [b.booking_reference, b.customer, money(b.agreed_paise),
        money(b.collected_paise), money(Math.max(0, b.agreed_paise - b.collected_paise))])
      totals = ['Total', '', money(total.agreed), money(total.collected), money(total.outstanding)]
      break
    case 'Payments':
      headings = ['Booking', 'Customer', 'Agreed expenses', 'Recorded supplier payments']
      rows = bookings.map(b => [b.booking_reference, b.customer, money(b.expense_paise), money(b.paid_paise)])
      totals = ['Total', '', money(total.expenses), money(total.paid)]
      description = 'The agreed expense figure is separate from the supplier payment register.'
      break
    case 'Tax Ledger':
      headings = ['Booking', 'Customer', 'Provisional tax provision', 'Recorded GST collected', 'Recorded TCS collected']
      rows = bookings.map(b => [b.booking_reference, b.customer, money(b.provision_paise),
        money(b.gst_collected_paise), money(b.tcs_collected_paise)])
      totals = ['Total', '', money(total.provision), money(total.gst), money(total.tcs)]
      description = 'Statutory liability remains pending verification.'
      break
    case 'Profit Sharing':
      headings = ['Recipient', 'Share', 'Provisional allocation']
      rows = provisionalAllocations(total.profit).map(a => [a.recipient, `${a.share}%`, money(a.amount)])
      totals = ['Total provisional profit', '', money(total.profit)]
      description = 'Provisional allocations are for reporting. Payout approval and available cash require separate reconciliation.'
      break
    default:
      return null
  }

  return <section className={styles.financeWorkspace} aria-label="Agreed booking summary">
    <h2>Agreed booking summary</h2>
    {description && <p>{description}</p>}
    <div className={styles.financeTableWrap} role="region" aria-label="Agreed booking figures" tabIndex={0}>
      <table className={styles.financeTable}>
        <thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row[0]}>{row.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody>
        <tfoot><tr>{totals.map((cell, index) => index === 0
          ? <th scope="row" key={index}>{cell}</th> : <td key={index}>{cell}</td>)}</tr></tfoot>
      </table>
    </div>
  </section>
}
