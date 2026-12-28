import { useDragControls } from 'framer-motion'

const CLOSE_PX = 110
const CLOSE_VELOCITY = 550

/**
 * Pull-down-to-close for a bottom sheet: spread `sheetProps` on the motion element and `grabProps`
 * on the part that can be pulled. The rest of the sheet keeps scrolling normally.
 */
export function useSheetDrag(onClose, enabled = true) {
  const controls = useDragControls()
  if (!enabled) return { sheetProps: {}, grabProps: {} }
  return {
    grabProps: { onPointerDown: (e) => controls.start(e), style: { touchAction: 'none' } },
    sheetProps: {
      drag: 'y',
      dragControls: controls,
      dragListener: false,
      dragConstraints: { top: 0, bottom: 0 },
      dragElastic: { top: 0, bottom: 1 },
      onDragEnd: (_, { offset, velocity }) => {
        if (offset.y > CLOSE_PX || velocity.y > CLOSE_VELOCITY) onClose()
      },
    },
  }
}
