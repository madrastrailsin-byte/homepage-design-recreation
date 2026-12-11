export type AgreedBooking = {
  booking_reference: string
  customer: string
  agreed_paise: number
  expense_paise: number
  provision_paise: number
  collected_paise: number
  paid_paise: number
  gst_collected_paise: number | null
  tcs_collected_paise: number | null
  cash_paise: number
  upi_paise: number
  bank_paise: number
}

export function summarizeAgreedFinance(rows: AgreedBooking[]) {
  const sum = (key: Exclude<keyof AgreedBooking, 'booking_reference' | 'customer'>) =>
    rows.reduce((total, row) => total + Number(row[key] ?? 0), 0)
  const agreed = sum('agreed_paise')
  const expenses = sum('expense_paise')
  const provision = sum('provision_paise')
  return {
    agreed, expenses, provision, profit: agreed - expenses - provision,
    collected: sum('collected_paise'), paid: sum('paid_paise'),
    outstanding: rows.reduce((total, row) => total + Math.max(0, row.agreed_paise - row.collected_paise), 0),
    cash: sum('cash_paise'), upi: sum('upi_paise'), bank: sum('bank_paise'),
    gst: rows.some(row => row.gst_collected_paise === null) ? null : sum('gst_collected_paise'),
    tcs: rows.some(row => row.tcs_collected_paise === null) ? null : sum('tcs_collected_paise'),
  }
}

export function provisionalAllocations(profit: number) {
  const recipients = [
    { recipient: 'Company Corpus', share: 40 },
    { recipient: 'Gideon', share: 20 },
    { recipient: 'Sree', share: 20 },
    { recipient: 'Subi', share: 20 },
  ].map((row, index) => ({
    ...row, index, amount: Math.floor(profit * row.share / 100), remainder: profit * row.share % 100,
  }))
  const paiseRemaining = profit - recipients.reduce((sum, row) => sum + row.amount, 0)
  const remainders = [...recipients].sort((a, b) => b.remainder - a.remainder || b.index - a.index)
  for (const row of remainders.slice(0, paiseRemaining)) row.amount++
  return recipients
}
