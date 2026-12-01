'use client'

export default function PrintButton() {
  return (
    <button type="button"
      className="rounded-full bg-[#064C47] px-5 py-2 text-sm text-white transition hover:bg-[#0D5C56]"
      onClick={() => {
        const name = document.querySelector('[data-pdf-filename]')?.getAttribute('data-pdf-filename')
        if (name) document.title = name
        window.print()
      }}>
      Print / Save PDF
    </button>
  )
}
