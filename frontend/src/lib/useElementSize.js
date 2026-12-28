import { useEffect, useState } from 'react'

/** Track an element's size (throttled to one update per frame). */
export function useElementSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    let frame = 0
    const observer = new ResizeObserver(([entry]) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const width = Math.round(entry.contentRect.width)
        const height = Math.round(entry.contentRect.height)
        setSize((s) => (s.width === width && s.height === height ? s : { width, height }))
      })
    })
    observer.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [ref])
  return size
}
