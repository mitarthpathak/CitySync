import { useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'

/**
 * Modal dialog behaviour for the element behind the returned ref: focus moves in, Tab stays in,
 * Escape closes, focus returns to where it was.
 */
export function useDialog(open, onClose) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return undefined
    const returnTo = document.activeElement
    const raf = requestAnimationFrame(() =>
      (ref.current?.querySelector('[data-autofocus]') ?? ref.current?.querySelector(FOCUSABLE))?.focus(),
    )

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll(FOCUSABLE)]
      const edge = e.shiftKey ? items[0] : items[items.length - 1]
      if (document.activeElement !== edge) return
      e.preventDefault()
      items[e.shiftKey ? items.length - 1 : 0].focus()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKeyDown, true)
      if (returnTo && document.contains(returnTo)) returnTo.focus()
    }
  }, [open])
  return ref
}
