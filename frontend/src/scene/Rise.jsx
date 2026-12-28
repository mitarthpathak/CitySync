import { motion } from 'framer-motion'
import { useReducedMotion } from '../lib/useReducedMotion.js'

/** Rises into place the first time it is scrolled to. */
export default function Rise({ children, className, delay = 0 }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 34 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -8% 0px' }}
      transition={{ type: 'spring', stiffness: 130, damping: 20, delay }}
    >
      {children}
    </motion.div>
  )
}
