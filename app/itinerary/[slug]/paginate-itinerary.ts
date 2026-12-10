import styles from './itinerary-print.module.css'

const has = (element: Element, className: string) => element.classList.contains(className)
const copy = (element: HTMLElement, deep = true) => element.cloneNode(deep) as HTMLElement
const children = (element: HTMLElement) => Array.from(element.children) as HTMLElement[]
const find = (element: HTMLElement, className: string) => children(element).find(child => has(child, className))
const query = (element: HTMLElement, className: string) => element.querySelector<HTMLElement>('.' + className)

type Shell = { source: HTMLElement; heading?: HTMLElement; section?: boolean }

export function paginateItinerary(source: HTMLElement) {
  const original = query(source, styles.content)
  const document = query(source, styles.document)
  if (!original || !document) return

  const canvas = copy(source, false)
  canvas.removeAttribute('data-itinerary-source')
  canvas.setAttribute('data-pdf-layout', '')
  const printDocument = copy(document, false)
  const content = copy(original, false)
  const watermark = find(document, styles.watermark)
  if (watermark) printDocument.append(copy(watermark))
  printDocument.append(content)
  canvas.append(printDocument)

  const ruler = source.ownerDocument.createElement('div')
  // A4 minus the 12 mm top and 15 mm bottom margins. Leave a pixel for rounding.
  ruler.style.height = '270mm'
  canvas.append(ruler)
  source.after(canvas)
  const pageHeight = ruler.getBoundingClientRect().height - 1
  ruler.remove()

  let page: HTMLElement = source.ownerDocument.createElement('div')
  let shells: Map<HTMLElement, HTMLElement>
  const seen = new Set<HTMLElement>()

  function nextPage() {
    page = source.ownerDocument.createElement('div')
    page.setAttribute('data-pdf-page', '')
    content.append(page)
    shells = new Map()
  }

  function place(element: HTMLElement, path: Shell[], mode: 'commit' | 'measure' | 'overflow' = 'commit', minimumFree = 0) {
    const newShells: Shell[] = []
    const inserted: HTMLElement[] = []
    let parent = page
    for (const shell of path) {
      const mounted = shells.get(shell.source)
      if (mounted) {
        parent = mounted
        continue
      }
      const wrapper = copy(shell.source, false)
      if (shell.heading && (!seen.has(shell.source) || !shell.section)) {
        wrapper.append(copy(shell.heading))
      }
      if (shell.section && seen.has(shell.source)) wrapper.setAttribute('data-pdf-continued', '')
      parent.append(wrapper)
      inserted.push(wrapper)
      newShells.push(shell)
      parent = wrapper
    }
    parent.append(element)
    const fits = page.getBoundingClientRect().height <= pageHeight - minimumFree
    if (mode === 'measure' || (!fits && mode !== 'overflow')) {
      element.remove()
      inserted[0]?.remove()
      return fits
    }
    for (const [index, shell] of newShells.entries()) {
      shells.set(shell.source, inserted[index])
      seen.add(shell.source)
    }
    return true
  }

  function add(element: HTMLElement, path: Shell[] = []) {
    if (place(element, path)) return
    if (page.childElementCount) nextPage()
    // Exceptionally large atomic items can still flow across native sheets.
    place(element, path, 'overflow')
  }

  function addDay(day: HTMLElement, path: Shell[]) {
    if (place(copy(day), path)) return
    if (page.childElementCount) {
      const previousPage = page
      const previousShells = shells
      nextPage()
      // Short days stay together, even if the preceding sheet has room for their heading.
      const whole = copy(day)
      if (place(whole, path, 'measure', pageHeight * 0.65)) {
        add(whole, path)
        return
      }
      page.remove()
      page = previousPage
      shells = previousShells
    }

    const details = find(day, styles.dayDetails)
    if (!details) {
      add(copy(day), path)
      return
    }
    const parts: HTMLElement[][] = []
    const lead: HTMLElement[] = []
    let overnight: HTMLElement | undefined
    const activityParts = new Set<HTMLElement>()
    const activities = find(details, styles.dayActivities)
    const list = activities && find(activities, styles.activityList)
    for (const child of children(details)) {
      if (has(child, styles.overnight)) {
        overnight = child
      } else if (child === activities) {
        const items = list ? children(list) : children(child).filter(item => !has(item, styles.detailLabel))
        for (const item of items) {
          activityParts.add(item)
          parts.push([item])
        }
      } else if (!parts.length && (!has(child, styles.dayDescription) || child.hasAttribute('data-pdf-day-meals'))) {
        lead.push(child)
      } else {
        parts.push([child])
      }
    }

    if (!parts.length) {
      add(copy(day), path)
      return
    }
    if (overnight) parts.at(-1)?.push(overnight)

    function fragment(start: number, end: number) {
      const card = copy(day, false)
      const body = copy(details!, false)
      if (start === 0) {
        const image = find(day, styles.dayPhotoWrap)
        if (image) card.append(copy(image))
        body.append(...lead.map(item => copy(item)))
      } else {
        const label = source.ownerDocument.createElement('p')
        label.className = styles.pdfContinuation
        label.textContent = (query(day, styles.dayHeading)?.querySelector('h3')?.textContent ?? 'Day') + ' continued'
        body.append(label)
      }
      let mountedActivities: HTMLElement | undefined
      for (const item of parts.slice(start, end).flat()) {
        if (activityParts.has(item) && activities) {
          if (!mountedActivities) {
            const block = copy(activities, false)
            const label = find(activities, styles.detailLabel)
            if (label) block.append(copy(label))
            mountedActivities = list ? copy(list, false) : block
            if (list) block.append(mountedActivities)
            body.append(block)
          }
          mountedActivities.append(copy(item))
        } else {
          body.append(copy(item))
        }
      }
      card.append(body)
      return card
    }

    function splitText(start: number, index: number) {
      const [item, ...tail] = parts[index]
      const words = item.textContent?.trim().match(/\S+\s*/g) ?? []
      if (item.childElementCount || words.length < 28) return false

      const prefix = copy(item, false)
      const suffix = copy(item, false)
      if (activityParts.has(item)) {
        activityParts.add(prefix)
        activityParts.add(suffix)
      }

      let low = 14
      let high = words.length - 14
      let split = 0
      parts[index] = [prefix]
      while (low <= high) {
        const middle = Math.floor((low + high) / 2)
        prefix.textContent = words.slice(0, middle).join('').trimEnd()
        if (place(fragment(start, index + 1), path, 'measure')) {
          split = middle
          low = middle + 1
        } else {
          high = middle - 1
        }
      }
      if (!split) {
        parts[index] = [item, ...tail]
        return false
      }

      // Prefer a nearby sentence ending while leaving material on both sides of the break.
      for (let boundary = split; boundary >= Math.max(14, split - 12); boundary--) {
        if (/[.!?][”’"')\]]?$/.test(words[boundary - 1].trimEnd())) {
          split = boundary
          break
        }
      }
      suffix.setAttribute('data-pdf-text-continuation', '')
      prefix.textContent = words.slice(0, split).join('').trimEnd()
      suffix.textContent = words.slice(split).join('').trimEnd()
      parts.splice(index, 1, [prefix], [suffix, ...tail])
      return true
    }

    let start = 0
    while (start < parts.length) {
      let end = start + 1
      let split = false
      if (!place(fragment(start, end), path, 'measure')) {
        split = splitText(start, start)
        if (!split && page.childElementCount) {
          nextPage()
          if (start === 0 && place(copy(day), path)) return
          if (!place(fragment(start, end), path, 'measure')) split = splitText(start, start)
        }
      }
      while (!split && end < parts.length) {
        if (place(fragment(start, end + 1), path, 'measure')) {
          end++
        } else {
          if (splitText(start, end)) end++
          break
        }
      }
      add(fragment(start, end), path)
      start = end
      if (start < parts.length) nextPage()
    }
  }

  nextPage()
  try {
    for (const item of children(original)) {
      if (has(item, styles.hero) || has(item, styles.bookingClosing)) {
        if (page.childElementCount) nextPage()
        add(copy(item))
        if (has(item, styles.hero)) nextPage()
        continue
      }

      const heading = find(item, styles.sectionTitle)
      if (!heading) {
        add(copy(item))
        continue
      }
      const path: Shell[] = [{ source: item, heading, section: true }]
      const days = find(item, styles.days)
      const stays = find(item, styles.stayList)
      const costs = find(item, styles.costList)
      const bullets = find(item, styles.bulletList)
      const notes = find(item, styles.printNotes)
      if (days) {
        const dayPath = [...path, { source: days }]
        for (const day of children(days)) {
          if (has(day, styles.dayCard)) addDay(day, dayPath)
          else add(copy(day), dayPath)
        }
      } else if (stays) {
        for (const option of children(stays)) {
          const hotels = find(option, styles.hotelList)
          if (!hotels) continue
          const hotelPath = [...path, { source: stays }, {
            source: option, heading: find(option, styles.collectionName),
          }, { source: hotels }]
          for (const hotel of children(hotels)) add(copy(hotel), hotelPath)
        }
      } else if (costs) {
        for (const cost of children(costs)) add(copy(cost), [...path, { source: costs }])
      } else if (notes) {
        for (const line of (notes.textContent ?? '').split(/\r?\n/).filter(line => line.trim())) {
          const paragraph = copy(notes, false)
          paragraph.textContent = line
          add(paragraph, path)
        }
      } else if (bullets) {
        for (const bullet of children(bullets)) add(copy(bullet), [...path, { source: bullets }])
      }
    }
    if (!page.childElementCount) page.remove()
    return canvas
  } catch (error) {
    canvas.remove()
    throw error
  }
}
