import { useEffect } from 'react'

/** Paints the phone's status bar to match the screen, and puts it back afterwards. null: leave it. */
export function useThemeColor(color) {
  useEffect(() => {
    if (!color) return undefined
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')]
    const before = metas.map((m) => m.content)
    metas.forEach((m) => {
      m.content = color
    })
    return () =>
      metas.forEach((m, i) => {
        m.content = before[i]
      })
  }, [color])
}
