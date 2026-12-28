// "Add to home screen". Browsers that support it announce it once, early, so main.jsx imports this
// module and the offer is kept until the menu wants it.
let offer = null
const listeners = new Set()
const set = (next) => {
  offer = next
  listeners.forEach((fn) => fn())
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    set(e)
  })
  window.addEventListener('appinstalled', () => set(null))
}

export const subscribeInstall = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const canInstall = () => offer !== null
export async function install() {
  const current = offer
  if (!current) return
  set(null) // an offer can only be used once
  await current.prompt()
}
