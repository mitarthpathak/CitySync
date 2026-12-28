import { useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight, Database, Download, House, LocateFixed, Moon, Sun } from 'lucide-react'
import { useTheme } from '../app/useTheme.js'
import { canInstall, install, subscribeInstall } from '../lib/install.js'
import { useDialog } from '../lib/useDialog.js'
import { useSheetDrag } from '../lib/useSheetDrag.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'

export default function MenuSheet({ open, onClose, onLocate, onOpenSources }) {
  const reduced = useReducedMotion()
  const navigate = useNavigate()
  const { dark, toggle } = useTheme()
  const installable = useSyncExternalStore(subscribeInstall, canInstall)
  const ref = useDialog(open, onClose)
  const { sheetProps, grabProps } = useSheetDrag(onClose)
  const transition = reduced ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 38 }
  const row = (Icon, title, note, run) => (
    <button
      type="button"
      className="mb-menu-row"
      onClick={() => {
        onClose()
        run()
      }}
    >
      <span className="mb-menu-icon">
        <Icon />
      </span>
      <span>
        <strong>{title}</strong>
        <small>{note}</small>
      </span>
      <ChevronRight />
    </button>
  )
  return (
    <AnimatePresence>
      {open && (
        <div className="cp-panel-layer">
          <motion.div
            className="cp-panel-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={ref}
            className="cp-panel mb-menu"
            role="dialog"
            aria-modal="true"
            aria-label="More"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={transition}
            {...sheetProps}
          >
            <div className="cp-panel-grab" aria-hidden="true" {...grabProps} />
            <div className="mb-segment" role="group" aria-label="Appearance">
              <button type="button" aria-pressed={!dark} onClick={() => dark && toggle()}>
                <Sun />
                Light
              </button>
              <button type="button" aria-pressed={dark} onClick={() => !dark && toggle()}>
                <Moon />
                Dark
              </button>
            </div>
            {row(LocateFixed, 'Use my location', 'Open the pulse where you are', onLocate)}
            {row(Database, 'Data sources', 'What is live, and what is not', onOpenSources)}
            {installable && row(Download, 'Install CitySync', 'Add it to your home screen', install)}
            {row(House, 'About CitySync', 'Back to the front page', () => navigate('/'))}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
