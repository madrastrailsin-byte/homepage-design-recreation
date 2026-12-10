const missingSchema = 'Finance workspace is unavailable. The required database functions and tables have not been configured.'

export function financeReadError(error?: { code?: string } | null) {
  if (error?.code === 'PGRST202' || error?.code === 'PGRST205' || error?.code === '42P01' || error?.code === '42883')
    return missingSchema
  if (error?.code === '42501') return 'Administrator access is required to load financial records.'
  return 'Unable to load financial records. Refresh the page to retry.'
}
