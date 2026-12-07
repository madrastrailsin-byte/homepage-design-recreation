import HotelPhotoUpload from './HotelPhotoUpload'
import styles from './PackageOptionsLayout.module.css'

export type Hotel = {
  roomCategory?: string
  imageUrl?: string
  id: string
  city: string
  name: string
  stars: string
  nights: number
}

export function HotelCard({ hotel, rowNumber, quoteId, onChange, onPhotoChange, onRemove }: {
  hotel: Hotel
  rowNumber: number
  quoteId: string
  onChange: (patch: Partial<Hotel>) => void
  onPhotoChange: (url: string) => Promise<void>
  onRemove: () => void
}) {
  return (
    <article className={styles.hotelCard}>
      <HotelPhotoUpload quoteId={quoteId} imageUrl={hotel.imageUrl || ''} onChange={onPhotoChange} />
      <div className={styles.hotelDetails}>
        <input className={styles.hotelName} aria-label={`Hotel name ${rowNumber}`} placeholder="Hotel name"
          value={hotel.name} onChange={event => onChange({ name: event.target.value })} />
        <div className={styles.hotelMetadata}>
          <input aria-label={`City / Country ${rowNumber}`} placeholder="City / Country"
            value={hotel.city} onChange={event => onChange({ city: event.target.value })} />
          <select aria-label={`Hotel category ${rowNumber}`} value={hotel.stars}
            onChange={event => onChange({ stars: event.target.value })}>
            <option value="3">3 Star</option>
            <option value="4">4 Star</option>
            <option value="5">5 Star</option>
          </select>
          <input aria-label={`Room Category ${rowNumber}`} placeholder="Room category"
            value={hotel.roomCategory ?? ''} onChange={event => onChange({ roomCategory: event.target.value })} />
        </div>
      </div>
      <label className={styles.nights}>Nights
        <input aria-label={`Nights ${rowNumber}`} inputMode="numeric" value={hotel.nights}
          onFocus={event => event.currentTarget.select()}
          onChange={event => onChange({ nights: Math.max(1, Math.floor(Number(event.target.value) || 1)) })} />
      </label>
      <button type="button" className={styles.removeHotel} aria-label={`Remove hotel ${rowNumber}`}
        onClick={onRemove}>×</button>
    </article>
  )
}
