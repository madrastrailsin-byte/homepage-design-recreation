export type TripType = 'domestic' | 'international'
export type StoredBookingStatus = 'Draft' | 'Shared' | 'Confirmed' | 'Dropped' | 'Cancelled'
export type BookingStatus = StoredBookingStatus | 'Completed'

const protectedBookings = new Set([
  '1d89a284-be79-4465-b4cd-0ed0a8cf1262',
  '3622f268-efc7-4c59-9260-2e785c9c2a33',
  '085b1e8b-4d23-4909-8791-0d95fcfc6384',
])

export function isProtectedBooking(id: string) {
  return protectedBookings.has(id)
}

export function isInFollowUp(booking: { id: string; status: StoredBookingStatus }) {
  return !isProtectedBooking(booking.id) && (booking.status === 'Draft' || booking.status === 'Shared')
}

export function usesNewQuote(booking: { id: string; status: StoredBookingStatus; trip_type?: TripType | null }) {
  return isInFollowUp(booking) || (!isProtectedBooking(booking.id) && !!booking.trip_type)
}

export function bookingStatus(booking: { status: StoredBookingStatus; trip_completed_on: string | null }): BookingStatus {
  if (booking.status === 'Shared') return 'Draft'
  return booking.trip_completed_on ? 'Completed' : booking.status
}
