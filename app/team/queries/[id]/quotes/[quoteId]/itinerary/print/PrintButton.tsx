'use client'

export default function PrintButton() {
  return (
    <button type="button"
      className="rounded-full bg-[#e8e6df] px-5 py-2 text-sm text-[#292929] border border-[#cbc8c0] transition hover:bg-[#dcdad3]"
      onClick={() => {
        const name = document.querySelector('[data-pdf-filename]')?.getAttribute('data-pdf-filename')
        if (name) document.title = name
        window.print()
      }}>
      Print / Save PDF
    </button>
  )
}
