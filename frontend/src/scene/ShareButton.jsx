import { useEffect, useState } from 'react'
import { Check, Share2 } from 'lucide-react'

/** The system share sheet where there is one, else the link on the clipboard. */
export default function ShareButton({ text }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return undefined
    const timer = setTimeout(() => setDone(false), 2000)
    return () => clearTimeout(timer)
  }, [done])
  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) {
        await navigator.share({ title: 'CitySync', text, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setDone(true)
    } catch (err) {
      if (err?.name !== 'AbortError') window.prompt('Copy this link', url)
    }
  }
  return (
    <button
      type="button"
      className="mb-glassbtn"
      onClick={share}
      aria-label={done ? 'Link copied' : 'Share this place'}
    >
      {done ? <Check /> : <Share2 />}
    </button>
  )
}
