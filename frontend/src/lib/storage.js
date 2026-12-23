// localStorage that never throws: it can be blocked, full, or hold something corrupt.

export function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

export function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: the setting just won't survive a reload */
  }
}
