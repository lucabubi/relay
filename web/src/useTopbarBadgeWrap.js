import { useEffect } from 'react'

function intrinsicWidth(element) {
  if (!element) return 0
  const probe = element.cloneNode(true)
  Object.assign(probe.style, {
    position: 'absolute',
    top: '0',
    left: '-9999px',
    visibility: 'hidden',
    pointerEvents: 'none',
    flex: 'none',
    width: 'max-content',
    minWidth: '0',
  })
  document.body.appendChild(probe)
  const width = probe.getBoundingClientRect().width
  probe.remove()
  return width
}

// Moves the console/version badges to a second row only when the first row
// cannot hold the brand, the badges and the status together. The brand and the
// status keep their original horizontal and vertical positions.
export default function useTopbarBadgeWrap(topbarRef, key = '') {
  useEffect(() => {
    const topbar = topbarRef.current
    if (!topbar) return undefined

    const update = () => {
      const title = topbar.querySelector('.topbar-title')
      const badges = topbar.querySelector('.topbar-badges')
      if (!title || !badges) return
      const meta = topbar.querySelector('.topbar-meta, .topbar-status')
      const actions = [...topbar.children].filter((child) => child.matches('.github-link'))
      const style = getComputedStyle(topbar)
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
      const gap = parseFloat(style.columnGap || style.gap) || 0
      const items = 2 + (meta ? 1 : 0) + actions.length
      const needed = intrinsicWidth(title)
        + intrinsicWidth(badges)
        + (meta ? intrinsicWidth(meta) : 0)
        + actions.reduce((sum, child) => sum + intrinsicWidth(child), 0)
        + gap * Math.max(0, items - 1)
      topbar.classList.toggle('is-stacked', needed > topbar.clientWidth - padding - 1)
    }

    update()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(topbar)
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
      topbar.classList.remove('is-stacked')
    }
  }, [topbarRef, key])
}
