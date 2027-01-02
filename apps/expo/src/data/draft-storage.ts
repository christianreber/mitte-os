const key = 'mitte.expo.writing.v1'

// Separate tabs can work on different versions. Do not copy drafts to localStorage.
export const draftStorage = {
  async read() {
    try { return window.sessionStorage.getItem(key) } catch { return null }
  },
  write(raw: string | null) {
    try {
      if (raw) window.sessionStorage.setItem(key, raw)
      else window.sessionStorage.removeItem(key)
    } catch {
      try { window.sessionStorage.removeItem(key) } catch { /* Storage is disabled. */ }
    }
  },
  onHide(flush: () => void) {
    if (typeof document === 'undefined') return () => {}
    const hide = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', flush)
    }
  }
}
