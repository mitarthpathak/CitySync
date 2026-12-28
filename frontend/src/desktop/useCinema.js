import { useEffect, useState } from 'react'

const IDLE_MS = 2600

/** Fullscreen while `on` (where the browser allows it), and whether the mouse has gone quiet. */
export function useCinema(on, onExit) {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!on) return undefined
    document.documentElement.requestFullscreen?.().catch(() => {
      /* refused: the panels still step aside */
    })
    let entered = false
    const onChange = () => {
      if (document.fullscreenElement) entered = true
      else if (entered) onExit() // Esc leaves the browser's fullscreen without a key event
    }
    let timer = 0
    const wake = () => {
      setIdle(false)
      clearTimeout(timer)
      timer = setTimeout(() => setIdle(true), IDLE_MS)
    }
    wake()
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('pointermove', wake)
    window.addEventListener('keydown', wake)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('keydown', wake)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [on, onExit])
  return on && idle
}
